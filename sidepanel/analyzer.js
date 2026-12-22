// Motor d'anàlisi local Stockfish 19 WASM + classificació de jugades (estil Game Review)
// 100% local dins del navegador, sense servidors externs.

import { Chess } from '../vendor/chess.js';

// Taula local compacta d'obertures habituals (clau = seqüència SAN separada per espais)
const OPENINGS_DB = [
  ['e4 e5 Nf3 Nc6 Bc4', 'C50 · Obertura Italiana'],
  ['e4 e5 Nf3 Nc6 Bc4 Bc5', 'C53 · Giuoco Piano'],
  ['e4 e5 Nf3 Nc6 Bc4 Nf6', 'C55 · Defensa dels Dos Cavalls'],
  ['e4 e5 Nf3 Nc6 Bb5', 'C60 · Obertura Espanyola (Ruy López)'],
  ['e4 e5 Nf3 Nc6 Bb5 a6', 'C65 · Ruy López (Defensa Morphy)'],
  ['e4 e5 Nf3 Nc6 d4', 'C44 · Obertura Escocesa'],
  ['e4 e5 Nf3 Nc6 Nc3', 'C46 · Obertura dels Quatre Cavalls'],
  ['e4 e5 Nf3 Nf6', 'C42 · Defensa Petrov'],
  ['e4 e5 Nf3 d6', 'C41 · Defensa Philidor'],
  ['e4 e5 f4', 'C30 · Gambit de Rei'],
  ['e4 c5', 'B20 · Defensa Siciliana'],
  ['e4 c5 Nf3 d6', 'B50 · Siciliana (variant d6)'],
  ['e4 c5 Nf3 Nc6', 'B30 · Siciliana (variant Nc6)'],
  ['e4 c5 Nf3 e6', 'B40 · Siciliana (variant e6)'],
  ['e4 c5 c3', 'B22 · Siciliana Alapin'],
  ['e4 e6', 'C00 · Defensa Francesa'],
  ['e4 e6 d4 d5', 'C00 · Defensa Francesa'],
  ['e4 c6', 'B10 · Defensa Caro-Kann'],
  ['e4 c6 d4 d5', 'B12 · Defensa Caro-Kann'],
  ['e4 d5', 'B01 · Defensa Escandinava'],
  ['e4 d5 exd5 Qxd5', 'B01 · Escandinava'],
  ['e4 d6', 'B07 · Defensa Pirc'],
  ['e4 g6', 'B06 · Defensa Moderna'],
  ['e4 Nf6', 'B02 · Defensa Alekhine'],
  ['d4 d5', 'D00 · Obertura de Peó de Dama'],
  ['d4 d5 c4', 'D06 · Gambit de Dama'],
  ['d4 d5 c4 e6', 'D30 · Gambit de Dama Rebutjat'],
  ['d4 d5 c4 c6', 'D10 · Defensa Eslava'],
  ['d4 d5 c4 dxc4', 'D20 · Gambit de Dama Acceptat'],
  ['d4 d5 Bf4', 'D02 · Sistema Londres'],
  ['d4 d5 Nf3 Nf6 Bf4', 'D02 · Sistema Londres'],
  ['d4 Nf6 c4 g6', 'E60 · Defensa Índia de Rei'],
  ['d4 Nf6 c4 e6', 'E00 · Índia de Dama / Nimzo'],
  ['d4 Nf6 c4 e6 Nc3 Bb4', 'E20 · Defensa Nimzo-Índia'],
  ['d4 Nf6 Bf4', 'A45 · Sistema Londres'],
  ['c4', 'A10 · Obertura Anglesa'],
  ['c4 e5', 'A20 · Obertura Anglesa'],
  ['Nf3 d5', 'A06 · Obertura Réti'],
  ['Nf3 Nf6 c4', 'A15 · Obertura Anglesa / Réti'],
  ['e4 e5 Qh5', 'C20 · Atac Wayward Queen'],
  ['e4 e5 Bc4', 'C23 · Obertura d\'Alfil'],
  ['e4 e5 Nc3', 'C25 · Obertura Vienesa']
];

