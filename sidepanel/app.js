import { Chess } from '../vendor/chess.js';
import { PIECE_SVG_INNER } from './pieces.js';
import { playSound, setMuted, isMuted } from './sounds.js';
import {
  StockfishEngine,
  analyzeGame,
  evaluateSingleMove,
  evalEntryToWinWhite,
  evalEntryToBarPctWhite,
  evalToCpWhite,
  getMaterialInfo,
  uciLineToSan,
  fetchRecentChessComGames,
  fetchGameByIdFromApi,
  parsePgnToPositions,
  CLASSIFICATION_META,
  formatEval,
  formatEvalBarLabel,
  formatEvalTooltip,
  formatClockSec,
  buildAnnotatedPgn,
  cpToWinPct
} from './analyzer.js';
import {
  getCachedReview,
  saveReviewToCache,
  listReviewHistory,
  getHistoryReviewByKey,
  deleteHistoryEntry,
  clearReviewHistory
} from './storage.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

const PHASE_LABELS = [
  ['opening', 'Obertura'],
  ['middlegame', 'Mig joc'],
  ['endgame', 'Final']
];

const RETRY_CLASSIFICATIONS = ['inaccuracy', 'mistake', 'miss', 'blunder'];

const state = {
  engine: new StockfishEngine(),
  review: null,
  rawPgn: '',
  currentPly: 0,
  flipped: false,
  analyzing: false,

  // Interacció sobre el tauler (clic-clic i arrossegar)
  selectedSq: null,
  legalTargets: [],
  pendingPromotion: null,
  drag: null,

  // Mode variant alternativa (exploració en viu amb Stockfish)
  branch: null,
  branchPaused: false,
  liveAnalysisSeq: 0,

  // Mode pràctica d'errors (Retry Mistakes)
  retry: null
};

const $ = (id) => document.getElementById(id);

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showAlert(msg, type = 'error') {
  const box = $('alertBox');
  if (!msg) {
    box.classList.add('hidden');
    return;
  }
  box.textContent = msg;
  box.className = `alert ${type === 'error' ? '' : type}`;
}

function setProgress(visible, label = '', done = 0, total = 0) {
  const card = $('progressCard');
  if (!visible) {
    card.classList.add('hidden');
    return;
  }
  card.classList.remove('hidden');
  $('progressLabel').textContent = label;
  $('progressCount').textContent = `${done} / ${total}`;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  $('progressFill').style.width = `${pct}%`;
}

function updateMuteButton() {
  const btn = $('btnMute');
  const muted = isMuted();
  btn.textContent = muted ? '🔇' : '🔊';
  btn.classList.toggle('muted', muted);
  btn.title = muted ? 'Activar sons' : 'Silenciar sons';
  btn.setAttribute('aria-label', btn.title);
  btn.setAttribute('aria-pressed', String(muted));
}

function playMoveSound(moveObj, fenAfter) {
  if (!moveObj || !fenAfter) return;
  try {
    const chess = new Chess(fenAfter);
    if (chess.isCheckmate() || chess.isDraw()) {
      playSound('gameEnd');
      return;
    }
    if (chess.inCheck()) {
      playSound('check');
      return;
    }
    if (moveObj.promotion) {
      playSound('promote');
      return;
    }
    if (moveObj.san?.startsWith('O-O') || moveObj.flags?.includes('k') || moveObj.flags?.includes('q')) {
      playSound('castle');
      return;
    }
    if (moveObj.captured) {
      playSound('capture');
      return;
    }
    playSound('move');
  } catch {
    playSound('move');
  }
}

function squareToCoords(sq, flipped) {
  const f = FILES.indexOf(sq[0]);
  const r = RANKS.indexOf(sq[1]);
  const col = flipped ? 7 - f : f;
  const row = flipped ? 7 - r : r;
  return { x: col * 40, y: row * 40 };
}

function clientToBoardPoint(clientX, clientY) {
  const svg = $('boardSvg');
  const rect = svg.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * 320;
  const y = ((clientY - rect.top) / rect.height) * 320;
  return { x, y };
}

function coordsToSquare(x, y, flipped) {
  const col = Math.floor(x / 40);
  const row = Math.floor(y / 40);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const fIdx = flipped ? 7 - col : col;
  const rIdx = flipped ? 7 - row : row;
  return `${FILES[fIdx]}${RANKS[rIdx]}`;
}

function getActivePositionContext() {
  if (!state.review) return null;

  if (state.retry) {
    const r = state.retry;
    if (r.tempFlashFen) {
      return {
        isBranch: false,
        isRetry: true,
        fen: r.tempFlashFen,
        move: r.tempFlashMove,
        evalObj: r.prevEvalEntry?.eval || state.review.initialEval,
        evalEntry: r.prevEvalEntry,
        cpWhite: r.prevCpWhite
      };
    }
    if (r.solved && r.solvedFen) {
      const targetMove = state.review.moves[r.targetPly - 1];
      return {
        isBranch: false,
        isRetry: true,
        fen: r.solvedFen,
        move: r.solvedMove || targetMove,
        evalObj: r.prevEvalEntry?.eval || targetMove.eval,
        evalEntry: r.prevEvalEntry || targetMove.evalEntry,
        cpWhite: r.prevCpWhite
      };
    }
    if (!r.solved || r.revealed) {
      const prevPly = r.targetPly - 1;
      const prevMove = prevPly > 0 ? state.review.moves[prevPly - 1] : null;
      return {
        isBranch: false,
        isRetry: true,
        fen: r.prevFen,
        move: prevMove,
        evalObj: prevPly > 0 ? prevMove.eval : state.review.initialEval,
        evalEntry: r.prevEvalEntry,
        cpWhite: r.prevCpWhite
      };
    }
  }

  if (state.branch && state.branch.cursor >= 0) {
    const node = state.branch.nodes[state.branch.cursor];
    return {
      isBranch: true,
      fen: node.fen,
      move: node,
      evalObj: node.eval,
      evalEntry: node.evalEntry,
      cpWhite: node.cpWhite ?? state.branch.baseCpWhite
    };
  }

  const isInit = state.currentPly === 0;
  const move = isInit ? null : state.review.moves[state.currentPly - 1];
  return {
    isBranch: false,
    fen: isInit ? state.review.initialFen : move.fen,
    move,
    evalObj: isInit ? state.review.initialEval : move.eval,
    evalEntry: isInit ? state.review.initialEvalEntry : move.evalEntry,
    cpWhite: isInit ? state.review.initialCpWhite : move.cpWhite
  };
}

function clearSelection() {
  state.selectedSq = null;
  state.legalTargets = [];
  state.pendingPromotion = null;
  $('promoModal').classList.add('hidden');
}

function findCheckedKingSquare(chess) {
  if (!chess.inCheck()) return null;
  const turn = chess.turn();
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = board[r][f];
      if (p && p.type === 'k' && p.color === turn) {
        return `${FILES[f]}${RANKS[r]}`;
      }
    }
  }
  return null;
}

