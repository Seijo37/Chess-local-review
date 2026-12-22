import { Chess } from '../vendor/chess.js';
import { PIECE_SVG_INNER } from './pieces.js';
import {
  StockfishEngine,
  analyzeGame,
  fetchRecentChessComGames,
  fetchGameByIdFromApi,
  parsePgnToPositions,
  CLASSIFICATION_META,
  formatEval,
  cpToWinPct
} from './analyzer.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

const state = {
  engine: new StockfishEngine(),
  review: null,
  rawPgn: '',
  currentPly: 0,
  flipped: false,
  analyzing: false
};

const $ = (id) => document.getElementById(id);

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

function squareToCoords(sq, flipped) {
  const f = FILES.indexOf(sq[0]);
  const r = RANKS.indexOf(sq[1]);
  const col = flipped ? 7 - f : f;
  const row = flipped ? 7 - r : r;
  return { x: col * 40, y: row * 40 };
}

function renderBoard() {
  const svg = $('boardSvg');
  if (!state.review) return;

  const isInit = state.currentPly === 0;
  const move = isInit ? null : state.review.moves[state.currentPly - 1];
  const fen = isInit ? state.review.initialFen : move.fen;
  const chess = new Chess(fen);
  const board = chess.board();

  const parts = [];
  parts.push(`<defs>
    <marker id="bestArrowHead" markerWidth="6" markerHeight="6" refX="4.5" refY="3" orient="auto">
      <path d="M0,0 L6,3 L0,6 Z" fill="#81b64c" fill-opacity="0.94" />
    </marker>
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
      parts.push(`<rect x="${col * 40}" y="${row * 40}" width="40" height="40" fill="${fill}" />`);

      // Coordenades discretes a les vores
      if (col === 0) {
        parts.push(`<text x="2.5" y="${row * 40 + 10}" font-size="8" font-weight="700" fill="${isLight ? '#769656' : '#eeeed2'}">${RANKS[rIdx]}</text>`);
      }
      if (row === 7) {
        parts.push(`<text x="${col * 40 + 37}" y="317" text-anchor="end" font-size="8" font-weight="700" fill="${isLight ? '#769656' : '#eeeed2'}">${FILES[fIdx]}</text>`);
      }
    }
  }

  // Peces vectorials SVG (estil clàssic Chess.com)
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const piece = board[r][f];
      if (!piece) continue;
      const sqName = `${FILES[f]}${RANKS[r]}`;
      const { x, y } = squareToCoords(sqName, state.flipped);
      const inner = PIECE_SVG_INNER[`${piece.color}${piece.type}`];
      if (!inner) continue;
      parts.push(
        `<g transform="translate(${x}, ${y}) scale(0.8889)">${inner}</g>`
      );
    }
  }

  // Fletxa verda amb la millor jugada si la jugada feta no ha estat bona/òptima
  if (move && move.bestMoveFrom && move.bestMoveTo && move.uci !== move.bestMoveUci &&
      ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(move.classification)) {
    const a = squareToCoords(move.bestMoveFrom, state.flipped);
    const b = squareToCoords(move.bestMoveTo, state.flipped);
    parts.push(
      `<line x1="${a.x + 20}" y1="${a.y + 20}" x2="${b.x + 20}" y2="${b.y + 20}" stroke="#81b64c" stroke-width="5.5" stroke-linecap="round" stroke-opacity="0.9" marker-end="url(#bestArrowHead)" />`
    );
  }

  // Badge circular de classificació a la cantonada de la casella destí
  if (move) {
    const meta = CLASSIFICATION_META[move.classification];
    const { x, y } = squareToCoords(move.to, state.flipped);
    const bx = Math.min(311, x + 32);
    const by = Math.max(9, y + 8);
    parts.push(
      `<circle cx="${bx}" cy="${by}" r="8.5" fill="${meta.color}" stroke="#171411" stroke-width="1.4" />` +
      `<text x="${bx}" y="${by + 3.2}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#171411">${meta.short}</text>`
    );
  }

  svg.innerHTML = parts.join('');
}

function renderEvalBar() {
  if (!state.review) return;
  const isInit = state.currentPly === 0;
  const ev = isInit ? state.review.initialEval : state.review.moves[state.currentPly - 1].eval;
  const cpWhite = isInit ? state.review.initialCpWhite : state.review.moves[state.currentPly - 1].cpWhite;
  const whitePct = cpToWinPct(cpWhite);
  const blackPct = 100 - whitePct;

  $('evalBarBlack').style.height = `${blackPct.toFixed(1)}%`;
  const label = ev?.label || formatEval(ev);
  const textEl = $('evalBarText');
  textEl.textContent = label;
  if (whitePct >= 50) {
    textEl.style.top = 'auto';
    textEl.style.bottom = '4px';
    textEl.style.color = '#1c1813';
    textEl.style.textShadow = '0 0 3px rgba(255,255,255,0.75)';
  } else {
    textEl.style.bottom = 'auto';
    textEl.style.top = '4px';
    textEl.style.color = '#f5ecdc';
    textEl.style.textShadow = '0 0 3px rgba(0,0,0,0.8)';
  }
}

function renderMoveCard() {
  if (!state.review) return;
  if (state.currentPly === 0) {
    $('moveBadge').textContent = 'INICI';
    $('moveBadge').style.color = '#81b64c';
    $('moveBadge').style.borderColor = '#3d3a36';
    $('moveBadge').style.background = '#21201d';
    $('moveSanTitle').textContent = 'Posició inicial';
    $('moveEvalPill').textContent = formatEval(state.review.initialEval);
    $('moveComment').textContent = state.review.openingName
      ? `Obertura detectada: ${state.review.openingName}`
      : 'Prem ► o clica qualsevol jugada per començar la revisió.';
    $('bestLineBox').classList.add('hidden');
    return;
  }

  const move = state.review.moves[state.currentPly - 1];
  const meta = CLASSIFICATION_META[move.classification];
  const badge = $('moveBadge');
  badge.textContent = `${meta.short} ${meta.label}`;
  badge.style.color = meta.color;
  badge.style.background = meta.bg;
  badge.style.borderColor = meta.color;

  const prefix = move.color === 'w' ? `${move.moveNumber}.` : `${move.moveNumber}...`;
  $('moveSanTitle').textContent = `${prefix} ${move.san}`;
  $('moveEvalPill').textContent = move.eval?.label || formatEval(move.eval);
  $('moveComment').textContent = move.comment;

  const lineBox = $('bestLineBox');
  if (move.bestLineSan?.length && ['inaccuracy', 'mistake', 'miss', 'blunder', 'good'].includes(move.classification)) {
    lineBox.textContent = `Millor línia Stockfish: ${move.bestLineSan.join(' ')}`;
    lineBox.classList.remove('hidden');
  } else {
    lineBox.classList.add('hidden');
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
    const win = cpToWinPct(cp); // 0..100
    return H - (win / 100) * (H - 8) - 4;
  };

  const linePoints = pts.map((cp, i) => `${mapX(i).toFixed(1)},${mapY(cp).toFixed(1)}`).join(' ');
  const areaPoints = `0,${H} ${linePoints} ${W},${H}`;
  const midY = H / 2;
  const curX = mapX(state.currentPly);

  const markers = state.review.moves
    .filter((m) => ['mistake', 'miss', 'blunder', 'brilliant'].includes(m.classification))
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
    const rect = svg.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    goToPly(Math.round(ratio * n));
  };
}

function renderSummary() {
  const { summary, openingName } = state.review;
  $('whiteName').textContent = summary.white.name + (summary.white.elo ? ` (${summary.white.elo})` : '');
  $('blackName').textContent = summary.black.name + (summary.black.elo ? ` (${summary.black.elo})` : '');
  $('whiteAcc').textContent = `${summary.white.accuracy.toFixed(1)}%`;
  $('blackAcc').textContent = `${summary.black.accuracy.toFixed(1)}%`;
  $('gameResult').textContent = summary.result;
  $('openingLabel').textContent = openingName || '';

  const keys = ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder'];
  $('countsGrid').innerHTML = keys.map((k) => {
    const meta = CLASSIFICATION_META[k];
    const wc = summary.white.counts[k] || 0;
    const bc = summary.black.counts[k] || 0;
    return `
      <div class="count-chip">
        <span class="lbl" style="color:${meta.color}">${meta.short} ${meta.label}</span>
        <span>${wc} / ${bc}</span>
      </div>
    `;
  }).join('');
}

function renderMovesTable() {
  const container = $('movesTable');
  const moves = state.review.moves;
  const rows = [];

  for (let i = 0; i < moves.length; i += 2) {
    const w = moves[i];
    const b = moves[i + 1];
    const cellHtml = (m) => {
      if (!m) return `<div></div>`;
      const meta = CLASSIFICATION_META[m.classification];
      const active = m.ply === state.currentPly ? 'active' : '';
      return `
        <button class="move-cell ${active}" data-ply="${m.ply}">
          <span>${m.san}</span>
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
  container.querySelectorAll('.move-cell').forEach((btn) => {
    btn.addEventListener('click', () => goToPly(Number(btn.dataset.ply)));
  });

  // Scroll intern NOMÉS dins la caixa .moves-table (sense moure mai la pàgina principal)
  const activeBtn = container.querySelector('.move-cell.active');
  if (activeBtn && container.scrollHeight > container.clientHeight) {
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
  const maxPly = state.review ? state.review.moves.length : 0;
  $('btnFirst').disabled = state.currentPly <= 0;
  $('btnPrev').disabled = state.currentPly <= 0;
  $('btnNext').disabled = state.currentPly >= maxPly;
  $('btnLast').disabled = state.currentPly >= maxPly;
}

function goToPly(ply) {
  if (!state.review) return;
  const maxPly = state.review.moves.length;
  state.currentPly = Math.max(0, Math.min(maxPly, ply));
  renderBoard();
  renderEvalBar();
  renderMoveCard();
  renderChart();
  renderMovesTable();
  updateNavButtons();
}

async function runAnalysis(pgn) {
  if (state.analyzing) return;
  showAlert('');
  const depth = Number($('depthSelect').value) || 12;
  state.analyzing = true;
  state.rawPgn = pgn;
  $('reviewView').classList.add('hidden');
  setProgress(true, 'Iniciant Stockfish 19 WASM...', 0, 1);

  try {
    await state.engine.init();
    const review = await analyzeGame(state.engine, pgn, depth, ({ done, total }) => {
      setProgress(true, `Analitzant a profunditat ${depth}...`, done, total);
    });
    state.review = review;
    state.currentPly = 0;
    setProgress(false);
    $('reviewView').classList.remove('hidden');
    renderSummary();
    goToPly(0);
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
        showAlert('La pestanya activa no és de Chess.com. Obre una partida acabada o usa "Les meves partides" / "PGN manual".', 'warn');
      } else if (resp?.reason === 'content_script_missing') {
        showAlert('Recarrega la pestanya de Chess.com (F5) i torna-ho a intentar, o usa la pestanya "Les meves partides".', 'warn');
      } else {
        showAlert('No s\'ha pogut llegir la pestanya activa.');
      }
      return;
    }

    if (resp.fairPlayBlocked) {
      showAlert('Bloqueig de Fair Play: aquesta partida sembla estar en curs. Per seguretat, només analitzem partides ja acabades.', 'warn');
      return;
    }

    // 1. Si tenim un PGN del DOM, comprovem que sigui realment vàlid abans d'analitzar-lo
    if (resp.pgn) {
      try {
        parsePgnToPositions(resp.pgn);
        $('pgnInput').value = resp.pgn;
        await runAnalysis(resp.pgn);
        return;
      } catch {
        // Si falla el PGN reconstruït del DOM (p. ex. icones de peça), provem l'API oficial per gameId
      }
    }

    // 2. Fallback automàtic: buscar la partida exacta a l'API pública oficial de Chess.com
    if (resp.gameId && resp.usernames?.length) {
      showAlert('Cercant el PGN oficial de la partida a l\'API pública de Chess.com...', 'info');
      const apiPgn = await fetchGameByIdFromApi(resp.usernames, resp.gameId);
      if (apiPgn) {
        $('pgnInput').value = apiPgn;
        await runAnalysis(apiPgn);
        return;
      }
    }

    // 3. Fallback manual: si tenim usernames, oferim carregar via API pública
    if (resp.usernames?.length) {
      $('usernameInput').value = resp.usernames[0];
      showAlert('No s\'ha pogut llegir el PGN directe de la pàgina. Clica "Carregar" a "Les meves partides" per agafar-lo via l\'API oficial.', 'info');
      switchTab('tab-api');
      return;
    }

    showAlert('No s\'ha trobat cap PGN llegible. Obre el botó de compartir PGN a Chess.com o usa "Les meves partides".', 'warn');
  } catch (err) {
    showAlert(`Error llegint la pestanya: ${err.message || err}`);
  }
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
    listEl.innerHTML = games.map((g, i) => `
      <button class="game-item" data-idx="${i}">
        <div>
          <strong>${g.white}</strong> (${g.whiteRating || '?'}) vs <strong>${g.black}</strong> (${g.blackRating || '?'})
        </div>
        <span class="game-item-meta">${g.timeClass}</span>
      </button>
    `).join('');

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
}