export const CLASSIFICATION_META = {
  brilliant: { label: 'Brillant', short: '!!', color: '#1baca6', bg: 'rgba(27, 172, 166, 0.20)', symbol: '!!' },
  great: { label: 'Gran jugada', short: '!', color: '#5c8bb0', bg: 'rgba(92, 139, 176, 0.20)', symbol: '!' },
  best: { label: 'Millor', short: '★', color: '#96bc4b', bg: 'rgba(150, 188, 75, 0.18)', symbol: '★' },
  excellent: { label: 'Excel·lent', short: '✓', color: '#96bc4b', bg: 'rgba(150, 188, 75, 0.14)', symbol: '✓' },
  good: { label: 'Bona', short: '·', color: '#95af8a', bg: 'rgba(149, 175, 138, 0.14)', symbol: '•' },
  book: { label: 'Llibre', short: 'L', color: '#a88865', bg: 'rgba(168, 136, 101, 0.18)', symbol: 'L' },
  inaccuracy: { label: 'Imprecisió', short: '?!', color: '#f7c631', bg: 'rgba(247, 198, 49, 0.18)', symbol: '?!' },
  mistake: { label: 'Error', short: '?', color: '#ffa459', bg: 'rgba(255, 164, 89, 0.18)', symbol: '?' },
  miss: { label: 'Oportunitat', short: '×', color: '#ff7769', bg: 'rgba(255, 119, 105, 0.20)', symbol: '×' },
  blunder: { label: 'Pifiada', short: '??', color: '#fa412d', bg: 'rgba(250, 65, 45, 0.20)', symbol: '??' }
};

const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function computeMaterial(chess, color) {
  let total = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq && sq.color === color) {
        total += PIECE_VALUE[sq.type] || 0;
      }
    }
  }
  return total;
}

/**
 * Heurística realista de sacrifici per detectar jugades "Brillants":
 * - No és jugada de llibre ni de les primeres 4 mig-jugades
 * - És una jugada de qualitat (winLoss <= 1.8% o és la millor)
 * - Deixa una peça valuosa (cavall, alfil, torre o dama) atacada per una peça menor o sense defensa suficient,
 *   o entrega material respecte a la jugada immediata del rival sense perdre l'avantatge.
 */