function renderBoard() {
  const svg = $('boardSvg');
  const ctx = getActivePositionContext();
  if (!ctx) return;

  const chess = new Chess(ctx.fen);
  const board = chess.board();
  const move = ctx.move;
  const checkedKingSq = findCheckedKingSquare(chess);
  const targetMap = new Map(state.legalTargets.map((m) => [m.to, m]));

  const retryActive = Boolean(state.retry);
  const retryUnsolved = Boolean(state.retry && !state.retry.solved);
  const hintSquare = retryUnsolved && state.retry.showHint && state.retry.bestMoveUci
    ? state.retry.bestMoveUci.slice(0, 2)
    : null;

  const parts = [];
  parts.push(`<defs>
    <marker id="bestArrowHead" markerWidth="6" markerHeight="6" refX="4.5" refY="3" orient="auto">
      <path d="M0,0 L6,3 L0,6 Z" fill="#81b64c" fill-opacity="0.94" />
    </marker>
    <marker id="liveArrowHead" markerWidth="6" markerHeight="6" refX="4.5" refY="3" orient="auto">
      <path d="M0,0 L6,3 L0,6 Z" fill="#5c8bb0" fill-opacity="0.94" />
    </marker>
    <radialGradient id="checkGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ff2e1f" stop-opacity="0.95" />
      <stop offset="65%" stop-color="#e01e12" stop-opacity="0.58" />
      <stop offset="100%" stop-color="#c91006" stop-opacity="0" />
    </radialGradient>
  </defs>`);

  // Caselles (tema clàssic Green/Cream de Chess.com)
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const fIdx = state.flipped ? 7 - col : col;
      const rIdx = state.flipped ? 7 - row : row;
      const sqName = `${FILES[fIdx]}${RANKS[rIdx]}`;
      const isLight = (fIdx + rIdx) % 2 === 0;
      let fill = isLight ? '#eeeed2' : '#769656';

      if (move && (sqName === move.from || sqName === move.to)) {
        fill = isLight ? '#f6f669' : '#baca44';
      }
      if (state.selectedSq === sqName) {
        fill = isLight ? '#f7f786' : '#c9db52';
      }

      parts.push(`<rect x="${col * 40}" y="${row * 40}" width="40" height="40" fill="${fill}" />`);

      // Pista visual de casella d'origen en mode Retry
      if (hintSquare === sqName) {
        parts.push(`<rect x="${col * 40 + 2}" y="${row * 40 + 2}" width="36" height="36" rx="4" fill="rgba(247, 198, 49, 0.25)" stroke="#f7c631" stroke-width="3" pointer-events="none" />`);
      }

      // Ressaltat vermell radial si aquest rei està en escac
      if (checkedKingSq === sqName) {
        parts.push(`<rect x="${col * 40}" y="${row * 40}" width="40" height="40" fill="url(#checkGlow)" pointer-events="none" />`);
      }

      // Coordenades discretes a les vores
      if (col === 0) {
        parts.push(`<text x="2.5" y="${row * 40 + 10}" font-size="8" font-weight="700" fill="${isLight ? '#769656' : '#eeeed2'}" pointer-events="none">${RANKS[rIdx]}</text>`);
      }
      if (row === 7) {
        parts.push(`<text x="${col * 40 + 37}" y="317" text-anchor="end" font-size="8" font-weight="700" fill="${isLight ? '#769656' : '#eeeed2'}" pointer-events="none">${FILES[fIdx]}</text>`);
      }

      // Indicadors de jugades legals per a la peça seleccionada
      if (targetMap.has(sqName)) {
        const isCapture = Boolean(targetMap.get(sqName).captured);
        const cx = col * 40 + 20;
        const cy = row * 40 + 20;
        if (isCapture) {
          parts.push(`<circle cx="${cx}" cy="${cy}" r="17" fill="none" stroke="rgba(0, 0, 0, 0.24)" stroke-width="3.8" pointer-events="none" />`);
        } else {
          parts.push(`<circle cx="${cx}" cy="${cy}" r="6.2" fill="rgba(0, 0, 0, 0.22)" pointer-events="none" />`);
        }
      }
    }
  }

  // Peces vectorials SVG (estil clàssic Chess.com)
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (!piece) continue;
      const sqName = `${FILES[f]}${RANKS[r]}`;
      if (state.drag?.moved && state.drag.from === sqName) continue;
      const { x, y } = squareToCoords(sqName, state.flipped);
      const inner = PIECE_SVG_INNER[`${piece.color}${piece.type}`];
      if (!inner) continue;
      parts.push(`<g transform="translate(${x}, ${y}) scale(0.8889)" pointer-events="none">${inner}</g>`);
    }
  }

  // Fletxes de recomanació de Stockfish (AMAGADES mentre state.retry && !state.retry.solved)
  if (retryActive) {
    if (state.retry.solved && state.retry.revealed && state.retry.bestMoveUci?.length >= 4) {
      const a = squareToCoords(state.retry.bestMoveUci.slice(0, 2), state.flipped);
      const b = squareToCoords(state.retry.bestMoveUci.slice(2, 4), state.flipped);
      parts.push(
        `<line x1="${a.x + 20}" y1="${a.y + 20}" x2="${b.x + 20}" y2="${b.y + 20}" stroke="#81b64c" stroke-width="5.5" stroke-linecap="round" stroke-opacity="0.92" marker-end="url(#bestArrowHead)" pointer-events="none" />`
      );
    }
  } else if (ctx.isBranch) {
    const nextBest = move.nextBestMoveUci;
    if (nextBest && nextBest.length >= 4) {
      const a = squareToCoords(nextBest.slice(0, 2), state.flipped);
      const b = squareToCoords(nextBest.slice(2, 4), state.flipped);
      parts.push(
        `<line x1="${a.x + 20}" y1="${a.y + 20}" x2="${b.x + 20}" y2="${b.y + 20}" stroke="#5c8bb0" stroke-width="5.2" stroke-linecap="round" stroke-opacity="0.9" marker-end="url(#liveArrowHead)" pointer-events="none" />`
      );
    }
  } else if (move && move.bestMoveFrom && move.bestMoveTo && move.uci !== move.bestMoveUci &&
      RETRY_CLASSIFICATIONS.includes(move.classification)) {
    const a = squareToCoords(move.bestMoveFrom, state.flipped);
    const b = squareToCoords(move.bestMoveTo, state.flipped);
    parts.push(
      `<line x1="${a.x + 20}" y1="${a.y + 20}" x2="${b.x + 20}" y2="${b.y + 20}" stroke="#81b64c" stroke-width="5.5" stroke-linecap="round" stroke-opacity="0.9" marker-end="url(#bestArrowHead)" pointer-events="none" />`
    );
  }

  // Badge circular de classificació a la cantonada de la casella destí
  const hideBadgeInRetry = Boolean(state.retry && (!state.retry.solved || state.retry.revealed));
  if (!hideBadgeInRetry && move && move.classification && CLASSIFICATION_META[move.classification]) {
    const meta = CLASSIFICATION_META[move.classification];
    const { x, y } = squareToCoords(move.to, state.flipped);
    const bx = Math.min(311, x + 32);
    const by = Math.max(9, y + 8);
    parts.push(
      `<g pointer-events="none">` +
      `<circle cx="${bx}" cy="${by}" r="8.5" fill="${meta.color}" stroke="#171411" stroke-width="1.4" />` +
      `<text x="${bx}" y="${by + 3.2}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#171411">${meta.short}</text>` +
      `</g>`
    );
  }

  // Peça fantasma mentre s'arrossega
  if (state.drag?.moved && PIECE_SVG_INNER[state.drag.pieceKey]) {
    const dx = state.drag.x - 20;
    const dy = state.drag.y - 20;
    parts.push(
      `<g transform="translate(${dx.toFixed(1)}, ${dy.toFixed(1)}) scale(0.95)" opacity="0.92" pointer-events="none">${PIECE_SVG_INNER[state.drag.pieceKey]}</g>`
    );
  }

  svg.innerHTML = parts.join('');
}

function renderCapturedSvgIcons(pieces, capturedColorPrefix) {
  if (!pieces || !pieces.length) return '';
  return pieces.map((p) => {
    const inner = PIECE_SVG_INNER[`${capturedColorPrefix}${p}`];
    if (!inner) return '';
    return `<svg class="cap-piece" viewBox="0 0 45 45" aria-hidden="true">${inner}</svg>`;
  }).join('');
}

function getClocksAtContext(ctx) {
  if (!state.review?.hasClocks) {
    return { hasClocks: false, whiteSec: null, blackSec: null, activeTurn: null };
  }

  let refPly = state.currentPly;
  if (state.retry) {
    refPly = state.retry.solved && !state.retry.revealed
      ? state.retry.targetPly
      : Math.max(0, state.retry.targetPly - 1);
  } else if (ctx.isBranch && state.branch) {
    refPly = state.branch.basePly;
  }

  let whiteSec = state.review.initialClockWhiteSec ?? null;
  let blackSec = state.review.initialClockBlackSec ?? null;

  for (let i = 0; i < refPly && i < state.review.moves.length; i++) {
    const m = state.review.moves[i];
    if (m.clockSec !== null && m.clockSec !== undefined) {
      if (m.color === 'w') whiteSec = m.clockSec;
      else blackSec = m.clockSec;
    }
  }

  let activeTurn = null;
  try {
    activeTurn = new Chess(ctx.fen).turn();
  } catch {}

  return { hasClocks: true, whiteSec, blackSec, activeTurn };
}

function applyClockEl(el, hasClocks, sec, isActiveTurn) {
  if (!hasClocks || sec === null || sec === undefined) {
    el.classList.add('hidden');
    el.classList.remove('active', 'low-time');
    el.textContent = '';
    return;
  }
  const formatted = formatClockSec(sec);
  if (!formatted) {
    el.classList.add('hidden');
    return;
  }
  el.textContent = formatted;
  el.classList.remove('hidden');
  el.classList.toggle('active', Boolean(isActiveTurn));
  el.classList.toggle('low-time', sec < 15);
}

function renderPlayerStrips() {
  const ctx = getActivePositionContext();
  if (!ctx || !state.review) return;

  const { white, black } = state.review.summary;
  const mat = getMaterialInfo(ctx.fen);
  const clocks = getClocksAtContext(ctx);

  const whiteData = {
    colorClass: 'white',
    label: white.name + (white.elo ? ` (${white.elo})` : ''),
    capturedHtml: renderCapturedSvgIcons(mat.capturedByWhite, 'b'),
    diff: mat.diffWhite > 0 ? `+${mat.diffWhite}` : '',
    clockSec: clocks.whiteSec,
    isTurn: clocks.activeTurn === 'w'
  };
  const blackData = {
    colorClass: 'black',
    label: black.name + (black.elo ? ` (${black.elo})` : ''),
    capturedHtml: renderCapturedSvgIcons(mat.capturedByBlack, 'w'),
    diff: mat.diffWhite < 0 ? `+${Math.abs(mat.diffWhite)}` : '',
    clockSec: clocks.blackSec,
    isTurn: clocks.activeTurn === 'b'
  };

  const top = state.flipped ? whiteData : blackData;
  const bottom = state.flipped ? blackData : whiteData;

  $('topColorDot').className = `strip-color ${top.colorClass}`;
  $('topPlayerName').textContent = top.label;
  $('topCaptured').innerHTML = top.capturedHtml;
  $('topDiff').textContent = top.diff;
  applyClockEl($('topClock'), clocks.hasClocks, top.clockSec, top.isTurn);

  $('bottomColorDot').className = `strip-color ${bottom.colorClass}`;
  $('bottomPlayerName').textContent = bottom.label;
  $('bottomCaptured').innerHTML = bottom.capturedHtml;
  $('bottomDiff').textContent = bottom.diff;
  applyClockEl($('bottomClock'), clocks.hasClocks, bottom.clockSec, bottom.isTurn);
}