async function init() {
  const stored = await chrome.storage.local.get(['depth', 'chessUsername']);
  if (stored.depth) $('depthSelect').value = String(stored.depth);
  if (stored.chessUsername) $('usernameInput').value = stored.chessUsername;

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

  $('btnStop').addEventListener('click', () => state.engine.stop());
  $('btnFirst').addEventListener('click', () => goToPly(0));
  $('btnPrev').addEventListener('click', () => goToPly(state.currentPly - 1));
  $('btnNext').addEventListener('click', () => goToPly(state.currentPly + 1));
  $('btnLast').addEventListener('click', () => {
    if (state.review) goToPly(state.review.moves.length);
  });

  $('btnFlip').addEventListener('click', () => {
    state.flipped = !state.flipped;
    renderBoard();
  });

  $('btnLichess').addEventListener('click', async () => {
    if (!state.rawPgn) return;
    try {
      await navigator.clipboard.writeText(state.rawPgn);
      showAlert('PGN copiat! S\'obre lichess.org/paste per enganxar-lo amb Ctrl+V.', 'info');
    } catch {
      showAlert('Obre lichess.org/paste i enganxa el PGN des de la pestanya "PGN manual".', 'info');
    }
    chrome.tabs.create({ url: 'https://lichess.org/paste' });
  });

  document.addEventListener('keydown', (e) => {
    if (!state.review) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); goToPly(state.currentPly - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); goToPly(state.currentPly + 1); }
    else if (e.key === 'Home') { e.preventDefault(); goToPly(0); }
    else if (e.key === 'End') { e.preventDefault(); goToPly(state.review.moves.length); }
  });
}

init();