function isSacrificeMove(prevFen, currFen, moveObj, nextMovesSample) {
  if (!moveObj || !['n', 'b', 'r', 'q'].includes(moveObj.piece)) return false;
  try {
    const after = new Chess(currFen);
    const mover = moveObj.color;
    const opp = mover === 'w' ? 'b' : 'w';
    const dest = moveObj.to;

    // 1. Si una peça de valor es mou a una casella atacada per un peó rival (o atacada i no només capturant una peça més cara)
    const oppAttacksDest = after.isAttacked ? after.isAttacked(dest, opp) : false;
    const movedVal = PIECE_VALUE[moveObj.piece] || 0;
    const capturedVal = moveObj.captured ? (PIECE_VALUE[moveObj.captured] || 0) : 0;

    if (oppAttacksDest && movedVal > capturedVal) {
      return true;
    }

    // 2. Comprovació addicional amb el material previst a la línia principal (PV):
    // si després de la jugada el rival pot capturar i el nostre material baixa respecte abans
    if (nextMovesSample?.length >= 1) {
      const before = new Chess(prevFen);
      const beforeDiff = computeMaterial(before, mover) - computeMaterial(before, opp);
      const sim = new Chess(currFen);
      const uci = nextMovesSample[0];
      if (uci && uci.length >= 4) {
        const reply = sim.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        if (reply && reply.captured) {
          const afterDiff = computeMaterial(sim, mover) - computeMaterial(sim, opp);
          if (beforeDiff - afterDiff >= 2) return true;
        }
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Converteix una avaluació en centipeons (des de la perspectiva de Blanques)
 * a probabilitat esperada de victòria (0..100).
 * Fórmula pública estàndard (sigmoide de Lichess).
 */
export function cpToWinPct(cp) {
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Converteix un objecte eval { type: 'cp'|'mate', value: number } (sempre perspectiva Blanques)
 * a centipeons equivalents per a càlculs de gràfic i win%.
 */
export function evalToCpWhite(ev) {
  if (!ev) return 0;
  if (ev.type === 'mate') {
    if (ev.value > 0) return 1000 - Math.min(ev.value, 20) * 10;
    if (ev.value < 0) return -1000 + Math.min(Math.abs(ev.value), 20) * 10;
    return 0;
  }
  return ev.value;
}

/**
 * Format llegible d'una avaluació (perspectiva Blanques): "+1.4", "-0.3", "#3", "-#2"
 */
export function formatEval(ev) {
  if (!ev) return '0.0';
  if (ev.type === 'mate') {
    return ev.value > 0 ? `#${ev.value}` : `-#${Math.abs(ev.value)}`;
  }
  const pawns = ev.value / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return (pawns > 0 ? '+' : '') + pawns.toFixed(1);
}

/**
 * Calcula la precisió d'una sola jugada a partir de la pèrdua de win% (0..100).
 */
export function moveAccuracyFromLoss(winLoss) {
  const loss = Math.max(0, winLoss);
  const acc = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

export function classifyMove({
  winLoss,
  isBestUciMatch,
  isBook,
  ply,
  isSacrifice = false,
  currWinMover = 50,
  prevWinMover = 50,
  secondBestGapWin = 0,
  prevMoveWasMistakeOrBlunder = false
}) {
  if (isBook) return 'book';

  // Oportunitat perduda (Miss): el rival havia errat i no hem aprofitat un avantatge clar
  if (
    prevMoveWasMistakeOrBlunder &&
    prevWinMover >= 68 &&
    winLoss >= 12.0 &&
    currWinMover >= 38
  ) {
    return 'miss';
  }

  // Brillant (!!): sacrifici tàctic real que manté o guanya la posició
  if (
    ply > 4 &&
    isSacrifice &&
    (isBestUciMatch || winLoss <= 1.8) &&
    currWinMover >= 45
  ) {
    return 'brilliant';
  }

  // Gran jugada (!): única jugada bona (molta diferència respecte la 2a millor opció de Stockfish)
  if (
    ply > 4 &&
    isBestUciMatch &&
    secondBestGapWin >= 16.0 &&
    currWinMover >= 42
  ) {
    return 'great';
  }

  if (isBestUciMatch || winLoss <= 1.2) return 'best';
  if (winLoss <= 3.2) return 'excellent';
  if (winLoss <= 6.8) return 'good';
  if (winLoss <= 12.0) return 'inaccuracy';
  if (winLoss <= 20.0) return 'mistake';
  return 'blunder';
}

export function findOpeningName(sanHistoryUpTo) {
  const key = sanHistoryUpTo.join(' ');
  let bestMatch = null;
  for (const [prefix, name] of OPENINGS_DB) {
    if (key === prefix || key.startsWith(prefix + ' ')) {
      if (!bestMatch || prefix.length > bestMatch.prefixLen) {
        bestMatch = { prefixLen: prefix.length, name };
      }
    }
  }
  return bestMatch ? bestMatch.name : null;
}

/**
 * Converteix una línia UCI a SAN partint d'un FEN concret.
 */
export function uciLineToSan(fen, uciMoves, maxMoves = 5) {
  try {
    const chess = new Chess(fen);
    const sanList = [];
    for (let i = 0; i < Math.min(uciMoves.length, maxMoves); i++) {
      const uci = uciMoves[i];
      if (!uci || uci.length < 4) break;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length >= 5 ? uci[4] : undefined;
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      sanList.push(move.san);
    }
    return sanList;
  } catch {
    return [];
  }
}

export function parsePgnToPositions(pgnText) {
  const chess = new Chess();
  const clean = (pgnText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\u00a0/g, ' ')
    .trim();
  if (!clean) {
    throw new Error('El PGN està buit.');
  }

  try {
    chess.loadPgn(clean);
  } catch (firstErr) {
    // Segon intent: netejar anotacions/comentaris rars i provar només el text de jugades
    try {
      const stripped = clean
        .replace(/\{[^}]*\}/g, ' ')
        .replace(/\$[0-9]+/g, ' ')
        .replace(/[!?]+/g, '')
        .replace(/0-0-0/g, 'O-O-O')
        .replace(/0-0/g, 'O-O')
        .replace(/\s+/g, ' ')
        .trim();
      chess.loadPgn(stripped);
    } catch {
      throw new Error(`No s'ha pogut llegir el PGN (${firstErr.message}). Si véns de Chess.com, prova la pestanya "Les meves partides" per baixar el PGN oficial.`);
    }
  }

  const headers = chess.getHeaders ? chess.getHeaders() : (chess.header ? chess.header() : {});
  const history = chess.history({ verbose: true });
  if (!history.length) {
    throw new Error('No s\'ha trobat cap jugada vàlida al PGN.');
  }

  const replay = new Chess();
  const positions = [{
    ply: 0,
    fen: replay.fen(),
    san: null,
    uci: null,
    from: null,
    to: null,
    color: null,
    moveNumber: 0
  }];

  for (let i = 0; i < history.length; i++) {
    const m = history[i];
    replay.move(m);
      positions.push({
        ply: i + 1,
        fen: replay.fen(),
        san: m.san,
        uci: `${m.from}${m.to}${m.promotion || ''}`,
        from: m.from,
        to: m.to,
        piece: m.piece,
        captured: m.captured || null,
        color: m.color, // 'w' | 'b'
        moveNumber: Math.floor(i / 2) + 1
      });
  }

  return {
    headers: headers || {},
    positions
  };
}

/**
 * Wrapper del Web Worker local Stockfish 19 WASM.
 */
export class StockfishEngine {
  constructor() {
    this.worker = null;
    this.ready = false;
    this.aborted = false;
  }

  async init() {
    if (this.worker && this.ready) return;
    const jsUrl = chrome.runtime.getURL('vendor/stockfish.js');
    const wasmUrl = chrome.runtime.getURL('vendor/stockfish.wasm');
    this.worker = new Worker(`${jsUrl}#${encodeURIComponent(wasmUrl)}`);

    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Temps d\'espera iniciant Stockfish WASM.')), 15000);
      const onMsg = (e) => {
        const line = String(e.data || '');
        if (line === 'readyok') {
          clearTimeout(timeout);
          this.worker.removeEventListener('message', onMsg);
          this.ready = true;
          resolve();
        }
      };
      this.worker.addEventListener('message', onMsg);
      this.worker.addEventListener('error', (err) => {
        clearTimeout(timeout);
        reject(new Error(`Error al Web Worker de Stockfish: ${err.message || err}`));
      });
      this.worker.postMessage('uci');
      this.worker.postMessage('setoption name Threads value 1');
      this.worker.postMessage('setoption name Hash value 32');
      this.worker.postMessage('setoption name MultiPV value 2');
      this.worker.postMessage('isready');
    });
  }

  /**
   * Analitza una posició FEN fins a `depth` amb MultiPV=2.
   * Retorna l'avaluació principal i la 2a millor opció sempre des de la perspectiva de Blanques!
   */
  async analyzeFen(fen, depth = 12) {
    if (!this.worker || !this.ready) await this.init();
    const isBlackToMove = fen.split(' ')[1] === 'b';

    return new Promise((resolve) => {
      let bestEval = { type: 'cp', value: 0 };
      let secondEval = null;
      let bestPv = [];
      let bestMove = null;
      let finished = false;

      const onMsg = (e) => {
        const line = String(e.data || '').trim();
        if (!line) return;

        if (line.startsWith('info ') && line.includes(' score ')) {
          const mpvMatch = line.match(/\bmultipv (\d+)/);
          const mpv = mpvMatch ? parseInt(mpvMatch[1], 10) : 1;
          const cpMatch = line.match(/\bscore cp (-?\d+)/);
          const mateMatch = line.match(/\bscore mate (-?\d+)/);
          let parsedEval = null;
          if (mateMatch) {
            const raw = parseInt(mateMatch[1], 10);
            parsedEval = { type: 'mate', value: isBlackToMove ? -raw : raw };
          } else if (cpMatch) {
            const raw = parseInt(cpMatch[1], 10);
            parsedEval = { type: 'cp', value: isBlackToMove ? -raw : raw };
          }
          if (parsedEval) {
            if (mpv === 1) {
              bestEval = parsedEval;
              const pvMatch = line.match(/\bpv\s+(.+)$/);
              if (pvMatch) bestPv = pvMatch[1].trim().split(/\s+/);
            } else if (mpv === 2) {
              secondEval = parsedEval;
            }
          }
        } else if (line.startsWith('bestmove ')) {
          if (finished) return;
          finished = true;
          this.worker.removeEventListener('message', onMsg);
          const parts = line.split(/\s+/);
          bestMove = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
          resolve({
            eval: bestEval,
            secondEval,
            bestMove,
            pv: bestPv
          });
        }
      };

      this.worker.addEventListener('message', onMsg);
      this.worker.postMessage('stop');
      this.worker.postMessage(`position fen ${fen}`);
      this.worker.postMessage(`go depth ${depth}`);
    });
  }

  stop() {
    this.aborted = true;
    try {
      this.worker?.postMessage('stop');
    } catch {}
  }

  terminate() {
    this.aborted = true;
    try {
      this.worker?.postMessage('quit');
      this.worker?.terminate();
    } catch {}
    this.worker = null;
    this.ready = false;
  }
}