function resolveEvalEntryForBar(ctx) {
  if (ctx.evalEntry) return ctx.evalEntry;

  if (ctx.isBranch && state.branch) {
    for (let i = state.branch.cursor - 1; i >= 0; i--) {
      if (state.branch.nodes[i]?.evalEntry) {
        return state.branch.nodes[i].evalEntry;
      }
    }
    if (state.branch.baseEvalEntry) {
      return state.branch.baseEvalEntry;
    }
  }

  return {
    eval: ctx.evalObj || { type: 'cp', value: ctx.cpWhite || 0 },
    isMateTerminal: false,
    isDrawTerminal: false
  };
}

function renderEvalBar() {
  const ctx = getActivePositionContext();
  if (!ctx) return;

  const entryForBar = resolveEvalEntryForBar(ctx);
  const whiteBarPct = evalEntryToBarPctWhite(entryForBar);

  const barEl = $('evalBar');
  barEl.classList.toggle('flipped', state.flipped);

  // Normal (Blanques a baix): .eval-bar és #ffffff, .eval-bar-top és #403d39 amb height = (100 - whiteBarPct)%
  // Girat (Negres a baix): .eval-bar.flipped és #403d39, .eval-bar-top és #ffffff amb height = whiteBarPct%
  const topHeight = state.flipped ? whiteBarPct : (100 - whiteBarPct);
  $('evalBarTop').style.height = `${topHeight.toFixed(2)}%`;

  $('evalBarWrap').title = formatEvalTooltip(entryForBar);

  const textEl = $('evalBarText');
  textEl.textContent = formatEvalBarLabel(entryForBar);

  const whiteAhead = whiteBarPct >= 50;
  // Costat BLANC: baix si normal, dalt si girat. Costat NEGRE: dalt si normal, baix si girat.
  const placeAtBottom = state.flipped ? !whiteAhead : whiteAhead;
  if (placeAtBottom) {
    textEl.style.top = 'auto';
    textEl.style.bottom = '4px';
  } else {
    textEl.style.bottom = 'auto';
    textEl.style.top = '4px';
  }

  textEl.style.color = whiteAhead ? '#262421' : '#ffffff';
}

function renderBranchBar() {
  const bar = $('branchBar');
  if (!state.branch || !state.branch.nodes.length || state.retry) {
    bar.classList.add('hidden');
    return;
  }

  bar.classList.remove('hidden');

  const pauseBtn = $('btnBranchPause');
  pauseBtn.textContent = state.branchPaused ? '▶ Reprendre' : '⏸ Pausar';
  pauseBtn.classList.toggle('paused', state.branchPaused);

  const container = $('branchMoves');
  container.innerHTML = state.branch.nodes.map((n, idx) => {
    const prefix = n.color === 'w' ? `${n.moveNumber}.` : `${n.moveNumber}...`;
    const active = idx === state.branch.cursor ? 'active' : '';
    const tag = n.classification && CLASSIFICATION_META[n.classification]
      ? ` <span style="color:${CLASSIFICATION_META[n.classification].color}">${CLASSIFICATION_META[n.classification].short}</span>`
      : '';
    return `<button class="branch-move-chip ${active}" data-bidx="${idx}">${prefix} ${escapeHtml(n.san)}${tag}</button>`;
  }).join('');

  container.querySelectorAll('.branch-move-chip').forEach((btn) => {
    btn.addEventListener('click', () => jumpToBranchIndex(Number(btn.dataset.bidx)));
  });
}

function renderRetryBar() {
  const bar = $('retryBar');
  if (!state.retry) {
    bar.classList.add('hidden');
    bar.classList.remove('solved');
    return;
  }

  const r = state.retry;
  bar.classList.remove('hidden');
  bar.classList.toggle('solved', Boolean(r.solved));

  const prefix = r.playedMove.color === 'w' ? `${r.playedMove.moveNumber}.` : `${r.playedMove.moveNumber}...`;
  $('retryTitle').textContent = `🎯 Troba una jugada millor que ${prefix} ${r.playedMove.san}`;

  if (r.queue && r.queue.length > 1) {
    const remaining = Math.max(0, r.queue.length - r.queueIdx - (r.solved ? 1 : 0));
    $('retryCounter').textContent = `${r.queueIdx + 1}/${r.queue.length} · ${remaining} restants`;
  } else {
    $('retryCounter').textContent = r.attempts > 0 ? `Intents: ${r.attempts}` : '';
  }

  const fbEl = $('retryFeedback');
  if (r.feedback) {
    fbEl.textContent = r.feedback;
    fbEl.className = `retry-feedback ${r.feedbackType || ''}`.trim();
  } else {
    fbEl.className = 'retry-feedback hidden';
    fbEl.textContent = '';
  }

  $('btnRetryHint').disabled = Boolean(r.solved || r.showHint || r.checking || r.tempFlashFen);
  $('btnRetryReveal').disabled = Boolean(r.solved || r.checking || r.tempFlashFen);

  const hasNext = findNextRetryPly() !== null;
  $('btnRetryNext').classList.toggle('hidden', !r.solved || !hasNext);
}

function renderMoveThinkBadge(move) {
  const badge = $('moveThinkBadge');
  if (!move || move.thinkSec === null || move.thinkSec === undefined) {
    badge.classList.add('hidden');
    badge.className = 'move-think-badge hidden';
    badge.textContent = '';
    return;
  }

  const secText = `${Number(move.thinkSec).toFixed(1)}s`;
  badge.classList.remove('hidden', 'rush', 'time-trouble');

  if (move.timeFlag === 'rush') {
    badge.textContent = `⚡ ${secText} (precipitada)`;
    badge.classList.add('rush');
  } else if (move.timeFlag === 'time_trouble') {
    badge.textContent = `⏱ ${secText} · apur de temps`;
    badge.classList.add('time-trouble');
  } else {
    badge.textContent = `⏱ ${secText}`;
  }
}

function renderMoveCard() {
  const ctx = getActivePositionContext();
  if (!ctx) return;

  const lineBox = $('bestLineBox');
  const secondBox = $('secondLineBox');
  const tryBestWrap = $('tryBestWrap');
  const tryBestBtn = $('btnTryBest');
  const retryMoveBtn = $('btnRetryMove');
  secondBox.classList.add('hidden');
  tryBestWrap.classList.add('hidden');
  retryMoveBtn.classList.add('hidden');

  if (state.retry && !state.retry.solved) {
    const r = state.retry;
    const prefix = r.playedMove.color === 'w' ? `${r.playedMove.moveNumber}.` : `${r.playedMove.moveNumber}...`;
    const meta = CLASSIFICATION_META[r.playedMove.classification];
    $('moveBadge').textContent = '🎯 REBTE';
    $('moveBadge').style.color = meta ? meta.color : '#f7c631';
    $('moveBadge').style.background = meta ? meta.bg : 'rgba(247, 198, 49, 0.14)';
    $('moveBadge').style.borderColor = meta ? meta.color : '#f7c631';
    $('moveSanTitle').textContent = `Millora ${prefix} ${r.playedMove.san}`;
    renderMoveThinkBadge(null);
    $('moveEvalPill').textContent = r.prevEvalEntry?.eval ? formatEval(r.prevEvalEntry.eval) : '—';
    $('moveComment').textContent = 'Mou una peça al tauler per trobar una jugada millor. La fletxa i la millor línia estan ocultes.';
    lineBox.classList.add('hidden');
    return;
  }

  if (!ctx.isBranch && state.currentPly === 0 && !state.retry) {
    $('moveBadge').textContent = 'INICI';
    $('moveBadge').style.color = '#81b64c';
    $('moveBadge').style.borderColor = '#3d3a36';
    $('moveBadge').style.background = '#21201d';
    $('moveSanTitle').textContent = 'Posició inicial';
    renderMoveThinkBadge(null);
    $('moveEvalPill').textContent = formatEval(state.review.initialEval);
    $('moveComment').textContent = state.review.openingName
      ? `Obertura detectada: ${state.review.openingName}. Pots moure peces al tauler per provar variants.`
      : 'Prem ►, clica qualsevol jugada o mou peces al tauler per provar variants.';
    lineBox.classList.add('hidden');
    return;
  }

  if (state.retry?.solved && !state.retry.revealed && state.retry.solvedMove) {
    const r = state.retry;
    const sm = r.solvedMove;
    const prefix = sm.color === 'w' ? `${sm.moveNumber}.` : `${sm.moveNumber}...`;
    const badge = $('moveBadge');
    badge.textContent = '✓ Encertat';
    badge.style.color = '#96bc4b';
    badge.style.background = 'rgba(150, 188, 75, 0.18)';
    badge.style.borderColor = '#96bc4b';
    $('moveSanTitle').textContent = `${prefix} ${sm.san}`;
    renderMoveThinkBadge(null);
    $('moveEvalPill').textContent = ctx.evalObj ? formatEval(ctx.evalObj) : '—';
    $('moveComment').textContent = r.feedback || `Has trobat una jugada molt millor que ${r.playedMove.san}.`;
    const targetMove = state.review.moves[r.targetPly - 1];
    if (targetMove?.bestLineSan?.length) {
      lineBox.textContent = `Millor línia Stockfish: ${targetMove.bestLineSan.join(' ')}`;
      lineBox.classList.remove('hidden');
    } else {
      lineBox.classList.add('hidden');
    }
    return;
  }

  const move = state.retry?.solved
    ? state.review.moves[state.retry.targetPly - 1]
    : ctx.move;

  const badge = $('moveBadge');
  if (move.classification && CLASSIFICATION_META[move.classification]) {
    const meta = CLASSIFICATION_META[move.classification];
    badge.textContent = `${meta.short} ${meta.label}`;
    badge.style.color = meta.color;
    badge.style.background = meta.bg;
    badge.style.borderColor = meta.color;
  } else {
    badge.textContent = move.analyzing
      ? '⏳ Analitzant'
      : (state.branchPaused && ctx.isBranch ? '⏸ En pausa' : '🌿 Variant');
    badge.style.color = '#81b64c';
    badge.style.background = 'rgba(129, 182, 76, 0.14)';
    badge.style.borderColor = '#81b64c';
  }

  const prefix = move.color === 'w' ? `${move.moveNumber}.` : `${move.moveNumber}...`;
  $('moveSanTitle').textContent = `${prefix} ${move.san}`;
  renderMoveThinkBadge(ctx.isBranch ? null : move);
  $('moveEvalPill').textContent = move.eval
    ? formatEval(move.eval) + (move.liveDepth ? ` (d${move.liveDepth})` : '')
    : '...';
  $('moveComment').textContent = move.comment || 'Analitzant posició amb Stockfish 19...';

  if (ctx.isBranch && !state.retry) {
    if (move.nextBestLineSan?.length) {
      lineBox.textContent = `#1 (${formatEval(move.eval)}): ${move.nextBestLineSan.join(' ')}`;
      lineBox.classList.remove('hidden');
    } else {
      lineBox.classList.add('hidden');
    }
    if (move.nextSecondLineSan?.length) {
      const ev2 = move.evalEntry?.secondEval ? formatEval(move.evalEntry.secondEval) : '';
      secondBox.textContent = `#2${ev2 ? ` (${ev2})` : ''}: ${move.nextSecondLineSan.join(' ')}`;
      secondBox.classList.remove('hidden');
    }
    if (move.nextBestMoveUci && move.nextBestLineSan?.[0]) {
      tryBestBtn.textContent = `▶ Seguir línia: ${move.nextBestLineSan[0]}`;
      tryBestBtn.dataset.action = 'play-next-best';
      tryBestWrap.classList.remove('hidden');
    }
  } else {
    if (move.bestLineSan?.length && ['inaccuracy', 'mistake', 'miss', 'blunder', 'good'].includes(move.classification)) {
      lineBox.textContent = `Millor línia Stockfish: ${move.bestLineSan.join(' ')}`;
      lineBox.classList.remove('hidden');
    } else {
      lineBox.classList.add('hidden');
    }

    if (!state.retry && move.bestMoveUci && move.bestSan && move.uci !== move.bestMoveUci &&
        RETRY_CLASSIFICATIONS.includes(move.classification)) {
      tryBestBtn.textContent = `▶ Provar millor jugada: ${move.bestSan}`;
      tryBestBtn.dataset.action = 'try-best-alt';
      retryMoveBtn.classList.remove('hidden');
      tryBestWrap.classList.remove('hidden');
    }
  }
}