function buildMoveComment(item, classification, bestSan, prevEval, currEval) {
  if (classification === 'book') {
    return item.openingName
      ? `Jugada teòrica (${item.openingName}).`
      : 'Jugada de llibre d\'obertures.';
  }
  if (classification === 'brilliant') {
    return 'Sacrifici brillant! Deixes material en risc però la posició surt reforçada.';
  }
  if (classification === 'great') {
    return 'Gran jugada! Era l\'única continuació bona en una posició crítica.';
  }
  if (classification === 'miss') {
    return bestSan
      ? `Oportunitat perduda després de l'error rival. Podia aprofitar-se amb ${bestSan}.`
      : 'Oportunitat perduda després de l\'error del rival.';
  }
  if (currEval.type === 'mate') {
    const winningColor = currEval.value > 0 ? 'w' : 'b';
    const mateIn = Math.abs(currEval.value);
    if (winningColor === item.color) {
      return `Força escac i mat en ${mateIn}.`;
    }
    return `Permet escac i mat en ${mateIn}.`;
  }
  if (classification === 'best') {
    return 'Exactament la millor jugada de Stockfish.';
  }
  if (classification === 'excellent') {
    return 'Una alternativa molt precisa, pràcticament igual a la millor.';
  }
  if (classification === 'good') {
    return bestSan
      ? `Jugada sòlida; Stockfish preferia lleugerament ${bestSan}.`
      : 'Jugada sòlida que manté la posició.';
  }
  const prevStr = formatEval(prevEval);
  const currStr = formatEval(currEval);
  if (classification === 'inaccuracy') {
    return bestSan
      ? `Petita imprecisió (${prevStr} → ${currStr}). Era millor ${bestSan}.`
      : `Petita imprecisió (${prevStr} → ${currStr}).`;
  }
  if (classification === 'mistake') {
    return bestSan
      ? `Error important (${prevStr} → ${currStr}). La millor jugada era ${bestSan}.`
      : `Error important (${prevStr} → ${currStr}).`;
  }
  return bestSan
    ? `Pifiada decisiva (${prevStr} → ${currStr}). Calia jugar ${bestSan}.`
    : `Pifiada decisiva (${prevStr} → ${currStr}).`;
}