function renderChart() {
  if (!state.review) return;
  const svg = $('evalChart');
  const W = 360;
  const H = 90;
  const pts = [state.review.initialCpWhite, ...state.review.moves.map((m) => m.cpWhite)];
  const n = Math.max(1, pts.length - 1);

  const mapX = (i) => (i / n) * W;
  const mapY = (cp) => {
    const win = cpToWinPct(cp);
    return H - (win / 100) * (H - 8) - 4;
  };

  const linePoints = pts.map((cp, i) => `${mapX(i).toFixed(1)},${mapY(cp).toFixed(1)}`).join(' ');
  const areaPoints = `0,${H} ${linePoints} ${W},${H}`;
  const midY = H / 2;
  const curX = mapX(state.currentPly);

  const markers = state.review.moves
    .filter((m) => ['mistake', 'miss', 'blunder', 'brilliant', 'great'].includes(m.classification))
    .map((m) => {
      const color = CLASSIFICATION_META[m.classification].color;
      return `<circle cx="${mapX(m.ply).toFixed(1)}" cy="${mapY(m.cpWhite).toFixed(1)}" r="2.8" fill="${color}" stroke="#262421" stroke-width="0.6" />`;
    })
    .join('');

  svg.innerHTML = `
    <line x1="0" y1="${midY}" x2="${W}" y2="${midY}" stroke="#4a4844" stroke-dasharray="3 3" stroke-width="1" />
    <polygon points="${areaPoints}" fill="rgba(238, 238, 210, 0.26)" />
    <polyline points="${linePoints}" fill="none" stroke="#81b64c" stroke-width="1.9" />
    ${markers}
    <line x1="${curX.toFixed(1)}" y1="0" x2="${curX.toFixed(1)}" y2="${H}" stroke="#ffffff" stroke-width="1.3" stroke-opacity="0.75" />
  `;

  svg.onclick = (e) => {
    if (state.retry) return;
    const rect = svg.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const target = Math.round(ratio * n);
    goToPly(target, { playAudio: target > 0 });
  };
}

function getRetryCandidates() {
  if (!state.review) return [];
  const all = state.review.moves.filter(
    (m) => RETRY_CLASSIFICATIONS.includes(m.classification) && m.bestMoveUci && m.uci !== m.bestMoveUci
  );

  const myUser = ($('usernameInput').value || '').trim().toLowerCase();
  if (myUser) {
    const wName = (state.review.summary.white.name || '').toLowerCase();
    const bName = (state.review.summary.black.name || '').toLowerCase();
    if (myUser === wName && myUser !== bName) {
      return all.filter((m) => m.color === 'w');
    }
    if (myUser === bName && myUser !== wName) {
      return all.filter((m) => m.color === 'b');
    }
  }
  return all;
}

function jumpToNextOfClassification(typeKey) {
  if (!state.review) return;
  if (state.retry) exitRetry({ restorePly: false });
  const matching = state.review.moves.filter((m) => m.classification === typeKey);
  if (!matching.length) return;
  const next = matching.find((m) => m.ply > state.currentPly) || matching[0];
  goToPly(next.ply, { playAudio: true });
}

function renderSummary() {
  const { summary, openingName } = state.review;
  $('whiteName').textContent = summary.white.name + (summary.white.elo ? ` (${summary.white.elo})` : '');
  $('blackName').textContent = summary.black.name + (summary.black.elo ? ` (${summary.black.elo})` : '');
  $('whiteAcc').textContent = `${summary.white.accuracy.toFixed(1)}%`;
  $('blackAcc').textContent = `${summary.black.accuracy.toFixed(1)}%`;
  $('gameResult').textContent = summary.result;
  $('openingLabel').textContent = openingName || '';

  // Requadres de Performance (Game Rating Elo + ACPL)
  $('whitePerf').textContent = summary.white.performanceRating ?? '—';
  $('blackPerf').textContent = summary.black.performanceRating ?? '—';
  $('whiteAcpl').textContent = `ACPL ${summary.white.acpl ?? '—'}`;
  $('blackAcpl').textContent = `ACPL ${summary.black.acpl ?? '—'}`;

  // Fases de la partida (Obertura / Mig joc / Final)
  const renderPhaseCell = (phaseObj, side) => {
    if (!phaseObj || phaseObj.accuracy === null) {
      return `<div class="phase-cell ${side}"><span class="phase-pct">—</span></div>`;
    }
    const g = phaseObj.grade;
    const badge = `<span class="phase-badge" style="background:${g.color}" title="${g.label}">${g.short}</span>`;
    const pct = `<span class="phase-pct">${phaseObj.accuracy.toFixed(0)}%</span>`;
    return side === 'white'
      ? `<div class="phase-cell white">${badge}${pct}</div>`
      : `<div class="phase-cell black">${pct}${badge}</div>`;
  };

  $('phasesTable').innerHTML = PHASE_LABELS.map(([key, label]) => `
    <div class="phase-row">
      ${renderPhaseCell(summary.white.phases?.[key], 'white')}
      <span class="phase-name">${label}</span>
      ${renderPhaseCell(summary.black.phases?.[key], 'black')}
    </div>
  `).join('');

  // Tots els 10 tipus de jugades en graella 2×5 clicable per saltar directament!
  const keys = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
  const grid = $('countsGrid');
  grid.innerHTML = keys.map((k) => {
    const meta = CLASSIFICATION_META[k];
    const wc = summary.white.counts[k] || 0;
    const bc = summary.black.counts[k] || 0;
    const total = wc + bc;
    return `
      <button class="count-chip" data-ctype="${k}" ${total === 0 ? 'disabled' : ''} title="${total ? `Saltar a la següent jugada: ${meta.label}` : `Cap jugada de tipus ${meta.label}`}">
        <span class="lbl" style="color:${meta.color}">${meta.short} ${meta.label}</span>
        <span>${wc} / ${bc}</span>
      </button>
    `;
  }).join('');

  grid.querySelectorAll('.count-chip:not(:disabled)').forEach((btn) => {
    btn.addEventListener('click', () => jumpToNextOfClassification(btn.dataset.ctype));
  });

  // Botó Practicar errors
  const retryCount = getRetryCandidates().length;
  const practiceBtn = $('btnPracticeErrors');
  practiceBtn.textContent = `🎯 Practicar errors (${retryCount})`;
  practiceBtn.disabled = retryCount === 0;
}

/**
 * Construeix el DOM de la taula de jugades UN SOL COP per partida (evita parpelleig i resets de scroll).
 */
function buildMovesTable() {
  const container = $('movesTable');
  const moves = state.review.moves;
  const rows = [];

  for (let i = 0; i < moves.length; i += 2) {
    const w = moves[i];
    const b = moves[i + 1];
    const cellHtml = (m) => {
      if (!m) return `<div></div>`;
      const meta = CLASSIFICATION_META[m.classification];
      return `
        <button class="move-cell" data-ply="${Number(m.ply)}">
          <span>${escapeHtml(m.san)}</span>
          <span class="move-tag" style="color:${meta.color}">${meta.short}</span>
        </button>
      `;
    };
    rows.push(`
      <div class="move-row">
        <div class="move-num">${w.moveNumber}.</div>
        ${cellHtml(w)}
        ${cellHtml(b)}
      </div>
    `);
  }

  container.innerHTML = rows.join('');
  container.scrollTop = 0;
  container.querySelectorAll('.move-cell').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.retry) exitRetry({ restorePly: false });
      goToPly(Number(btn.dataset.ply), { playAudio: true });
    });
  });
}

function updateMovesTableActive() {
  const container = $('movesTable');
  const prev = container.querySelector('.move-cell.active');
  if (prev) prev.classList.remove('active');

  if (state.branch || state.currentPly <= 0) return;
  const activeBtn = container.querySelector(`.move-cell[data-ply="${state.currentPly}"]`);
  if (!activeBtn) return;

  activeBtn.classList.add('active');

  // Scroll intern NOMÉS dins la caixa .moves-table (sense moure mai la pàgina principal)
  if (container.scrollHeight > container.clientHeight) {
    const top = activeBtn.offsetTop - container.offsetTop;
    const bottom = top + activeBtn.offsetHeight;
    if (top < container.scrollTop) {
      container.scrollTop = top;
    } else if (bottom > container.scrollTop + container.clientHeight) {
      container.scrollTop = bottom - container.clientHeight;
    }
  }
}

function updateNavButtons() {
  if (!state.review) return;
  if (state.retry) {
    $('btnFirst').disabled = true;
    $('btnPrev').disabled = true;
    $('btnNext').disabled = true;
    $('btnLast').disabled = true;
    return;
  }
  if (state.branch) {
    $('btnFirst').disabled = false;
    $('btnPrev').disabled = false;
    $('btnNext').disabled = state.branch.cursor >= state.branch.nodes.length - 1;
    $('btnLast').disabled = state.branch.cursor >= state.branch.nodes.length - 1;
    return;
  }
  const maxPly = state.review.moves.length;
  $('btnFirst').disabled = state.currentPly <= 0;
  $('btnPrev').disabled = state.currentPly <= 0;
  $('btnNext').disabled = state.currentPly >= maxPly;
  $('btnLast').disabled = state.currentPly >= maxPly;
}

function renderAllViews() {
  renderBranchBar();
  renderRetryBar();
  renderPlayerStrips();
  renderBoard();
  renderEvalBar();
  renderMoveCard();
  renderChart();
  updateMovesTableActive();
  updateNavButtons();
}

function stopLiveAnalysis() {
  state.liveAnalysisSeq++;
  if (!state.analyzing) {
    state.engine.stop();
    state.engine.aborted = false;
  }
}

function exitBranch(targetPly = null) {
  stopLiveAnalysis();
  clearSelection();
  const ply = targetPly !== null
    ? targetPly
    : (state.branch ? state.branch.basePly : state.currentPly);
  state.branch = null;
  const maxPly = state.review ? state.review.moves.length : 0;
  state.currentPly = Math.max(0, Math.min(maxPly, ply));
  renderAllViews();
}

function goToPly(ply, { playAudio = false } = {}) {
  if (!state.review) return;
  exitBranch(ply);
  if (playAudio && state.currentPly > 0) {
    const move = state.review.moves[state.currentPly - 1];
    if (move) playMoveSound(move, move.fen);
  }
}

function jumpToBranchIndex(idx, { playAudio = false } = {}) {
  if (!state.branch) return;
  clearSelection();
  if (idx < 0) {
    exitBranch(state.branch.basePly);
    return;
  }
  state.branch.cursor = Math.min(idx, state.branch.nodes.length - 1);
  const node = state.branch.nodes[state.branch.cursor];
  if (playAudio && node) {
    playMoveSound(node, node.fen);
  }
  renderAllViews();
  if (node && !node.evalEntry && !state.analyzing && !state.branchPaused) {
    analyzeBranchNodeLive(state.branch.cursor);
  }
}

function clearRetryTimers() {
  if (state.retry?.flashTimer) {
    clearTimeout(state.retry.flashTimer);
    state.retry.flashTimer = null;
  }
}

function exitRetry({ restorePly = true } = {}) {
  if (!state.retry) return;
  clearRetryTimers();
  if (state.retry.checking && !state.analyzing) {
    state.engine.stop();
    state.engine.aborted = false;
  }
  const targetPly = state.retry.targetPly;
  state.retry = null;
  clearSelection();
  if (restorePly) {
    goToPly(targetPly);
  } else {
    renderAllViews();
  }
}

function startRetryAtPly(targetPly, queue = null, queueIdx = 0) {
  if (!state.review || targetPly < 1 || targetPly > state.review.moves.length) return;
  stopLiveAnalysis();
  clearRetryTimers();
  clearSelection();
  state.branch = null;
  state.currentPly = targetPly;

  const playedMove = state.review.moves[targetPly - 1];
  const prevMove = targetPly > 1 ? state.review.moves[targetPly - 2] : null;
  const prevFen = prevMove ? prevMove.fen : state.review.initialFen;
  const prevEvalEntry = prevMove ? prevMove.evalEntry : state.review.initialEvalEntry;
  const prevCpWhite = prevMove ? prevMove.cpWhite : state.review.initialCpWhite;

  state.retry = {
    targetPly,
    prevFen,
    prevEvalEntry,
    prevCpWhite,
    playedMove,
    bestMoveUci: playedMove.bestMoveUci,
    bestSan: playedMove.bestSan || playedMove.bestMoveUci,
    attempts: 0,
    showHint: false,
    solved: false,
    revealed: false,
    solvedFen: null,
    solvedMove: null,
    tempFlashFen: null,
    tempFlashMove: null,
    checking: false,
    feedback: '',
    feedbackType: '',
    queue,
    queueIdx,
    flashTimer: null
  };

  renderAllViews();
}

function findNextRetryPly() {
  if (!state.retry || !state.review) return null;
  const r = state.retry;
  if (r.queue && r.queueIdx + 1 < r.queue.length) {
    return { ply: r.queue[r.queueIdx + 1].ply, queue: r.queue, queueIdx: r.queueIdx + 1 };
  }
  const candidates = getRetryCandidates();
  const next = candidates.find((m) => m.ply > r.targetPly);
  return next ? { ply: next.ply, queue: null, queueIdx: 0 } : null;
}

async function handleRetryUserMove(from, to, promotion = undefined) {
  const r = state.retry;
  if (!r || r.solved || r.checking || r.tempFlashFen) return;

  const chess = new Chess(r.prevFen);
  const move = chess.move({ from, to, promotion });
  if (!move) return;

  clearSelection();
  const uci = `${move.from}${move.to}${move.promotion || ''}`;
  const afterFen = chess.fen();

  if (uci === r.bestMoveUci) {
    r.solved = true;
    r.solvedFen = afterFen;
    r.solvedMove = move;
    r.feedback = `✓ Excel·lent! Has trobat la millor jugada (${r.bestSan}).`;
    r.feedbackType = 'ok';
    playSound('correct');
    renderAllViews();
    return;
  }

  // Comprovació ràpida amb la 2a línia ja calculada si coincideix
  let winLoss = null;
  const winBefore = r.prevEvalEntry ? evalEntryToWinWhite(r.prevEvalEntry) : cpToWinPct(r.prevCpWhite);
  const isWhite = r.playedMove.color === 'w';

  if (chess.isCheckmate()) {
    winLoss = 0;
  } else if (r.prevEvalEntry?.secondPv?.[0] === uci && r.prevEvalEntry?.secondEval) {
    const winSecond = evalEntryToWinWhite({ eval: r.prevEvalEntry.secondEval });
    winLoss = isWhite ? (winBefore - winSecond) : (winSecond - winBefore);
  }

  if (winLoss === null) {
    r.checking = true;
    r.feedback = 'Comprovant jugada amb Stockfish...';
    r.feedbackType = '';
    renderRetryBar();

    try {
      await state.engine.init();
      const res = await state.engine.analyzeFen(afterFen, 10);
      if (!state.retry || state.retry !== r) return;
      r.checking = false;

      if (res && !res.aborted) {
        const winAfter = evalEntryToWinWhite(res);
        winLoss = isWhite ? (winBefore - winAfter) : (winAfter - winBefore);
      } else {
        winLoss = 99;
      }
    } catch {
      if (!state.retry || state.retry !== r) return;
      r.checking = false;
      winLoss = 99;
    }
  }

  if (winLoss <= 2.5) {
    r.solved = true;
    r.solvedFen = afterFen;
    r.solvedMove = move;
    r.feedback = '✓ Bona alternativa! També manté la posició.';
    r.feedbackType = 'ok';
    playSound('correct');
    renderAllViews();
    return;
  }

  // Jugada incorrecta: mostra breument 650ms i restaura prevFen
  r.attempts += 1;
  r.tempFlashFen = afterFen;
  r.tempFlashMove = move;
  r.feedback = `Aquesta jugada no resol el problema (${move.san}). Torna-ho a provar o demana una pista.`;
  r.feedbackType = 'err';
  playSound('wrong');
  renderAllViews();

  clearRetryTimers();
  r.flashTimer = setTimeout(() => {
    if (!state.retry || state.retry !== r) return;
    r.tempFlashFen = null;
    r.tempFlashMove = null;
    r.flashTimer = null;
    renderAllViews();
  }, 650);
}