/**
 * Executa l'anàlisi completa d'una partida.
 * Analitza totes les N+1 posicions una sola vegada (molt eficient!).
 */
export async function analyzeGame(engine, pgnText, depth = 12, onProgress = null) {
  engine.aborted = false;
  const { headers, positions } = parsePgnToPositions(pgnText);
  const totalPos = positions.length;

  const evals = [];
  for (let i = 0; i < totalPos; i++) {
    if (engine.aborted) {
      throw new Error('ANALYZE_ABORTED');
    }
    const pos = positions[i];
    // Si la posició final és escac i mat o taules per ofegament, ho calculem sense cridar Stockfish
    const chess = new Chess(pos.fen);
    if (chess.isCheckmate()) {
      const winnerIsWhite = chess.turn() === 'b';
      evals.push({ eval: { type: 'mate', value: winnerIsWhite ? 0 : 0 }, isMateTerminal: true, winner: winnerIsWhite ? 'w' : 'b', bestMove: null, pv: [] });
    } else if (chess.isDraw()) {
      evals.push({ eval: { type: 'cp', value: 0 }, isDrawTerminal: true, bestMove: null, pv: [] });
    } else {
      const res = await engine.analyzeFen(pos.fen, depth);
      evals.push(res);
    }

    if (onProgress) {
      onProgress({ done: i + 1, total: totalPos, ply: i });
    }
  }

  // Normalitzar avaluació de mat terminal per al càlcul de win%
  const toEffectiveCpWhite = (entry) => {
    if (entry.isMateTerminal) {
      return entry.winner === 'w' ? 1000 : -1000;
    }
    if (entry.isDrawTerminal) return 0;
    return evalToCpWhite(entry.eval);
  };

  const sanSoFar = [];
  let lastOpeningName = null;
  let inBook = true;

  const moves = [];
  const counts = {
    w: { brilliant: 0, great: 0, book: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 },
    b: { brilliant: 0, great: 0, book: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 }
  };
  const accuracies = { w: [], b: [] };
  let prevClassification = null;

  for (let i = 1; i < totalPos; i++) {
    const prevPos = positions[i - 1];
    const currPos = positions[i];
    const prevEvalEntry = evals[i - 1];
    const currEvalEntry = evals[i];

    sanSoFar.push(currPos.san);
    let openingName = null;
    if (inBook && i <= 14) {
      openingName = findOpeningName(sanSoFar);
      if (openingName) {
        lastOpeningName = openingName;
      } else if (i > 4) {
        inBook = false;
      }
    } else {
      inBook = false;
    }

    const prevWinWhite = cpToWinPct(toEffectiveCpWhite(prevEvalEntry));
    const currWinWhite = cpToWinPct(toEffectiveCpWhite(currEvalEntry));

    const prevWinMover = currPos.color === 'w' ? prevWinWhite : 100 - prevWinWhite;
    const currWinMover = currPos.color === 'w' ? currWinWhite : 100 - currWinWhite;
    const winLoss = Math.max(0, prevWinMover - currWinMover);

    // Diferència respecte a la 2a millor opció de Stockfish (per detectar "Gran jugada / !")
    let secondBestGapWin = 0;
    if (prevEvalEntry.secondEval) {
      const secondCpWhite = evalToCpWhite(prevEvalEntry.secondEval);
      const secondWinWhite = cpToWinPct(secondCpWhite);
      const secondWinMover = currPos.color === 'w' ? secondWinWhite : 100 - secondWinWhite;
      secondBestGapWin = Math.max(0, prevWinMover - secondWinMover);
    }

    const isBestUciMatch = Boolean(prevEvalEntry.bestMove && currPos.uci === prevEvalEntry.bestMove);
    const isBookMove = Boolean(openingName && i <= 12);
    const sacrifice = !isBookMove && isSacrificeMove(prevPos.fen, currPos.fen, currPos, currEvalEntry.pv);
    const prevWasError = prevClassification === 'mistake' || prevClassification === 'blunder';

    const classification = classifyMove({
      winLoss,
      isBestUciMatch,
      isBook: isBookMove,
      ply: i,
      isSacrifice: sacrifice,
      currWinMover,
      prevWinMover,
      secondBestGapWin,
      prevMoveWasMistakeOrBlunder: prevWasError
    });
    prevClassification = classification;

    const bestSanList = prevEvalEntry.pv?.length
      ? uciLineToSan(prevPos.fen, prevEvalEntry.pv, 5)
      : (prevEvalEntry.bestMove ? uciLineToSan(prevPos.fen, [prevEvalEntry.bestMove], 1) : []);
    const bestSan = bestSanList[0] || null;

    const acc = isBookMove ? 100 : moveAccuracyFromLoss(winLoss);
    accuracies[currPos.color].push(acc);
    counts[currPos.color][classification] += 1;

    const displayEval = currEvalEntry.isMateTerminal
      ? { type: 'mate', value: currEvalEntry.winner === 'w' ? 0 : -0, winner: currEvalEntry.winner, label: 'MAT' }
      : currEvalEntry.eval;

    const item = {
      ply: i,
      moveNumber: currPos.moveNumber,
      color: currPos.color,
      san: currPos.san,
      uci: currPos.uci,
      from: currPos.from,
      to: currPos.to,
      fen: currPos.fen,
      prevFen: prevPos.fen,
      eval: displayEval,
      cpWhite: toEffectiveCpWhite(currEvalEntry),
      winLoss: Number(winLoss.toFixed(1)),
      accuracy: Number(acc.toFixed(1)),
      classification,
      bestMoveUci: prevEvalEntry.bestMove,
      bestMoveFrom: prevEvalEntry.bestMove?.slice(0, 2) || null,
      bestMoveTo: prevEvalEntry.bestMove?.slice(2, 4) || null,
      bestSan,
      bestLineSan: bestSanList,
      openingName: openingName || lastOpeningName
    };
    item.comment = buildMoveComment(item, classification, bestSan, prevEvalEntry.eval, currEvalEntry.eval);
    moves.push(item);
  }

  const avg = (arr) => arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : 0;

  return {
    headers,
    openingName: lastOpeningName || headers.Opening || null,
    initialFen: positions[0].fen,
    initialEval: evals[0].eval,
    initialCpWhite: toEffectiveCpWhite(evals[0]),
    moves,
    summary: {
      white: {
        name: headers.White || 'Blanques',
        elo: headers.WhiteElo || '',
        accuracy: avg(accuracies.w),
        counts: counts.w
      },
      black: {
        name: headers.Black || 'Negres',
        elo: headers.BlackElo || '',
        accuracy: avg(accuracies.b),
        counts: counts.b
      },
      result: headers.Result || '*'
    },
    depth
  };
}