function playUserMove(from, to, promotion = undefined) {
  if (state.retry) {
    handleRetryUserMove(from, to, promotion);
    return;
  }

  const ctx = getActivePositionContext();
  if (!ctx || state.analyzing) return;

  const chess = new Chess(ctx.fen);
  const legalBefore = chess.moves().length;
  const move = chess.move({ from, to, promotion });
  if (!move) return;

  clearSelection();
  const uci = `${move.from}${move.to}${move.promotion || ''}`;

  if (!state.branch) {
    const nextMain = state.review.moves[state.currentPly];
    if (nextMain && nextMain.uci === uci) {
      goToPly(state.currentPly + 1, { playAudio: true });
      return;
    }
  }

  if (state.branch) {
    const nextBranch = state.branch.nodes[state.branch.cursor + 1];
    if (nextBranch && nextBranch.uci === uci) {
      jumpToBranchIndex(state.branch.cursor + 1, { playAudio: true });
      return;
    }
  }

  if (!state.branch) {
    const basePly = state.currentPly;
    const baseMove = basePly === 0 ? null : state.review.moves[basePly - 1];
    state.branch = {
      basePly,
      baseFen: ctx.fen,
      baseEvalEntry: ctx.evalEntry,
      baseCpWhite: ctx.cpWhite,
      baseMoveObj: baseMove,
      baseClassification: baseMove?.classification || null,
      nodes: [],
      cursor: -1
    };
  } else {
    state.branch.nodes = state.branch.nodes.slice(0, state.branch.cursor + 1);
  }

  const prevNode = state.branch.cursor >= 0 ? state.branch.nodes[state.branch.cursor] : null;
  const prevPly = prevNode ? prevNode.ply : state.branch.basePly;
  const newPly = prevPly + 1;
  const moveNumber = Math.floor((newPly - 1) / 2) + 1;
  const afterFen = chess.fen();

  const newNode = {
    ply: newPly,
    moveNumber,
    color: move.color,
    san: move.san,
    uci,
    from: move.from,
    to: move.to,
    piece: move.piece,
    captured: move.captured || null,
    promotion: move.promotion || null,
    flags: move.flags || '',
    prevFen: ctx.fen,
    fen: afterFen,
    legalMovesBefore: legalBefore,
    eval: null,
    evalEntry: null,
    cpWhite: ctx.cpWhite,
    liveDepth: 0,
    nextBestMoveUci: null,
    nextBestLineSan: [],
    nextSecondLineSan: [],
    classification: null,
    comment: state.branchPaused
      ? 'Motor en pausa. Mou peces lliurement o prem ▶ Reprendre per analitzar.'
      : 'Analitzant variant en viu amb Stockfish 19...',
    analyzing: !state.branchPaused
  };

  state.branch.nodes.push(newNode);
  state.branch.cursor = state.branch.nodes.length - 1;
  playMoveSound(move, afterFen);
  renderAllViews();

  if (!state.branchPaused) {
    analyzeBranchNodeLive(state.branch.cursor);
  }
}

async function analyzeBranchNodeLive(nodeIndex) {
  if (!state.branch || state.analyzing || state.branchPaused) return;
  const node = state.branch.nodes[nodeIndex];
  if (!node) return;

  node.analyzing = true;
  if (!node.evalEntry) {
    node.comment = 'Analitzant variant en viu amb Stockfish 19...';
    if (state.branch.cursor === nodeIndex) renderMoveCard();
  }

  const mySeq = ++state.liveAnalysisSeq;
  const targetDepth = Math.min(18, Math.max(12, Number($('branchDepthSelect')?.value) || 12));

  const prevEvalEntry = nodeIndex === 0
    ? state.branch.baseEvalEntry
    : state.branch.nodes[nodeIndex - 1]?.evalEntry;
  const prevMoveObj = nodeIndex === 0
    ? state.branch.baseMoveObj
    : state.branch.nodes[nodeIndex - 1];
  const prevClass = nodeIndex === 0
    ? state.branch.baseClassification
    : state.branch.nodes[nodeIndex - 1]?.classification;

  const chess = new Chess(node.fen);
  const applyEvalEntry = (entry, depthReached, isFinal) => {
    if (mySeq !== state.liveAnalysisSeq || !state.branch || state.branchPaused) return;
    node.evalEntry = entry;
    node.liveDepth = depthReached;
    node.analyzing = !isFinal;
    node.cpWhite = entry.isMateTerminal
      ? (entry.winner === 'w' ? 1000 : -1000)
      : (entry.isDrawTerminal ? 0 : evalToCpWhite(entry.eval));
    node.eval = entry.isMateTerminal
      ? { type: 'mate', value: 0, winner: entry.winner, label: 'MAT' }
      : entry.eval;
    node.nextBestMoveUci = entry.bestMove || entry.pv?.[0] || null;
    node.nextBestLineSan = entry.pv?.length ? uciLineToSan(node.fen, entry.pv, 6) : [];
    node.nextSecondLineSan = entry.secondPv?.length ? uciLineToSan(node.fen, entry.secondPv, 5) : [];

    if (prevEvalEntry) {
      const graded = evaluateSingleMove({
        prevFen: node.prevFen,
        currFen: node.fen,
        moveObj: node,
        prevEvalEntry,
        currEvalEntry: entry,
        ply: node.ply,
        legalMovesBefore: node.legalMovesBefore,
        isBook: false,
        prevMoveObj,
        prevClassification: prevClass
      });
      node.classification = graded.classification;
      node.comment = graded.comment;
    } else {
      node.comment = `Variant avaluada (${formatEval(node.eval)}).`;
    }

    if (state.branch && state.branch.cursor === nodeIndex) {
      renderBranchBar();
      renderPlayerStrips();
      renderBoard();
      renderEvalBar();
      renderMoveCard();
    }
  };

  if (chess.isCheckmate()) {
    const winner = chess.turn() === 'b' ? 'w' : 'b';
    applyEvalEntry({ eval: { type: 'mate', value: 0 }, secondEval: null, isMateTerminal: true, winner, bestMove: null, pv: [], secondPv: [] }, 0, true);
    return;
  }
  if (chess.isDraw()) {
    applyEvalEntry({ eval: { type: 'cp', value: 0 }, secondEval: null, isDrawTerminal: true, bestMove: null, pv: [], secondPv: [] }, 0, true);
    return;
  }

  try {
    state.engine.aborted = false;
    await state.engine.init();
    const res = await state.engine.analyzeFen(node.fen, targetDepth, (partial) => {
      applyEvalEntry(partial, partial.depth, false);
    });
    if (res && !res.aborted) {
      applyEvalEntry(res, res.depth || targetDepth, true);
    }
  } catch (err) {
    if (mySeq === state.liveAnalysisSeq && state.branch) {
      node.analyzing = false;
      node.comment = `No s'ha pogut analitzar la variant: ${err.message || err}`;
      renderMoveCard();
    }
  }
}

function showPromotionPicker(from, to, color) {
  state.pendingPromotion = { from, to, color };
  const modal = $('promoModal');
  const pieces = ['q', 'r', 'b', 'n'];
  modal.innerHTML = pieces.map((p) => `
    <button class="promo-btn" data-promo="${p}" title="Coronar a ${p.toUpperCase()}">
      <svg viewBox="0 0 45 45" width="40" height="40">${PIECE_SVG_INNER[`${color}${p}`]}</svg>
    </button>
  `).join('');
  modal.classList.remove('hidden');

  modal.onclick = () => {
    clearSelection();
    renderBoard();
  };

  modal.querySelectorAll('.promo-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const promo = btn.dataset.promo;
      const pending = state.pendingPromotion;
      clearSelection();
      if (pending) playUserMove(pending.from, pending.to, promo);
    });
  });
}

function tryExecuteMove(from, to) {
  const ctx = getActivePositionContext();
  if (!ctx) return false;
  const chess = new Chess(ctx.fen);
  const matching = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!matching.length) return false;

  if (matching.some((m) => m.promotion)) {
    showPromotionPicker(from, to, chess.turn());
    return true;
  }

  playUserMove(from, to);
  return true;
}

function setupBoardInteraction() {
  const svg = $('boardSvg');

  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !state.review || state.analyzing) return;
    if (state.retry && (state.retry.solved || state.retry.checking || state.retry.tempFlashFen)) return;

    const ctx = getActivePositionContext();
    if (!ctx) return;

    const pt = clientToBoardPoint(e.clientX, e.clientY);
    const sq = coordsToSquare(pt.x, pt.y, state.flipped);
    if (!sq) return;

    if (state.selectedSq && state.legalTargets.some((m) => m.to === sq)) {
      tryExecuteMove(state.selectedSq, sq);
      return;
    }

    const chess = new Chess(ctx.fen);
    const piece = chess.get(sq);
    if (piece && piece.color === chess.turn()) {
      const moves = chess.moves({ square: sq, verbose: true });
      state.selectedSq = sq;
      state.legalTargets = moves;
      state.drag = {
        from: sq,
        pieceKey: `${piece.color}${piece.type}`,
        startX: pt.x,
        startY: pt.y,
        x: pt.x,
        y: pt.y,
        moved: false
      };
      try { svg.setPointerCapture(e.pointerId); } catch {}
      renderBoard();
    } else {
      clearSelection();
      renderBoard();
    }
  });

  svg.addEventListener('pointermove', (e) => {
    if (!state.drag) return;
    const pt = clientToBoardPoint(e.clientX, e.clientY);
    const dist = Math.hypot(pt.x - state.drag.startX, pt.y - state.drag.startY);
    if (dist > 4) state.drag.moved = true;
    state.drag.x = pt.x;
    state.drag.y = pt.y;
    if (state.drag.moved) renderBoard();
  });

  const finishDrag = (e) => {
    if (!state.drag) return;
    const dragInfo = state.drag;
    state.drag = null;
    try { svg.releasePointerCapture(e.pointerId); } catch {}

    if (dragInfo.moved) {
      const pt = clientToBoardPoint(e.clientX, e.clientY);
      const destSq = coordsToSquare(pt.x, pt.y, state.flipped);
      if (destSq && destSq !== dragInfo.from && tryExecuteMove(dragInfo.from, destSq)) {
        return;
      }
      clearSelection();
      renderBoard();
    }
  };

  svg.addEventListener('pointerup', finishDrag);
  svg.addEventListener('pointercancel', finishDrag);
}

function applyLoadedReview(pgn, review) {
  state.rawPgn = pgn;
  state.review = review;
  state.currentPly = 0;
  state.branch = null;
  state.retry = null;

  // Orientació automàtica del tauler si l'usuari desat jugava amb Negres
  const myUser = ($('usernameInput').value || '').trim().toLowerCase();
  if (myUser) {
    const wName = (review.summary.white.name || '').toLowerCase();
    const bName = (review.summary.black.name || '').toLowerCase();
    if (bName === myUser && wName !== myUser) {
      state.flipped = true;
    } else if (wName === myUser) {
      state.flipped = false;
    }
  }

  $('reviewView').classList.remove('hidden');
  renderSummary();
  buildMovesTable();
  goToPly(0);
}