/**
 * Busca una partida concreta (per gameId o URL) dins dels arxius recents d'un o més usuaris
 * via l'API pública oficial de Chess.com.
 */
export async function fetchGameByIdFromApi(usernames, gameId) {
  if (!gameId || !Array.isArray(usernames) || !usernames.length) return null;
  const targetId = String(gameId);

  for (const rawUser of usernames) {
    const cleanUser = (rawUser || '').trim().toLowerCase();
    if (!cleanUser) continue;
    try {
      const archRes = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}/games/archives`);
      if (!archRes.ok) continue;
      const archData = await archRes.json();
      const archives = archData?.archives || [];
      // Mirem només els 3 últims mesos per ser ràpids
      for (let i = archives.length - 1; i >= Math.max(0, archives.length - 3); i--) {
        const gRes = await fetch(archives[i]);
        if (!gRes.ok) continue;
        const gData = await gRes.json();
        const found = (gData?.games || []).find((g) => g.url && g.url.endsWith(`/${targetId}`) && g.pgn);
        if (found) return found.pgn;
      }
    } catch {
      // Ignorem errors individuals d'un usuari i provem el següent
    }
  }
  return null;
}

/**
 * Carrega les últimes partides acabades d'un usuari via l'API pública oficial de Chess.com.
 */
export async function fetchRecentChessComGames(username, limit = 12) {
  const cleanUser = (username || '').trim().toLowerCase();
  if (!cleanUser) throw new Error('Introdueix un nom d\'usuari de Chess.com.');

  const archRes = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}/games/archives`);
  if (!archRes.ok) {
    throw new Error(archRes.status === 404
      ? `No s'ha trobat l'usuari "${cleanUser}" a Chess.com.`
      : `Error de l'API de Chess.com (${archRes.status}).`);
  }
  const archData = await archRes.json();
  const archives = archData?.archives || [];
  if (!archives.length) throw new Error('Aquest usuari encara no té partides arxivades.');

  const collected = [];
  for (let i = archives.length - 1; i >= 0 && collected.length < limit; i--) {
    const gRes = await fetch(archives[i]);
    if (!gRes.ok) continue;
    const gData = await gRes.json();
    const games = (gData?.games || []).slice().reverse();
    for (const g of games) {
      if (!g.pgn) continue;
      collected.push({
        url: g.url,
        endTime: g.end_time,
        timeClass: g.time_class || 'game',
        white: g.white?.username || 'Blanques',
        whiteRating: g.white?.rating || '',
        whiteResult: g.white?.result || '',
        black: g.black?.username || 'Negres',
        blackRating: g.black?.rating || '',
        blackResult: g.black?.result || '',
        pgn: g.pgn
      });
      if (collected.length >= limit) break;
    }
  }
  return collected;
}