async function renderHistoryList() {
  const listEl = $('historyList');
  const countLabel = $('historyCountLabel');
  try {
    const items = await listReviewHistory();
    countLabel.textContent = items.length
      ? `${items.length} partida${items.length === 1 ? '' : 'es'} desades`
      : 'Cap partida revisada encara';
    $('btnClearHistory').disabled = items.length === 0;

    if (!items.length) {
      listEl.innerHTML = `<div class="hint">Analitza una partida per veure-la guardada aquí i recarregar-la a l'instant.</div>`;
      return;
    }

    listEl.innerHTML = items.map((item) => {
      const wAcc = item.whiteAcc !== null && item.whiteAcc !== undefined ? `${Number(item.whiteAcc).toFixed(1)}%` : '—';
      const bAcc = item.blackAcc !== null && item.blackAcc !== undefined ? `${Number(item.blackAcc).toFixed(1)}%` : '—';
      const perf = (item.whitePerf || item.blackPerf)
        ? ` · Elo ${escapeHtml(item.whitePerf || '?')}/${escapeHtml(item.blackPerf || '?')}`
        : '';
      const keyEsc = escapeHtml(item.key);
      return `
        <div class="history-item" data-hkey="${keyEsc}" role="button" tabindex="0">
          <div class="history-item-main">
            <div class="history-item-players">
              <strong>${escapeHtml(item.white || 'Blanques')}</strong> vs <strong>${escapeHtml(item.black || 'Negres')}</strong> (${escapeHtml(item.result || '*')})
            </div>
            <div class="history-item-sub">
              <span class="acc-pill">${wAcc} / ${bAcc}</span>
              <span>d${Number(item.depth) || 12}${perf}</span>
              ${item.openingName ? `<span>· ${escapeHtml(item.openingName)}</span>` : ''}
            </div>
          </div>
          <button class="history-del-btn" data-delkey="${keyEsc}" type="button" title="Esborrar entrada" aria-label="Esborrar entrada">×</button>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.history-item').forEach((row) => {
      const load = async () => {
        if (state.analyzing) return;
        const data = await getHistoryReviewByKey(row.dataset.hkey);
        if (!data) {
          showAlert('No s\'ha trobat aquesta partida a l\'historial.', 'warn');
          await renderHistoryList();
          return;
        }
        $('pgnInput').value = data.pgn;
        applyLoadedReview(data.pgn, data.review);
        showAlert('⚡ Partida carregada des de l\'historial local.', 'info');
      };
      row.addEventListener('click', load);
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          load();
        }
      });
    });

    listEl.querySelectorAll('.history-del-btn').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await deleteHistoryEntry(btn.dataset.delkey);
        await renderHistoryList();
      });
    });
  } catch {
    countLabel.textContent = 'Historial no disponible';
  }
}

async function runAnalysis(pgn, forceRecalc = false) {
  if (state.analyzing) return;
  showAlert('');
  stopLiveAnalysis();
  clearRetryTimers();
  clearSelection();
  state.branch = null;
  state.retry = null;

  const depth = Number($('depthSelect').value) || 12;

  if (!forceRecalc) {
    try {
      const cached = await getCachedReview(pgn, depth);
      if (cached) {
        applyLoadedReview(pgn, cached);
        showAlert('⚡ Partida carregada des de la memòria cau local.', 'info');
        return;
      }
    } catch {
      // Continuem amb anàlisi normal si falla la lectura de catxé
    }
  }

  state.analyzing = true;
  state.rawPgn = pgn;
  $('reviewView').classList.add('hidden');
  setProgress(true, 'Iniciant Stockfish 19 WASM...', 0, 1);

  try {
    await state.engine.init();
    const review = await analyzeGame(state.engine, pgn, depth, ({ done, total }) => {
      setProgress(true, `Analitzant a profunditat ${depth}...`, done, total);
    });
    setProgress(false);
    applyLoadedReview(pgn, review);

    try {
      await saveReviewToCache(pgn, review);
      await renderHistoryList();
    } catch {}
  } catch (err) {
    setProgress(false);
    if (err.message === 'ANALYZE_ABORTED') {
      showAlert('Anàlisi aturada.', 'info');
    } else {
      showAlert(err.message || 'No s\'ha pogut analitzar la partida.');
    }
  } finally {
    state.analyzing = false;
  }
}

async function handleReadCurrentTab() {
  showAlert('');
  try {
    const resp = await chrome.runtime.sendMessage({ type: 'GET_ACTIVE_CHESS_GAME' });
    if (!resp?.ok) {
      if (resp?.reason === 'not_chess_com') {
        showAlert('La pestanya activa no és de Chess.com. Obre una partida acabada o usa "Partides" / "PGN".', 'warn');
      } else if (resp?.reason === 'content_script_missing') {
        showAlert('Recarrega la pestanya de Chess.com (F5) i torna-ho a intentar, o usa la pestanya "Partides".', 'warn');
      } else {
        showAlert('No s\'ha pogut llegir la pestanya activa.');
      }
      return;
    }

    if (resp.fairPlayBlocked) {
      showAlert('Bloqueig de Fair Play: aquesta partida sembla estar en curs. Per seguretat, només analitzem partides ja acabades.', 'warn');
      return;
    }

    if (resp.pgn) {
      try {
        parsePgnToPositions(resp.pgn);
        $('pgnInput').value = resp.pgn;
        await runAnalysis(resp.pgn);
        return;
      } catch {
        // Fallback cap a l'API oficial per gameId
      }
    }

    if (resp.gameId && resp.usernames?.length) {
      showAlert('Cercant el PGN oficial de la partida a l\'API pública de Chess.com...', 'info');
      const apiPgn = await fetchGameByIdFromApi(resp.usernames, resp.gameId);
      if (apiPgn) {
        $('pgnInput').value = apiPgn;
        await runAnalysis(apiPgn);
        return;
      }
    }

    if (resp.usernames?.length) {
      $('usernameInput').value = resp.usernames[0];
      showAlert('No s\'ha pogut llegir el PGN directe de la pàgina. Clica "Carregar" a "Partides" per agafar-lo via l\'API oficial.', 'info');
      switchTab('tab-api');
      return;
    }

    showAlert('No s\'ha trobat cap PGN llegible. Obre el botó de compartir PGN a Chess.com o usa "Partides".', 'warn');
  } catch (err) {
    showAlert(`Error llegint la pestanya: ${err.message || err}`);
  }
}

function formatGameOutcomeForUser(game, usernameLower) {
  const isWhite = (game.white || '').toLowerCase() === usernameLower;
  const res = isWhite ? game.whiteResult : game.blackResult;
  if (res === 'win') return { cls: 'win', text: 'G', title: 'Victòria' };
  if (['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(res)) {
    return { cls: 'draw', text: '=', title: 'Taules' };
  }
  return { cls: 'loss', text: 'P', title: 'Derrota' };
}

function formatShortDate(unixSec) {
  if (!unixSec) return '';
  const d = new Date(unixSec * 1000);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

async function handleLoadGames() {
  const username = $('usernameInput').value.trim();
  const listEl = $('gamesList');
  listEl.innerHTML = '';
  showAlert('');
  if (!username) {
    showAlert('Introdueix el teu nom d\'usuari de Chess.com.', 'warn');
    return;
  }

  await chrome.storage.local.set({ chessUsername: username });
  $('btnLoadGames').disabled = true;
  $('btnLoadGames').textContent = '...';

  try {
    const games = await fetchRecentChessComGames(username, 12);
    if (!games.length) {
      showAlert('No s\'han trobat partides acabades recents.', 'info');
      return;
    }
    const lowerUser = username.toLowerCase();
    listEl.innerHTML = games.map((g, i) => {
      const outcome = formatGameOutcomeForUser(g, lowerUser);
      const dateStr = formatShortDate(g.endTime);
      return `
        <button class="game-item" data-idx="${i}">
          <div>
            <strong>${escapeHtml(g.white)}</strong> (${escapeHtml(g.whiteRating || '?')}) vs <strong>${escapeHtml(g.black)}</strong> (${escapeHtml(g.blackRating || '?')})
          </div>
          <div class="game-item-right">
            <span class="game-item-meta">${escapeHtml(g.timeClass)}${dateStr ? ` · ${escapeHtml(dateStr)}` : ''}</span>
            <span class="res-badge ${outcome.cls}" title="${escapeHtml(outcome.title)}">${escapeHtml(outcome.text)}</span>
          </div>
        </button>
      `;
    }).join('');

    listEl.querySelectorAll('.game-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = games[Number(btn.dataset.idx)];
        $('pgnInput').value = g.pgn;
        runAnalysis(g.pgn);
      });
    });
  } catch (err) {
    showAlert(err.message || 'Error carregant partides de l\'API pública.');
  } finally {
    $('btnLoadGames').disabled = false;
    $('btnLoadGames').textContent = 'Carregar';
  }
}

function switchTab(tabId) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tabId));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === tabId));
  if (tabId === 'tab-history') renderHistoryList();
}

function stepPrev() {
  if (!state.review || state.retry) return;
  if (state.branch) {
    jumpToBranchIndex(state.branch.cursor - 1);
  } else {
    goToPly(state.currentPly - 1);
  }
}

function stepNext() {
  if (!state.review || state.retry) return;
  if (state.branch) {
    if (state.branch.cursor < state.branch.nodes.length - 1) {
      jumpToBranchIndex(state.branch.cursor + 1, { playAudio: true });
    }
  } else {
    goToPly(state.currentPly + 1, { playAudio: true });
  }
}

function stepFirst() {
  if (!state.review || state.retry) return;
  if (state.branch) {
    exitBranch(state.branch.basePly);
  } else {
    goToPly(0);
  }
}

function stepLast() {
  if (!state.review || state.retry) return;
  if (state.branch) {
    jumpToBranchIndex(state.branch.nodes.length - 1, { playAudio: true });
  } else {
    goToPly(state.review.moves.length);
  }
}

function downloadPgnFile(text, review) {
  const safe = (s) => (s || 'player').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 24);
  const w = safe(review?.summary?.white?.name);
  const b = safe(review?.summary?.black?.name);
  const filename = `chess-review-${w}-vs-${b}.pgn`;
  const blob = new Blob([text], { type: 'application/x-chess-pgn;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function init() {
  const stored = await chrome.storage.local.get(['depth', 'chessUsername', 'soundMuted']);
  if (stored.depth) $('depthSelect').value = String(stored.depth);
  if (stored.chessUsername) $('usernameInput').value = stored.chessUsername;
  setMuted(Boolean(stored.soundMuted));
  updateMuteButton();

  $('btnMute').addEventListener('click', async () => {
    setMuted(!isMuted());
    updateMuteButton();
    await chrome.storage.local.set({ soundMuted: isMuted() });
  });

  $('depthSelect').addEventListener('change', async (e) => {
    await chrome.storage.local.set({ depth: Number(e.target.value) });
  });

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  $('btnReadTab').addEventListener('click', handleReadCurrentTab);
  $('btnLoadGames').addEventListener('click', handleLoadGames);
  $('usernameInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleLoadGames();
  });

  $('btnAnalyzePgn').addEventListener('click', () => {
    const pgn = $('pgnInput').value.trim();
    if (!pgn) {
      showAlert('Enganxa un PGN abans d\'analitzar.', 'warn');
      return;
    }
    runAnalysis(pgn);
  });

  $('btnClearHistory').addEventListener('click', async () => {
    await clearReviewHistory();
    await renderHistoryList();
    showAlert('Historial esborrat.', 'info');
  });

  $('btnStop').addEventListener('click', () => state.engine.stop());
  $('btnFirst').addEventListener('click', stepFirst);
  $('btnPrev').addEventListener('click', stepPrev);
  $('btnNext').addEventListener('click', stepNext);
  $('btnLast').addEventListener('click', stepLast);

  // Controls Variant en viu
  $('branchDepthSelect').addEventListener('change', () => {
    if (state.branch && state.branch.cursor >= 0 && !state.branchPaused && !state.analyzing) {
      stopLiveAnalysis();
      analyzeBranchNodeLive(state.branch.cursor);
    }
  });

  $('btnBranchPause').addEventListener('click', () => {
    state.branchPaused = !state.branchPaused;
    if (state.branchPaused) {
      stopLiveAnalysis();
      if (state.branch && state.branch.cursor >= 0) {
        const node = state.branch.nodes[state.branch.cursor];
        if (node) {
          node.analyzing = false;
          if (!node.evalEntry) {
            node.comment = 'Motor en pausa. Mou peces lliurement o prem ▶ Reprendre per analitzar.';
          }
        }
      }
      renderAllViews();
    } else {
      renderBranchBar();
      if (state.branch && state.branch.cursor >= 0 && !state.analyzing) {
        analyzeBranchNodeLive(state.branch.cursor);
      }
    }
  });

  $('btnBranchUndo').addEventListener('click', stepPrev);
  $('btnBranchExit').addEventListener('click', () => exitBranch());

  // Controls Retry Mistakes
  $('btnPracticeErrors').addEventListener('click', () => {
    const candidates = getRetryCandidates();
    if (!candidates.length) return;
    startRetryAtPly(candidates[0].ply, candidates, 0);
  });

  $('btnRetryMove').addEventListener('click', () => {
    if (!state.review || state.currentPly < 1) return;
    startRetryAtPly(state.currentPly, null, 0);
  });

  $('btnRetryHint').addEventListener('click', () => {
    if (!state.retry || state.retry.solved) return;
    state.retry.showHint = true;
    renderAllViews();
  });

  $('btnRetryReveal').addEventListener('click', () => {
    if (!state.retry || state.retry.solved || state.retry.checking) return;
    clearRetryTimers();
    state.retry.tempFlashFen = null;
    state.retry.tempFlashMove = null;
    state.retry.solved = true;
    state.retry.revealed = true;
    state.retry.feedback = `Millor jugada: ${state.retry.bestSan}.`;
    state.retry.feedbackType = 'ok';
    renderAllViews();
  });

  $('btnRetryNext').addEventListener('click', () => {
    const next = findNextRetryPly();
    if (next) {
      startRetryAtPly(next.ply, next.queue, next.queueIdx);
    } else {
      exitRetry({ restorePly: true });
    }
  });

  $('btnRetryExit').addEventListener('click', () => exitRetry({ restorePly: true }));

  $('btnTryBest').addEventListener('click', () => {
    const ctx = getActivePositionContext();
    if (!ctx || !ctx.move) return;
    const action = $('btnTryBest').dataset.action;

    if (action === 'play-next-best' && ctx.move.nextBestMoveUci) {
      const u = ctx.move.nextBestMoveUci;
      playUserMove(u.slice(0, 2), u.slice(2, 4), u[4]);
    } else if (action === 'try-best-alt' && !ctx.isBranch && ctx.move.bestMoveUci) {
      const bestUci = ctx.move.bestMoveUci;
      const prevPly = state.currentPly - 1;
      goToPly(prevPly);
      playUserMove(bestUci.slice(0, 2), bestUci.slice(2, 4), bestUci[4]);
    }
  });

  $('btnFlip').addEventListener('click', () => {
    state.flipped = !state.flipped;
    renderPlayerStrips();
    renderBoard();
    renderEvalBar();
  });

  $('btnExportPgn').addEventListener('click', async () => {
    if (!state.review) return;
    const annotated = buildAnnotatedPgn(state.review);
    let copied = false;
    try {
      await navigator.clipboard.writeText(annotated);
      copied = true;
    } catch {}
    downloadPgnFile(annotated, state.review);
    showAlert(
      copied
        ? 'PGN anotat copiat al porta-retalls i descarregat!'
        : 'Fitxer PGN anotat descarregat!',
      'info'
    );
  });

  $('btnLichess').addEventListener('click', async () => {
    if (!state.rawPgn) return;
    try {
      await navigator.clipboard.writeText(state.rawPgn);
      showAlert('PGN copiat! S\'obre lichess.org/paste per enganxar-lo amb Ctrl+V.', 'info');
    } catch {
      showAlert('Obre lichess.org/paste i enganxa el PGN des de la pestanya "PGN".', 'info');
    }
    chrome.tabs.create({ url: 'https://lichess.org/paste' });
  });

  document.addEventListener('keydown', (e) => {
    if (!state.review) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'Escape') {
      if (state.pendingPromotion) {
        e.preventDefault();
        clearSelection();
        renderBoard();
      } else if (state.retry) {
        e.preventDefault();
        exitRetry({ restorePly: true });
      } else if (state.branch) {
        e.preventDefault();
        exitBranch();
      }
      return;
    }
    if (state.retry) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); stepPrev(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); stepNext(); }
    else if (e.key === 'Home') { e.preventDefault(); stepFirst(); }
    else if (e.key === 'End') { e.preventDefault(); stepLast(); }
  });

  setupBoardInteraction();
  await renderHistoryList();
}

init();
