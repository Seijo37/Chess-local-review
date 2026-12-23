// Motor d'anàlisi local Stockfish 19 WASM + classificació calibrada estil Game Review
// 100% local dins del navegador, sense servidors externs.

import { Chess } from '../vendor/chess.js';

// Taula local d'obertures ECO (seqüències exactes de llibre)
const OPENINGS_DB = [
  // Obertures de peó de rei (1. e4 e5)
  ['e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4', 'C54 · Giuoco Piano'],
  ['e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6 O-O', 'C50 · Giuoco Pianissimo'],
  ['e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6', 'C50 · Obertura Italiana'],
  ['e4 e5 Nf3 Nc6 Bc4 Bc5 b4', 'C51 · Gambit Evans'],
  ['e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5', 'C57 · Atac Fried Liver / Dos Cavalls'],
  ['e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5', 'C55 · Defensa dels Dos Cavalls'],
  ['e4 e5 Nf3 Nc6 Bc4 Be7', 'C50 · Defensa Hongaresa'],
  ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7', 'C84 · Ruy López (Tancada)'],
  ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4', 'C80 · Ruy López (Oberta)'],
  ['e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6', 'C68 · Ruy López (Variant del Canvi)'],
  ['e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4', 'C67 · Defensa Berlín'],
  ['e4 e5 Nf3 Nc6 Bb5 f5', 'C63 · Gambit Schliemann'],
  ['e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6', 'C45 · Obertura Escocesa'],
  ['e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5', 'C45 · Obertura Escocesa'],
  ['e4 e5 Nf3 Nc6 d4 exd4 Bc4', 'C44 · Gambit Escocès'],
  ['e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5', 'C48 · Quatre Cavalls (Espanyola)'],
  ['e4 e5 Nf3 Nc6 Nc3 Nf6 d4', 'C47 · Quatre Cavalls (Escocesa)'],
  ['e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4', 'C42 · Defensa Petrov'],
  ['e4 e5 Nf3 d6 d4 exd4 Nxd4', 'C41 · Defensa Philidor'],
  ['e4 e5 Nf3 d6 d4 Nf6 Nc3', 'C41 · Defensa Philidor'],
  ['e4 e5 f4 exf4 Nf3', 'C33 · Gambit de Rei Acceptat'],
  ['e4 e5 f4 Bc5 Nf3 d6', 'C30 · Gambit de Rei Rebutjat'],
  ['e4 e5 Nc3 Nf6 f4 d5', 'C29 · Gambit Vienès'],
  ['e4 e5 Nc3 Nf6 Bc4 Nxe4', 'C27 · Obertura Vienesa'],
  ['e4 e5 Bc4 Nf6 d3 Bc5', 'C24 · Obertura d\'Alfil'],
  ['e4 e5 d4 exd4 Qxd4 Nc6', 'C22 · Obertura del Centre'],

  // Defensa Siciliana (1. e4 c5)
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'B90 · Siciliana Najdorf'],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', 'B70 · Siciliana Drac'],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6', 'B56 · Siciliana Clàssica'],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6', 'B80 · Siciliana Scheveningen'],
  ['e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5', 'B33 · Siciliana Sveshnikov'],
  ['e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6', 'B35 · Siciliana Drac Accelerat'],
  ['e4 c5 Nf3 Nc6 Bb5 g6', 'B31 · Siciliana Rossolimo'],
  ['e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6', 'B45 · Siciliana Taimanov'],
  ['e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6', 'B41 · Siciliana Kan'],
  ['e4 c5 c3 d5 exd5 Qxd5 d4', 'B22 · Siciliana Alapin'],
  ['e4 c5 c3 Nf6 e5 Nd5', 'B22 · Siciliana Alapin'],
  ['e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7', 'B23 · Siciliana Tancada'],
  ['e4 c5 d4 cxd4 c3 dxc3 Nxc3', 'B21 · Gambit Smith-Morra'],

  // Francesa, Caro-Kann, Escandinava, Pirc, Alekhine
  ['e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7', 'C11 · Defensa Francesa (Clàssica)'],
  ['e4 e6 d4 d5 Nc3 Bb4 e5 c5', 'C15 · Defensa Francesa (Winawer)'],
  ['e4 e6 d4 d5 Nd2 c5', 'C07 · Defensa Francesa (Tarrasch)'],
  ['e4 e6 d4 d5 e5 c5 c3 Nc6', 'C02 · Defensa Francesa (Avanç)'],
  ['e4 e6 d4 d5 exd5 exd5', 'C01 · Defensa Francesa (Canvi)'],
  ['e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5', 'B18 · Caro-Kann (Clàssica)'],
  ['e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7', 'B17 · Caro-Kann (Karpov)'],
  ['e4 c6 d4 d5 e5 Bf5 Nf3 e6', 'B12 · Caro-Kann (Avanç)'],
  ['e4 c6 d4 d5 exd5 cxd5 Bd3', 'B13 · Caro-Kann (Canvi)'],
  ['e4 d5 exd5 Qxd5 Nc3 Qa5 d4', 'B01 · Defensa Escandinava'],
  ['e4 d5 exd5 Nf6 d4 Nxd5', 'B01 · Escandinava (Moderna)'],
  ['e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7', 'B07 · Defensa Pirc'],
  ['e4 g6 d4 Bg7 Nc3 d6', 'B06 · Defensa Moderna'],
  ['e4 Nf6 e5 Nd5 d4 d6 Nf3', 'B03 · Defensa Alekhine'],

  // Obertures de peó de dama (1. d4)
  ['d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7', 'D37 · Gambit de Dama Rebutjat'],
  ['d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5', 'D35 · Gambit de Dama (Canvi)'],
  ['d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4', 'D15 · Defensa Eslava'],
  ['d4 d5 c4 c6 Nc3 Nf6 e3 e6', 'D45 · Defensa Semi-Eslava'],
  ['d4 d5 c4 dxc4 Nf3 Nf6 e3', 'D26 · Gambit de Dama Acceptat'],
  ['d4 d5 Bf4 Nf6 e3 c5 c3 Nc6', 'D02 · Sistema Londres'],
  ['d4 d5 Nf3 Nf6 Bf4 e6 e3 c5', 'D02 · Sistema Londres'],
  ['d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O', 'E90 · Defensa Índia de Rei'],
  ['d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5', 'D85 · Defensa Grünfeld'],
  ['d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O', 'E46 · Defensa Nimzo-Índia'],
  ['d4 Nf6 c4 e6 Nf3 b6 g3 Bb7', 'E15 · Defensa Índia de Dama'],
  ['d4 Nf6 c4 e6 g3 d5 Bg2 Be7', 'E06 · Obertura Catalana'],
  ['d4 Nf6 c4 c5 d5 e6 Nc3 exd5', 'A60 · Defensa Benoni'],
  ['d4 Nf6 Bf4 d5 e3 e6 Nf3 c5', 'D02 · Sistema Londres'],
  ['d4 f5 c4 Nf6 g3 e6 Bg2', 'A80 · Defensa Holandesa'],

  // Obertures de flanc
  ['c4 e5 Nc3 Nf6 Nf3 Nc6', 'A28 · Obertura Anglesa (Quatre Cavalls)'],
  ['c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7', 'A34 · Anglesa Simètrica'],
  ['c4 Nf6 Nc3 e6 Nf3 d5', 'A13 · Obertura Anglesa'],
  ['Nf3 d5 g3 Nf6 Bg2 e6 O-O', 'A07 · Atac Indi de Rei / Réti'],
  ['Nf3 d5 c4 d4', 'A09 · Obertura Réti'],
  ['Nf3 Nf6 c4 g6 Nc3 Bg7', 'A15 · Anglesa / Réti'],
  ['b3 e5 Bb2 Nc6 e3 Nf6', 'A01 · Atac Nimzo-Larsen'],
  ['f4 d5 Nf3 Nf6 e3 g6', 'A03 · Obertura Bird']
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

const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const PIECE_ARTICLE_CA = { p: 'el Peó', n: 'el Cavall', b: "l'Alfil", r: 'la Torre', q: 'la Dama', k: 'el Rei' };
const PIECE_OF_CA = { p: 'del Peó', n: 'del Cavall', b: "de l'Alfil", r: 'de la Torre', q: 'de la Dama', k: 'del Rei' };
const FILES_LIST = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const NAG_BY_CLASS = {
  brilliant: '$3',
  great: '$1',
  inaccuracy: '$6',
  mistake: '$2',
  blunder: '$4'
};

/**
 * Static Exchange Evaluation (SEE) legal sobre una casella `targetSq` des del punt de vista
 * del propietari de la peça situada a `targetSq` (valor negatiu = perd material si el rival hi captura).
 *
 * Exemple:
 * - Cavall a c3 defensat per un peó a b2, atacat per alfil negre a b4:
 *   Negres capturen Bxc3 (+3), Blanques bxc3 (-3) => saldo per Blanques = 0 (NO hi ha sacrifici!).
 * - Torre a e5 atacada per un peó negre a d6 i defensada per un peó blanc a f4:
 *   Negres capturen dxe5 (+5), Blanques fxe5 (-1) => saldo per Blanques = -4 (SACRIFICI REAL!).
 * - Cavall a f7 atacat només pel rei negre a e8 i sense defensa:
 *   Negres capturen Kxf7 (+3) => saldo per Blanques = -3 (SACRIFICI REAL!).
 */
export function staticExchangeEvalOnSquare(fen, targetSq) {
  try {
    const sim = new Chess(fen);
    const victim = sim.get(targetSq);
    if (!victim) return 0;

    const ownerColor = victim.color;
    // Assegurem que el torn al simulador és del rival del propietari per avaluar si pot guanyar la peça
    if (sim.turn() === ownerColor) {
      // Construïm un FEN amb el torn girat (només si el rei propi no està en escac)
      const parts = fen.split(' ');
      parts[1] = ownerColor === 'w' ? 'b' : 'w';
      parts[3] = '-'; // en passant reset
      try {
        sim.load(parts.join(' '));
      } catch {
        return 0;
      }
    }

    const gains = [];
    let currentOccupantVal = PIECE_VALUE[victim.type] || 0;

    // Simulem fins a 12 recaptures alternades sobre `targetSq`, sempre amb l'atacant legal de menor valor
    for (let ply = 0; ply < 12; ply++) {
      const legalCaptures = sim
        .moves({ verbose: true })
        .filter((m) => m.to === targetSq && m.captured);

      if (!legalCaptures.length) break;

      // Triar l'atacant de menor valor (peó < cavall/alfil < torre < dama < rei)
      legalCaptures.sort((a, b) => (PIECE_VALUE[a.piece] || 0) - (PIECE_VALUE[b.piece] || 0));
      const bestCap = legalCaptures[0];

      gains.push(currentOccupantVal);
      currentOccupantVal = bestCap.promotion
        ? (PIECE_VALUE[bestCap.promotion] || 9)
        : (PIECE_VALUE[bestCap.piece] || 0);

      sim.move(bestCap);
    }

    if (!gains.length) return 0;

    // Algorisme negamax clàssic de SEE: cada bàndol pot triar aturar la seqüència si li surt pitjor
    for (let i = gains.length - 1; i > 0; i--) {
      gains[i - 1] = Math.max(0, gains[i - 1] - gains[i]);
    }

    // gains[0] és el guany màxim del RIVAL si inicia la captura a `targetSq`
    // Retornem el saldo per al PROPIETARI (negatiu = perd material)
    return gains[0] === 0 ? 0 : -gains[0];
  } catch {
    return 0;
  }
}

/**
 * Comprova de manera rigorosa si una jugada constitueix un sacrifici real de peça (N/B/R/Q):
 * 1) Cas A (sacrifici directe): la peça moguda (`dest`) queda amb SEE <= -2 tenint en compte el que ha capturat
 *    (és a dir, `capturedVal + see(dest) <= -2`, per ex. capturem un peó [+1] i perdem un cavall [-3] => net -2;
 *    o no capturem res [0] i entreguem un alfil/torre/dama => net <= -3).
 * 2) Cas B (sacrifici d'intermezzo/desviació): una altra peça pròpia (`N/B/R/Q`) que abans NO estava perduda
 *    (`seeBefore > -2`) ara es deixa deliberadament penjada (`seeAfter <= -2`, net <= -2).
 *
 * Exclou:
 * - Intercanvis iguals (Bxc3 bxc3 => SEE = 0)
 * - Captures d'igual/superior valor (Qxd5 cxd5 => net = +9 - 9 = 0)
 * - Peons sacrificats simples (gambits de peó no solen ser "Brilliant" llevat de peça menor/major)
 */
export function detectRealSacrifice(prevFen, currFen, moveObj) {
  if (!moveObj || !moveObj.color) return false;
  // No considerem promocions simples de peó com a sacrifici
  if (moveObj.promotion) return false;

  const mover = moveObj.color;
  const capturedVal = moveObj.captured ? (PIECE_VALUE[moveObj.captured] || 0) : 0;

  try {
    const afterChess = new Chess(currFen);
    // Si la jugada és escac i mat immediat no és un sacrifici pendent
    if (afterChess.isCheckmate()) return false;

    // Cas A: Sacrifici directe de la peça moguda (ha de ser peça menor o major: N, B, R, Q)
    if (['n', 'b', 'r', 'q'].includes(moveObj.piece)) {
      const seeAtDest = staticExchangeEvalOnSquare(currFen, moveObj.to);
      // Net material loss si el rival accepta la captura a `dest`:
      // Exemple 1: Bxh7+ (captura peó = +1), Kxh7 (perdem alfil = -3) => net = +1 + (-3) = -2 <= -2 => SACRIFICI!
      // Exemple 2: Rxd5 (captura peó = +1), exd5 (perdem torre = -5) => net = -4 <= -2 => SACRIFICI!
      // Exemple 3: Nxd5 (captura cavall = +3), cxd5 (perdem cavall = -3) => net = 0 => NO!
      // Exemple 4: Bc4 (captura 0) atacat per alfil però defensat per peó => seeAtDest = 0 => NO!
      // Exemple 5: Ne5 (captura 0) atacat per cavall i defensat per peó => seeAtDest = 0 => NO!
      if (capturedVal + seeAtDest <= -2) {
        return true;
      }
    }

    // Cas B: Sacrifici d'intermezzo/desviació deixant UNA ALTRA peça pròpia (N/B/R/Q) penjada
    // (ex: jugues Nf6+ deixant la dama/torre penjada a e1 quan abans no ho estava, o ignores l'atac sobre la teva peça!)
    const board = afterChess.board();
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sqPiece = board[r][f];
        if (!sqPiece || sqPiece.color !== mover) continue;
        if (!['n', 'b', 'r', 'q'].includes(sqPiece.type)) continue;
        const sq = `${files[f]}${8 - r}`;
        if (sq === moveObj.to) continue;

        const seeAfter = staticExchangeEvalOnSquare(currFen, sq);
        if (capturedVal + seeAfter <= -2) {
          // Comprovem que no estigués ja perdent exactament el mateix abans sense remei (o que abans no fos un simple canvi)
          const beforeChess = new Chess(prevFen);
          const hadPieceBefore = beforeChess.get(sq);
          if (hadPieceBefore && hadPieceBefore.color === mover && hadPieceBefore.type === sqPiece.type) {
            const seeBefore = staticExchangeEvalOnSquare(prevFen, sq);
            // És un sacrifici actiu si abans no perdia >=2 (hem abandonat la defensa / fet desviació)
            // O si abans estava atacada i en lloc de retirar-la fem un contraatac que la deixa sacrificada
            if (seeBefore > -2 || (seeBefore <= -2 && moveObj.from !== sq && !moveObj.captured)) {
              // Evitar marcar com a brillant un simple "no moc una peça que ja em capturaven" quan no té res d'especial:
              // exigim que o bé abans NO estava perduda (`seeBefore > -2`), o bé la jugada dóna escac / crea amenaça directa
              if (seeBefore > -2 || afterChess.inCheck()) {
                return true;
              }
            }
          }
        }
      }
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Converteix una avaluació en centipeons (perspectiva Blanques)
 * a probabilitat esperada de victòria (0..100).
 * Fórmula sigmoide pública estàndard.
 */
export function cpToWinPct(cp) {
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Converteix un objecte eval { type: 'cp'|'mate', value: number } (perspectiva Blanques)
 * a centipeons equivalents per a gràfic.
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
 * Converteix una entrada d'avaluació a win% exacta per a Blanques (0..100),
 * tractant correctament els mats forçats (~100% / ~0%) sense distorsions.
 */
export function evalEntryToWinWhite(entry) {
  if (!entry) return 50;
  if (entry.isMateTerminal) return entry.winner === 'w' ? 100 : 0;
  if (entry.isDrawTerminal) return 50;
  const ev = entry.eval || entry;
  if (ev.type === 'mate') {
    if (ev.value > 0) return 99.9 - Math.min(ev.value, 20) * 0.04;
    if (ev.value < 0) return 0.1 + Math.min(Math.abs(ev.value), 20) * 0.04;
    return 50;
  }
  return cpToWinPct(ev.value || 0);
}

/**
 * Converteix una entrada d'avaluació a alçada visual de la barra estil Chess.com (0..100).
 * Sigmoide expressiva acotada a [4, 96] per a centipeons, i 100/0 només per a mats.
 */
export function evalEntryToBarPctWhite(entry) {
  if (!entry) return 50;
  if (entry.isMateTerminal) return entry.winner === 'w' ? 100 : 0;
  if (entry.isDrawTerminal) return 50;
  const ev = entry?.eval || entry;
  if (ev?.type === 'mate') {
    if (ev.value > 0) return 100;
    if (ev.value < 0) return 0;
    if (ev.winner === 'w') return 100;
    if (ev.winner === 'b') return 0;
    return 50;
  }
  const cp = ev?.value || 0;
  const clampedCp = Math.max(-2500, Math.min(2500, cp));
  const pct = 50 + 50 * (2 / (1 + Math.exp(-0.0046 * clampedCp)) - 1);
  return Math.max(4, Math.min(96, pct));
}

/**
 * Etiqueta compacta i absoluta per a la barra d'avaluació (ex. '1.4', '12', 'M3', '1-0', '½').
 */
export function formatEvalBarLabel(entry) {
  if (!entry) return '0.0';
  if (entry.isMateTerminal) return entry.winner === 'w' ? '1-0' : '0-1';
  if (entry.isDrawTerminal) return '½';
  const ev = entry?.eval || entry;
  if (ev?.type === 'mate') {
    if (ev.value === 0 && ev.winner) return ev.winner === 'w' ? '1-0' : '0-1';
    return 'M' + Math.abs(ev.value);
  }
  const cp = ev?.value || 0;
  const pawns = Math.abs(cp / 100);
  if (pawns < 0.05) return '0.0';
  if (pawns < 10) return pawns.toFixed(1);
  const rounded = Math.round(pawns);
  if (rounded < 100) return String(rounded);
  return '99+';
}

/**
 * Text descriptiu en català per al tooltip de la barra d'avaluació.
 */
export function formatEvalTooltip(entry) {
  if (!entry) return 'Igualtat (0.0) · 50%';
  if (entry.isMateTerminal) {
    return entry.winner === 'w' ? 'Escac i mat (1-0)' : 'Escac i mat (0-1)';
  }
  if (entry.isDrawTerminal) {
    return 'Taules (½-½)';
  }
  const ev = entry?.eval || entry;
  if (ev?.type === 'mate') {
    if (ev.value === 0 && ev.winner) {
      return ev.winner === 'w' ? 'Escac i mat (1-0)' : 'Escac i mat (0-1)';
    }
    const n = Math.abs(ev.value);
    if (ev.value > 0) return `Mat en ${n} per a Blanques`;
    if (ev.value < 0) return `Mat en ${n} per a Negres`;
    return 'Escac i mat';
  }
  const cp = ev?.value || 0;
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) {
    return 'Igualtat (0.0) · 50%';
  }
  if (pawns > 0) {
    const winWhite = Math.round(cpToWinPct(cp));
    return `Blanques +${pawns.toFixed(1)} · ${winWhite}% prob. victòria`;
  }
  const winBlack = Math.round(100 - cpToWinPct(cp));
  return `Negres ${pawns.toFixed(1)} · ${winBlack}% prob. victòria`;
}

/**
 * Format llegible d'una avaluació (perspectiva Blanques): "+1.4", "-0.3", "#3", "-#2"
 */
export function formatEval(ev) {
  if (!ev) return '0.0';
  if (ev.label) return ev.label;
  if (ev.type === 'mate') {
    if (ev.value === 0) {
      if (ev.winner === 'w') return '#0';
      if (ev.winner === 'b') return '-#0';
      return 'MAT';
    }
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

/**
 * Classificació calibrada (llindars alineats amb Expected Points Lost de Chess.com).
 */
export function classifyMove({
  winLoss,
  isBestUciMatch,
  isBook,
  ply,
  legalMovesCount = 20,
  isSacrifice = false,
  isTrivialRecapture = false,
  isMateTerminal = false,
  isUniqueMateSacrifice = false,
  currWinMover = 50,
  prevWinMover = 50,
  secondBestGapWin = 0,
  secondWinMover = 50,
  prevMoveWasError = false,
  missedForcedMate = false
}) {
  // 1. Llibre d'obertures (només si realment segueix la línia del llibre i no és una pifiada!)
  if (isBook && winLoss <= 8.0) return 'book';

  // Si acabem de fer escac i mat directe (mat en 1), és la millor jugada (no "Great" ni "Brilliant")
  if (isMateTerminal) return 'best';

  // Confirmem que isBestUciMatch no pateix efecte horitzó greu (si la jugada perd >4%, val el winLoss real)
  const confirmedBest = isBestUciMatch && winLoss <= 4.0;

  // 2. Oportunitat perduda (Miss):
  if (
    currWinMover >= 38 &&
    (
      (missedForcedMate && winLoss >= 10.0) ||
      (prevMoveWasError && prevWinMover >= 72 && winLoss >= 15.0)
    )
  ) {
    return 'miss';
  }

  // 3. Brillant (!!):
  // - No és obertura primerenca (ply >= 6) ni jugada forçada (legalMovesCount > 1)
  // - Sacrifici REAL de peça verificat amb SEE (net <= -2)
  // - Millor jugada (o pràcticament equivalent, winLoss <= 1.5%)
  // - O bé força un mat únic sacrificant peça (`isUniqueMateSacrifice`),
  //   o bé sense aquest sacrifici NO estaves ja guanyant de pallissa (`secondWinMover < 88`) i marca diferència (`secondBestGapWin >= 5.0`)
  if (
    ply >= 6 &&
    legalMovesCount > 1 &&
    isSacrifice &&
    (confirmedBest || winLoss <= 1.5) &&
    currWinMover >= 48 &&
    (isUniqueMateSacrifice || (secondWinMover < 88 && secondBestGapWin >= 5.0))
  ) {
    return 'brilliant';
  }

  // 4. Gran jugada (!):
  // - Única jugada bona en una posició crítica (la 2a opció cau >= 18% de win%)
  // - No és forçada, no és recaptura trivial, i sense ella no estaves ja guanyat de pallissa
  if (
    ply >= 6 &&
    legalMovesCount > 1 &&
    !isTrivialRecapture &&
    (confirmedBest || winLoss <= 1.0) &&
    secondBestGapWin >= 18.0 &&
    currWinMover >= 40 &&
    secondWinMover < 78
  ) {
    return 'great';
  }

  // 5. Classificació estàndard basada en pèrdua de probabilitat de victòria (EPL)
  if (confirmedBest || winLoss <= 1.0) return 'best';
  if (winLoss <= 2.5) return 'excellent';
  if (winLoss <= 5.5) return 'good';
  if (winLoss <= 10.0) return 'inaccuracy';
  if (winLoss <= 20.0) return 'mistake';
  return 'blunder';
}

/**
 * Retorna { openingName, isInBook }:
 * - openingName: el nom de l'obertura més específica detectada fins ara
 * - isInBook: TRUE només si la seqüència EXACTA encara pertany a alguna línia de OPENINGS_DB
 */
export function getOpeningInfo(sanHistoryUpTo) {
  const key = sanHistoryUpTo.join(' ');
  if (!key) return { openingName: null, isInBook: false };

  let bestExactOrPrefixMatch = null;
  let isInBook = false;

  for (const [line, name] of OPENINGS_DB) {
    // La partida encara segueix exactament dins del llibre si alguna línia comença per `key`
    if (line === key || line.startsWith(key + ' ')) {
      isInBook = true;
      if (!bestExactOrPrefixMatch || line.length < bestExactOrPrefixMatch.lineLen) {
        bestExactOrPrefixMatch = { lineLen: line.length, name };
      }
    }
    // O si la partida ja ha passat per aquesta línia completa (per recordar el nom de l'obertura)
    if (key.startsWith(line + ' ')) {
      if (!bestExactOrPrefixMatch || line.length > (bestExactOrPrefixMatch.matchedLen || 0)) {
        bestExactOrPrefixMatch = { matchedLen: line.length, name };
      }
    }
  }

  return {
    openingName: bestExactOrPrefixMatch ? bestExactOrPrefixMatch.name : null,
    isInBook
  };
}

export function findOpeningName(sanHistoryUpTo) {
  return getOpeningInfo(sanHistoryUpTo).openingName;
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

function parseClockToSec(clkStr) {
  if (!clkStr) return null;
  const parts = clkStr.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 3) {
    return Number((parts[0] * 3600 + parts[1] * 60 + parts[2]).toFixed(1));
  }
  if (parts.length === 2) {
    return Number((parts[0] * 60 + parts[1]).toFixed(1));
  }
  if (parts.length === 1) {
    return Number(parts[0].toFixed(1));
  }
  return null;
}

function parseTimeControl(tcHeader) {
  if (!tcHeader || typeof tcHeader !== 'string') {
    return { baseSec: null, incSec: 0 };
  }
  const clean = tcHeader.trim();
  if (!clean || clean === '-' || clean === '?' || clean.includes('/')) {
    return { baseSec: null, incSec: 0 };
  }
  const match = clean.match(/^(\d+(?:\.\d+)?)(?:\+(\d+(?:\.\d+)?))?$/);
  if (!match) {
    return { baseSec: null, incSec: 0 };
  }
  return {
    baseSec: Number(match[1]),
    incSec: match[2] ? Number(match[2]) : 0
  };
}

/**
 * Formata segons de rellotge en format curt llegible (ex. '2:41', '0:08.4', '1:01:05').
 */
export function formatClockSec(sec) {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '';
  const clamped = Math.max(0, sec);
  const showTenths = clamped < 10 && Math.abs(clamped - Math.round(clamped)) >= 0.05;
  if (showTenths) {
    const whole = Math.floor(clamped);
    const tenths = Math.round((clamped - whole) * 10);
    if (tenths === 10) {
      return `0:${String(whole + 1).padStart(2, '0')}`;
    }
    return `0:${String(whole).padStart(2, '0')}.${tenths}`;
  }
  const total = Math.round(clamped);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatPgnClockTag(sec) {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return null;
  const clamped = Math.max(0, sec);
  const showTenths = clamped < 10 && Math.abs(clamped - Math.round(clamped)) >= 0.05;
  const wholeTotal = showTenths ? Math.floor(clamped) : Math.round(clamped);
  const h = Math.floor(wholeTotal / 3600);
  const m = Math.floor((wholeTotal % 3600) / 60);
  const s = wholeTotal % 60;
  const base = `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  if (showTenths) {
    const tenths = Math.round((clamped - wholeTotal) * 10);
    if (tenths < 10) return `${base}.${tenths}`;
    const bump = wholeTotal + 1;
    return `${Math.floor(bump / 3600)}:${String(Math.floor((bump % 3600) / 60)).padStart(2, '0')}:${String(bump % 60).padStart(2, '0')}`;
  }
  return base;
}

function formatPgnEvalTag(entry) {
  if (!entry) return '0.0';
  if (entry.isMateTerminal) {
    return entry.winner === 'w' ? '#0' : '-#0';
  }
  if (entry.isDrawTerminal) return '0.0';
  const ev = entry.eval || entry;
  if (ev?.type === 'mate') {
    if (ev.value > 0) return `#${ev.value}`;
    if (ev.value < 0) return `-#${Math.abs(ev.value)}`;
    return ev.winner === 'b' ? '-#0' : '#0';
  }
  const pawns = (ev?.value || 0) / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return (pawns > 0 ? '+' : '') + pawns.toFixed(1);
}

/**
 * Extreu els timestamps [%clk ...] associats a l'índex exacte de mitja jugada (ply >= 1),
 * ignorant capçaleres [...], comentaris de línia `;...` i variants secundàries `(...)`.
 */
function extractClocksFromPgn(cleanPgn) {
  const clocksByPly = {};
  let ply = 0;
  let parenDepth = 0;
  let i = 0;
  const n = cleanPgn.length;

  while (i < n) {
    const ch = cleanPgn[i];

    // Saltem espais
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Comentari de línia PGN (; fins a final de línia)
    if (ch === ';') {
      while (i < n && cleanPgn[i] !== '\n') i++;
      continue;
    }

    // Comentari de bloc {...}
    if (ch === '{') {
      const end = cleanPgn.indexOf('}', i + 1);
      const commentText = end === -1 ? cleanPgn.slice(i + 1) : cleanPgn.slice(i + 1, end);
      if (parenDepth === 0 && ply >= 1) {
        const clkMatch = commentText.match(/\[%clk\s+([0-9]+(?::[0-9]+){1,2}(?:\.[0-9]+)?)\]/i);
        if (clkMatch) {
          const sec = parseClockToSec(clkMatch[1]);
          if (sec !== null) clocksByPly[ply] = sec;
        }
      }
      i = end === -1 ? n : end + 1;
      continue;
    }

    // Capçaleres PGN [...] fora de comentaris
    if (ch === '[' && parenDepth === 0) {
      let j = i + 1;
      let inQuotes = false;
      while (j < n) {
        const c = cleanPgn[j];
        if (c === '\\' && inQuotes) {
          j += 2;
          continue;
        }
        if (c === '"') inQuotes = !inQuotes;
        else if (c === ']' && !inQuotes) break;
        j++;
      }
      i = j < n ? j + 1 : n;
      continue;
    }

    // Variants secundàries (...)
    if (ch === '(') {
      parenDepth++;
      i++;
      continue;
    }
    if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      i++;
      continue;
    }

    // Llegim un token normal
    let j = i;
    while (j < n && !/[\s{}();[\]]/.test(cleanPgn[j])) j++;
    const token = cleanPgn.slice(i, j);
    i = j;

    if (parenDepth > 0 || !token) continue;
    // Ignorem resultats, NAGs i números de jugada
    if (/^(?:1-0|0-1|1\/2-1\/2|\*)$/.test(token)) continue;
    if (/^\$\d+$/.test(token)) continue;
    if (/^\d+\.+$/.test(token) || /^\.+$/.test(token)) continue;

    // Si el número de jugada ve enganxat a la jugada (ex. "1.e4" o "12...Nf6")
    const strippedNum = token.replace(/^\d+\.+/, '');
    if (strippedNum && /^[KQRBNPa-hO0]/.test(strippedNum)) {
      ply++;
    }
  }

  return clocksByPly;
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

  const clocksByPly = extractClocksFromPgn(clean);

  try {
    chess.loadPgn(clean);
  } catch (firstErr) {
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
      throw new Error(`No s'ha pogut llegir el PGN (${firstErr.message}). Si véns de Chess.com, prova la pestanya "Partides" per baixar el PGN oficial.`);
    }
  }

  const headers = chess.getHeaders ? chess.getHeaders() : (chess.header ? chess.header() : {});
  const history = chess.history({ verbose: true });
  if (!history.length) {
    throw new Error('No s\'ha trobat cap jugada vàlida al PGN.');
  }

  const { baseSec, incSec } = parseTimeControl(headers?.TimeControl);
  const prevClock = { w: baseSec, b: baseSec };
  let firstClockWhite = null;
  let firstClockBlack = null;
  let hasClocks = false;

  const initialFen = headers?.FEN || undefined;
  const replay = initialFen ? new Chess(initialFen) : new Chess();
  const positions = [{
    ply: 0,
    fen: replay.fen(),
    san: null,
    uci: null,
    from: null,
    to: null,
    piece: null,
    captured: null,
    promotion: null,
    color: null,
    moveNumber: 0,
    legalMovesCount: replay.moves().length,
    clockSec: null,
    clockFormatted: '',
    thinkSec: null
  }];

  for (let i = 0; i < history.length; i++) {
    const m = history[i];
    const ply = i + 1;
    const legalBefore = replay.moves().length;
    replay.move(m);

    const clockSec = Object.prototype.hasOwnProperty.call(clocksByPly, ply) ? clocksByPly[ply] : null;
    if (clockSec !== null) {
      hasClocks = true;
      if (m.color === 'w' && firstClockWhite === null) firstClockWhite = clockSec;
      if (m.color === 'b' && firstClockBlack === null) firstClockBlack = clockSec;
    }

    const clockFormatted = formatClockSec(clockSec);
    let thinkSec = null;
    if (clockSec !== null && prevClock[m.color] !== null) {
      thinkSec = Math.max(0, Number((prevClock[m.color] + incSec - clockSec).toFixed(1)));
    }
    if (clockSec !== null) {
      prevClock[m.color] = clockSec;
    }

    positions.push({
      ply,
      fen: replay.fen(),
      san: m.san,
      uci: `${m.from}${m.to}${m.promotion || ''}`,
      from: m.from,
      to: m.to,
      piece: m.piece,
      captured: m.captured || null,
      promotion: m.promotion || null,
      color: m.color,
      moveNumber: Math.floor(i / 2) + 1,
      legalMovesBefore: legalBefore,
      legalMovesCount: replay.moves().length,
      clockSec,
      clockFormatted,
      thinkSec
    });
  }

  return {
    headers: headers || {},
    positions,
    timeControl: { baseSec, incSec },
    hasClocks,
    initialClockWhiteSec: baseSec !== null ? baseSec : firstClockWhite,
    initialClockBlackSec: baseSec !== null ? baseSec : firstClockBlack
  };
}

/**
 * Wrapper del Web Worker local Stockfish 19 WASM amb sincronització `isready`/`readyok`
 * i cua anti-race-condition per suportar tant anàlisi de partida com exploració en viu.
 */
export class StockfishEngine {
  constructor() {
    this.worker = null;
    this.ready = false;
    this.aborted = false;
    this.activeSearchCancel = null;
    this.searchSeq = 0;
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
   * Garanteix que qualsevol cerca anterior s'ha aturat completament abans de començar-ne una altra.
   */
  async syncReady() {
    if (!this.worker || !this.ready) await this.init();
    if (this.activeSearchCancel) {
      this.activeSearchCancel();
      this.activeSearchCancel = null;
    }
    return new Promise((resolve) => {
      const onMsg = (e) => {
        if (String(e.data || '').trim() === 'readyok') {
          this.worker.removeEventListener('message', onMsg);
          resolve();
        }
      };
      this.worker.addEventListener('message', onMsg);
      this.worker.postMessage('stop');
      this.worker.postMessage('isready');
    });
  }

  async newGame() {
    await this.syncReady();
    this.worker?.postMessage('ucinewgame');
    await this.syncReady();
  }

  /**
   * Analitza una posició FEN fins a `depth` amb MultiPV=2.
   * Filtra línies `upperbound`/`lowerbound` incompletes i suporta callback `onUpdate` en temps real.
   */
  async analyzeFen(fen, depth = 12, onUpdate = null) {
    const seq = ++this.searchSeq;
    await this.syncReady();
    if (seq !== this.searchSeq) {
      return { aborted: true };
    }

    const isBlackToMove = fen.split(' ')[1] === 'b';

    return new Promise((resolve) => {
      let bestEval = { type: 'cp', value: 0 };
      let bestDepth = 0;
      let secondEval = null;
      let secondDepth = 0;
      let bestPv = [];
      let secondPv = [];
      let finished = false;

      const finish = (result) => {
        if (finished) return;
        finished = true;
        this.worker.removeEventListener('message', onMsg);
        if (this.activeSearchCancel === cancel) {
          this.activeSearchCancel = null;
        }
        resolve(result);
      };

      const cancel = () => {
        try {
          this.worker?.postMessage('stop');
        } catch {}
        finish({ aborted: true });
      };
      this.activeSearchCancel = cancel;

      const onMsg = (e) => {
        const line = String(e.data || '').trim();
        if (!line) return;

        if (line.startsWith('info ') && line.includes(' score ')) {
          const isBound = /\b(upperbound|lowerbound)\b/.test(line);
          const depthMatch = line.match(/\bdepth (\d+)/);
          const lineDepth = depthMatch ? parseInt(depthMatch[1], 10) : 0;
          const mpvMatch = line.match(/\bmultipv (\d+)/);
          const mpv = mpvMatch ? parseInt(mpvMatch[1], 10) : 1;
          const cpMatch = line.match(/\bscore cp (-?\d+)/);
          const mateMatch = line.match(/\bscore mate (-?\d+)/);

          let parsedEval = null;
          if (mateMatch) {
            const raw = parseInt(mateMatch[1], 10);
            if (raw === 0) {
              // Cas extrem: Stockfish retorna `score mate 0` en una posició de mat terminal
              let mateWinner = null;
              try {
                const check = new Chess(fen);
                if (check.isCheckmate()) {
                  mateWinner = check.turn() === 'b' ? 'w' : 'b';
                }
              } catch {}
              parsedEval = mateWinner
                ? { type: 'mate', value: 0, winner: mateWinner }
                : { type: 'mate', value: 0 };
            } else {
              parsedEval = { type: 'mate', value: isBlackToMove ? -raw : raw };
            }
          } else if (cpMatch) {
            const raw = parseInt(cpMatch[1], 10);
            parsedEval = { type: 'cp', value: isBlackToMove ? -raw : raw };
          }

          if (parsedEval) {
            const pvMatch = line.match(/\bpv\s+(.+)$/);
            const pvMoves = pvMatch ? pvMatch[1].trim().split(/\s+/) : null;

            if (mpv === 1) {
              // Només acceptem un bound si encara no tenim cap score exacte a aquesta profunditat
              if (!isBound || lineDepth > bestDepth) {
                bestEval = parsedEval;
                if (!isBound) bestDepth = lineDepth;
                if (pvMoves) bestPv = pvMoves;
              }
              if (onUpdate && !isBound && lineDepth >= 6) {
                const termWinner = (bestEval?.type === 'mate' && bestEval.value === 0 && bestEval.winner)
                  ? bestEval.winner
                  : null;
                onUpdate({
                  aborted: false,
                  depth: lineDepth,
                  eval: bestEval,
                  secondEval,
                  bestMove: bestPv[0] || null,
                  pv: bestPv,
                  secondPv,
                  ...(termWinner ? { isMateTerminal: true, winner: termWinner } : {})
                });
              }
            } else if (mpv === 2) {
              if (!isBound || lineDepth > secondDepth) {
                secondEval = parsedEval;
                if (!isBound) secondDepth = lineDepth;
                if (pvMoves) secondPv = pvMoves;
              }
            }
          }
        } else if (line.startsWith('bestmove ')) {
          const parts = line.split(/\s+/);
          const bestMove = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
          let isDrawTerm = false;
          if (!bestMove) {
            try {
              const check = new Chess(fen);
              if (check.isCheckmate()) {
                bestEval = { type: 'mate', value: 0, winner: check.turn() === 'b' ? 'w' : 'b' };
              } else if (check.isDraw()) {
                bestEval = { type: 'cp', value: 0 };
                isDrawTerm = true;
              }
            } catch {}
          }
          const termWinner = (bestEval?.type === 'mate' && bestEval.value === 0 && bestEval.winner)
            ? bestEval.winner
            : null;
          finish({
            aborted: false,
            depth: bestDepth || depth,
            eval: bestEval,
            secondEval,
            bestMove,
            pv: bestPv,
            secondPv,
            ...(termWinner ? { isMateTerminal: true, winner: termWinner } : {}),
            ...(isDrawTerm ? { isDrawTerminal: true } : {})
          });
        }
      };

      this.worker.addEventListener('message', onMsg);
      this.worker.postMessage(`position fen ${fen}`);
      this.worker.postMessage(`go depth ${depth}`);
    });
  }

  stop() {
    this.aborted = true;
    this.searchSeq++;
    if (this.activeSearchCancel) {
      this.activeSearchCancel();
      this.activeSearchCancel = null;
    } else {
      try {
        this.worker?.postMessage('stop');
      } catch {}
    }
  }

  terminate() {
    this.stop();
    try {
      this.worker?.postMessage('quit');
      this.worker?.terminate();
    } catch {}
    this.worker = null;
    this.ready = false;
  }
}

function sqToRC(sq) {
  if (!sq || sq.length < 2) return null;
  const f = FILES_LIST.indexOf(sq[0]);
  const r = 8 - parseInt(sq[1], 10);
  if (f < 0 || f > 7 || r < 0 || r > 7 || Number.isNaN(r)) return null;
  return [r, f];
}

function getAttackedEnemyPiecesFromSquare(board, sq, pieceType, color) {
  const rc = sqToRC(sq);
  if (!rc) return [];
  const [r0, f0] = rc;
  const enemyColor = color === 'w' ? 'b' : 'w';
  const targets = [];

  const pushIfEnemy = (r, f) => {
    if (r < 0 || r > 7 || f < 0 || f > 7) return false;
    const p = board[r][f];
    if (!p) return true;
    if (p.color === enemyColor) {
      targets.push({ sq: `${FILES_LIST[f]}${8 - r}`, type: p.type, color: p.color });
    }
    return false;
  };

  if (pieceType === 'p') {
    const dr = color === 'w' ? -1 : 1;
    pushIfEnemy(r0 + dr, f0 - 1);
    pushIfEnemy(r0 + dr, f0 + 1);
    return targets;
  }

  if (pieceType === 'n') {
    const jumps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
    for (const [dr, df] of jumps) {
      pushIfEnemy(r0 + dr, f0 + df);
    }
    return targets;
  }

  const dirs = [];
  if (pieceType === 'b' || pieceType === 'q') {
    dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
  }
  if (pieceType === 'r' || pieceType === 'q') {
    dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
  }
  for (const [dr, df] of dirs) {
    let r = r0 + dr;
    let f = f0 + df;
    while (r >= 0 && r <= 7 && f >= 0 && f <= 7) {
      if (!pushIfEnemy(r, f)) break;
      r += dr;
      f += df;
    }
  }
  return targets;
}

function findPinFromSquare(board, sq, pieceType, color) {
  if (!['b', 'r', 'q'].includes(pieceType)) return null;
  const rc = sqToRC(sq);
  if (!rc) return null;
  const [r0, f0] = rc;
  const enemyColor = color === 'w' ? 'b' : 'w';
  const dirs = [];
  if (pieceType === 'b' || pieceType === 'q') {
    dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
  }
  if (pieceType === 'r' || pieceType === 'q') {
    dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
  }

  let relativePin = null;
  for (const [dr, df] of dirs) {
    let r = r0 + dr;
    let f = f0 + df;
    let firstEnemy = null;
    while (r >= 0 && r <= 7 && f >= 0 && f <= 7) {
      const p = board[r][f];
      if (!p) {
        r += dr;
        f += df;
        continue;
      }
      if (!firstEnemy) {
        if (p.color !== enemyColor || !['n', 'b', 'r', 'q'].includes(p.type)) break;
        firstEnemy = p;
        r += dr;
        f += df;
        continue;
      }
      if (p.color === enemyColor) {
        if (p.type === 'k') {
          return `Clavada ${PIECE_OF_CA[pieceType]} sobre ${PIECE_ARTICLE_CA[firstEnemy.type]} davant el Rei.`;
        }
        if (p.type === 'q' && PIECE_VALUE[firstEnemy.type] < PIECE_VALUE.q && !relativePin) {
          relativePin = `Clavada ${PIECE_OF_CA[pieceType]} sobre ${PIECE_ARTICLE_CA[firstEnemy.type]} davant la Dama.`;
        }
      }
      break;
    }
  }
  return relativePin;
}

/**
 * Detecta motius tàctics reals (en català) usant chess.js i SEE legal.
 */
export function detectTacticalMotifs({ prevFen, currFen, moveObj, prevEvalEntry, currEvalEntry, classification }) {
  const motifs = [];
  if (!prevFen || !currFen || !moveObj?.to || !moveObj?.color) return motifs;

  const mover = moveObj.color;
  const capturedVal = moveObj.captured ? (PIECE_VALUE[moveObj.captured] || 0) : 0;
  const movedUci = moveObj.uci || `${moveObj.from || ''}${moveObj.to || ''}${moveObj.promotion || ''}`;
  const movedSanClean = (moveObj.san || '').replace(/[+#!?]+$/g, '');

  try {
    const currChess = new Chess(currFen);
    const prevChess = new Chess(prevFen);
    const isTerminalMate = Boolean(currEvalEntry?.isMateTerminal || currChess.isCheckmate());
    const board = currChess.board();

    // 1. Peça penjada deixada de franc (mistake / blunder / inaccuracy)
    if (['mistake', 'blunder', 'inaccuracy'].includes(classification) && !isTerminalMate) {
      let hungMsg = null;
      const movedPieceNow = currChess.get(moveObj.to);
      if (movedPieceNow && movedPieceNow.color === mover && ['n', 'b', 'r', 'q'].includes(movedPieceNow.type)) {
        const seeDest = staticExchangeEvalOnSquare(currFen, moveObj.to);
        if (capturedVal + seeDest <= -2) {
          hungMsg = `Deixes ${PIECE_ARTICLE_CA[movedPieceNow.type]} a ${moveObj.to} sense defensa.`;
        }
      }

      if (!hungMsg) {
        let worstPiece = null;
        for (let r = 0; r < 8; r++) {
          for (let f = 0; f < 8; f++) {
            const p = board[r][f];
            if (!p || p.color !== mover || !['n', 'b', 'r', 'q'].includes(p.type)) continue;
            const sq = `${FILES_LIST[f]}${8 - r}`;
            if (sq === moveObj.to) continue;
            const hadBefore = prevChess.get(sq);
            if (!hadBefore || hadBefore.color !== mover || hadBefore.type !== p.type) continue;
            const seeAfter = staticExchangeEvalOnSquare(currFen, sq);
            if (seeAfter <= -2) {
              const seeBefore = staticExchangeEvalOnSquare(prevFen, sq);
              if (seeBefore > -2) {
                const lossScore = Math.abs(seeAfter);
                if (!worstPiece || lossScore > worstPiece.lossScore) {
                  worstPiece = { type: p.type, sq, lossScore };
                }
              }
            }
          }
        }
        if (worstPiece) {
          hungMsg = `Deixes ${PIECE_ARTICLE_CA[worstPiece.type]} a ${worstPiece.sq} sense defensa.`;
        }
      }
      if (hungMsg) motifs.push(hungMsg);
    }

    // 2. Captura gratuïta desaprofitada (miss / mistake / blunder)
    if (['miss', 'mistake', 'blunder'].includes(classification) && prevEvalEntry?.bestMove && prevEvalEntry.bestMove.length >= 4) {
      const bestUci = prevEvalEntry.bestMove;
      if (bestUci !== movedUci) {
        const simPrev = new Chess(prevFen);
        const bestMoveObj = simPrev.move({
          from: bestUci.slice(0, 2),
          to: bestUci.slice(2, 4),
          promotion: bestUci.length >= 5 ? bestUci[4] : undefined
        });
        if (bestMoveObj?.captured && !(moveObj.captured && moveObj.to === bestMoveObj.to)) {
          const bestCapVal = PIECE_VALUE[bestMoveObj.captured] || 0;
          const seeAfterBest = staticExchangeEvalOnSquare(simPrev.fen(), bestMoveObj.to);
          if (bestCapVal + seeAfterBest >= 2) {
            motifs.push(`Es podia guanyar ${PIECE_ARTICLE_CA[bestMoveObj.captured]} rival a ${bestMoveObj.to} amb ${bestMoveObj.san}.`);
          }
        }
      }
    }

    // 3. Forquilla / atac doble (brilliant / great / best / excellent / good)
    if (['brilliant', 'great', 'best', 'excellent', 'good'].includes(classification) && !isTerminalMate) {
      const movedPieceNow = currChess.get(moveObj.to);
      if (movedPieceNow && movedPieceNow.color === mover && ['p', 'n', 'b', 'r', 'q'].includes(movedPieceNow.type)) {
        const seeAtDest = staticExchangeEvalOnSquare(currFen, moveObj.to);
        const safeEnough = classification !== 'good' || capturedVal + seeAtDest > -2 || currChess.inCheck();
        if (safeEnough) {
          const rawTargets = getAttackedEnemyPiecesFromSquare(board, moveObj.to, movedPieceNow.type, mover);
          const kingTarget = rawTargets.find((t) => t.type === 'k') || null;
          const pieceTargets = rawTargets.filter((t) => ['n', 'b', 'r', 'q'].includes(t.type));

          const enrichedPieces = pieceTargets.map((t) => ({
            ...t,
            val: PIECE_VALUE[t.type] || 0,
            see: staticExchangeEvalOnSquare(currFen, t.sq)
          }));
          enrichedPieces.sort((a, b) => b.val - a.val || a.see - b.see);

          if (kingTarget && enrichedPieces.length >= 1) {
            motifs.push(`Forquilla! Ataques alhora el Rei i ${PIECE_ARTICLE_CA[enrichedPieces[0].type]}.`);
          } else {
            const higherValTargets = enrichedPieces.filter((t) => t.val > (PIECE_VALUE[movedPieceNow.type] || 0));
            const undefendedTargets = enrichedPieces.filter((t) => t.see < 0);
            const chosen = higherValTargets.length >= 2
              ? higherValTargets
              : (undefendedTargets.length >= 2 ? undefendedTargets : null);
            if (chosen) {
              motifs.push(`Atac doble sobre ${PIECE_ARTICLE_CA[chosen[0].type]} i ${PIECE_ARTICLE_CA[chosen[1].type]}.`);
            }
          }
        }
      }
    }

    // 4. Clavada (brilliant / great / best / excellent)
    if (['brilliant', 'great', 'best', 'excellent'].includes(classification) && !isTerminalMate) {
      const movedPieceNow = currChess.get(moveObj.to);
      if (movedPieceNow && movedPieceNow.color === mover && ['b', 'r', 'q'].includes(movedPieceNow.type)) {
        const pinMsg = findPinFromSquare(board, moveObj.to, movedPieceNow.type, mover);
        if (pinMsg) motifs.push(pinMsg);
      }
    }

    // 5. Enroc en jugades bones
    if (
      (movedSanClean === 'O-O' || movedSanClean === 'O-O-O') &&
      ['brilliant', 'great', 'best', 'excellent', 'good', 'book'].includes(classification)
    ) {
      motifs.push('Enroc segur per protegir el Rei i activar la Torre.');
    }
  } catch {
    return motifs;
  }

  return motifs;
}

export function buildMoveComment(item, classification, bestSan, prevEval, currEval, motifs = []) {
  const primaryMotif = Array.isArray(motifs) && motifs.length > 0 ? motifs[0] : null;

  if (classification === 'book') {
    const base = item.openingName
      ? `Jugada teòrica (${item.openingName}).`
      : 'Jugada de llibre d\'obertures.';
    return primaryMotif ? `${base} ${primaryMotif}` : base;
  }
  if (classification === 'brilliant') {
    const base = 'Sacrifici brillant! Entregues material i la posició surt reforçada.';
    return primaryMotif ? `${base} ${primaryMotif}` : base;
  }
  if (classification === 'great') {
    const base = 'Gran jugada! Era l\'única continuació bona en una posició crítica.';
    return primaryMotif ? `${base} ${primaryMotif}` : base;
  }
  if (classification === 'miss') {
    const base = bestSan
      ? `Oportunitat perduda. Es podia aprofitar amb ${bestSan}.`
      : 'Oportunitat perduda en una posició clarament favorable.';
    if (primaryMotif && (!bestSan || !primaryMotif.includes(bestSan))) {
      return `${base} ${primaryMotif}`;
    }
    return primaryMotif || base;
  }
  if (currEval?.type === 'mate') {
    const winningColor = currEval.value > 0 ? 'w' : 'b';
    const mateIn = Math.abs(currEval.value);
    if (mateIn === 0) return 'Escac i mat!';
    if (winningColor === item.color) {
      return `Força escac i mat en ${mateIn}.`;
    }
    return primaryMotif ? `Permet escac i mat en ${mateIn}. ${primaryMotif}` : `Permet escac i mat en ${mateIn}.`;
  }
  if (classification === 'best') {
    return primaryMotif
      ? `${primaryMotif} És la millor jugada de Stockfish.`
      : 'Exactament la millor jugada de Stockfish.';
  }
  if (classification === 'excellent') {
    return primaryMotif
      ? `${primaryMotif} Alternativa molt precisa.`
      : 'Alternativa molt precisa, pràcticament equivalent a la millor.';
  }
  if (classification === 'good') {
    if (primaryMotif) {
      return bestSan
        ? `${primaryMotif} Stockfish preferia lleugerament ${bestSan}.`
        : primaryMotif;
    }
    return bestSan
      ? `Jugada sòlida; Stockfish preferia lleugerament ${bestSan}.`
      : 'Jugada sòlida que manté la posició.';
  }
  const prevStr = formatEval(prevEval);
  const currStr = formatEval(currEval);
  if (classification === 'inaccuracy') {
    const base = bestSan
      ? `Petita imprecisió (${prevStr} → ${currStr}). Era millor ${bestSan}.`
      : `Petita imprecisió (${prevStr} → ${currStr}).`;
    return primaryMotif ? `${base} ${primaryMotif}` : base;
  }
  if (classification === 'mistake') {
    const base = bestSan
      ? `Error important (${prevStr} → ${currStr}). La millor jugada era ${bestSan}.`
      : `Error important (${prevStr} → ${currStr}).`;
    return primaryMotif && (!bestSan || !primaryMotif.includes(bestSan))
      ? `${base} ${primaryMotif}`
      : (primaryMotif || base);
  }
  const base = bestSan
    ? `Pifiada decisiva (${prevStr} → ${currStr}). Calia jugar ${bestSan}.`
    : `Pifiada decisiva (${prevStr} → ${currStr}).`;
  return primaryMotif && (!bestSan || !primaryMotif.includes(bestSan))
    ? `${base} ${primaryMotif}`
    : (primaryMotif || base);
}

/**
 * Classifica una jugada individual (usada tant en l'anàlisi completa com en variants en viu).
 */
export function evaluateSingleMove({
  prevFen,
  currFen,
  moveObj,
  prevEvalEntry,
  currEvalEntry,
  ply = 10,
  legalMovesBefore = 20,
  isBook = false,
  prevMoveObj = null,
  prevClassification = null,
  openingName = null
}) {
  const prevWinWhite = evalEntryToWinWhite(prevEvalEntry);
  const currWinWhite = evalEntryToWinWhite(currEvalEntry);

  const prevWinMover = moveObj.color === 'w' ? prevWinWhite : 100 - prevWinWhite;
  const currWinMover = moveObj.color === 'w' ? currWinWhite : 100 - currWinWhite;
  const winLoss = Math.max(0, prevWinMover - currWinMover);

  let secondBestGapWin = 0;
  let secondWinMover = currWinMover;
  if (prevEvalEntry?.secondEval) {
    const secondWinWhite = evalEntryToWinWhite({ eval: prevEvalEntry.secondEval });
    secondWinMover = moveObj.color === 'w' ? secondWinWhite : 100 - secondWinWhite;
    secondBestGapWin = Math.max(0, prevWinMover - secondWinMover);
  }

  const isBestUciMatch = Boolean(prevEvalEntry?.bestMove && moveObj.uci === prevEvalEntry.bestMove);
  const isTrivialRecapture = Boolean(
    prevMoveObj &&
    moveObj.captured &&
    prevMoveObj.captured &&
    moveObj.to === prevMoveObj.to
  );

  // Detectar si abans hi havia mat forçat a favor del jugador i l'ha deixat escapar
  const prevEv = prevEvalEntry?.eval;
  const currEv = currEvalEntry?.eval;
  const hadForcedMate = Boolean(
    prevEv?.type === 'mate' &&
    ((moveObj.color === 'w' && prevEv.value > 0) || (moveObj.color === 'b' && prevEv.value < 0))
  );
  const stillHasForcedMate = Boolean(
    currEvalEntry?.isMateTerminal && currEvalEntry.winner === moveObj.color ||
    (currEv?.type === 'mate' &&
      ((moveObj.color === 'w' && currEv.value > 0) || (moveObj.color === 'b' && currEv.value < 0)))
  );
  const missedForcedMate = hadForcedMate && !stillHasForcedMate;

  const isSacrifice = !isBook && detectRealSacrifice(prevFen, currFen, moveObj);
  const prevMoveWasError = ['inaccuracy', 'mistake', 'blunder'].includes(prevClassification);

  // Sacrifici de mat únic (ex: 16. Qb8+! Nxb8 17. Rd8#): força mat i la 2a opció no era un mat igual/més ràpid
  const secondEv = prevEvalEntry?.secondEval;
  const secondAlsoFastMate = Boolean(
    secondEv?.type === 'mate' &&
    ((moveObj.color === 'w' && secondEv.value > 0) || (moveObj.color === 'b' && secondEv.value < 0)) &&
    currEv?.type === 'mate' &&
    Math.abs(secondEv.value) <= Math.abs(currEv.value) + 1
  );
  const isUniqueMateSacrifice = Boolean(
    isSacrifice &&
    stillHasForcedMate &&
    !currEvalEntry?.isMateTerminal &&
    !secondAlsoFastMate
  );

  const classification = classifyMove({
    winLoss,
    isBestUciMatch,
    isBook,
    ply,
    legalMovesCount: legalMovesBefore,
    isSacrifice,
    isTrivialRecapture,
    isMateTerminal: Boolean(currEvalEntry?.isMateTerminal),
    isUniqueMateSacrifice,
    currWinMover,
    prevWinMover,
    secondBestGapWin,
    secondWinMover,
    prevMoveWasError,
    missedForcedMate
  });

  const bestSanList = prevEvalEntry?.pv?.length
    ? uciLineToSan(prevFen, prevEvalEntry.pv, 5)
    : (prevEvalEntry?.bestMove ? uciLineToSan(prevFen, [prevEvalEntry.bestMove], 1) : []);
  const bestSan = bestSanList[0] || null;

  const acc = classification === 'book' ? 100 : moveAccuracyFromLoss(winLoss);
  const displayEval = currEvalEntry?.isMateTerminal
    ? { type: 'mate', value: 0, winner: currEvalEntry.winner, label: 'MAT' }
    : currEvalEntry?.eval || { type: 'cp', value: 0 };

  const motifs = detectTacticalMotifs({
    prevFen,
    currFen,
    moveObj,
    prevEvalEntry,
    currEvalEntry,
    classification
  });

  const comment = buildMoveComment(
    { color: moveObj.color, openingName },
    classification,
    bestSan,
    prevEvalEntry?.eval,
    currEvalEntry?.eval,
    motifs
  );

  return {
    classification,
    winLoss: Number(winLoss.toFixed(1)),
    accuracy: Number(acc.toFixed(1)),
    displayEval,
    bestSan,
    bestLineSan: bestSanList,
    comment,
    motifs,
    isSacrifice
  };
}

/**
 * Calcula les peces capturades i l'avantatge de material a partir d'un FEN.
 * Retorna { capturedByWhite: ['q','r',...], capturedByBlack: [...], diffWhite: number }
 */
export function getMaterialInfo(fen) {
  const startCounts = { q: 1, r: 2, b: 2, n: 2, p: 8 };
  const current = {
    w: { q: 0, r: 0, b: 0, n: 0, p: 0 },
    b: { q: 0, r: 0, b: 0, n: 0, p: 0 }
  };
  const values = { q: 9, r: 5, b: 3, n: 3, p: 1 };
  const order = ['q', 'r', 'b', 'n', 'p'];

  try {
    const chess = new Chess(fen);
    for (const row of chess.board()) {
      for (const sq of row) {
        if (sq && sq.type !== 'k') {
          current[sq.color][sq.type] = (current[sq.color][sq.type] || 0) + 1;
        }
      }
    }
  } catch {
    return { capturedByWhite: [], capturedByBlack: [], diffWhite: 0 };
  }

  const capturedByWhite = [];
  const capturedByBlack = [];
  let whiteMat = 0;
  let blackMat = 0;

  for (const t of order) {
    whiteMat += current.w[t] * values[t];
    blackMat += current.b[t] * values[t];
    const lostBlack = Math.max(0, startCounts[t] - current.b[t]);
    const lostWhite = Math.max(0, startCounts[t] - current.w[t]);
    for (let i = 0; i < lostBlack; i++) capturedByWhite.push(t);
    for (let i = 0; i < lostWhite; i++) capturedByBlack.push(t);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    diffWhite: whiteMat - blackMat
  };
}

/**
 * Classifica la fase de la partida per a una posició (opening | middlegame | endgame).
 */
function detectGamePhase(fen, ply) {
  if (ply <= 14) return 'opening';
  try {
    const chess = new Chess(fen);
    let nonPawnMat = 0;
    let queens = 0;
    const vals = { n: 3, b: 3, r: 5, q: 9 };
    for (const row of chess.board()) {
      for (const sq of row) {
        if (!sq || sq.type === 'k' || sq.type === 'p') continue;
        nonPawnMat += vals[sq.type] || 0;
        if (sq.type === 'q') queens++;
      }
    }
    if (nonPawnMat <= 24 || (queens === 0 && nonPawnMat <= 28)) {
      return 'endgame';
    }
    return 'middlegame';
  } catch {
    return 'middlegame';
  }
}

export function gradePhaseAccuracy(acc) {
  if (acc === null || acc === undefined) return { label: '—', short: '—', color: '#989795' };
  if (acc >= 88) return { label: 'Excel·lent', short: '★', color: '#96bc4b' };
  if (acc >= 78) return { label: 'Molt bona', short: '✓', color: '#96bc4b' };
  if (acc >= 66) return { label: 'Bona', short: '·', color: '#95af8a' };
  if (acc >= 52) return { label: 'Irregular', short: '?!', color: '#f7c631' };
  if (acc >= 38) return { label: 'Fluixa', short: '?', color: '#ffa459' };
  return { label: 'Crítica', short: '??', color: '#fa412d' };
}

/**
 * Estima la Performance / Game Rating (Elo de la partida, arrodonit a múltiples de 50)
 * combinant precisió, ACPL, nombre de jugades i (si existeix al PGN) el nivell Elo del matx.
 */
export function estimateGameRating({ accuracy, acpl, moveCount, ownElo, oppElo, score }) {
  // 1. Estimació intrínseca basada en precisió (corba calibrada 300..2700)
  // 40% -> ~400, 60% -> ~800, 75% -> ~1250, 85% -> ~1680, 92% -> ~2100, 97% -> ~2500
  const accClamped = Math.max(15, Math.min(99.5, accuracy || 0));
  const accElo = 180 + Math.pow(accClamped / 100, 2.35) * 2480;

  // 2. Estimació basada en ACPL (Average Centipawn Loss)
  // 10 ACPL -> ~2400, 25 -> ~1850, 50 -> ~1400, 90 -> ~1000, 160 -> ~620
  const safeAcpl = Math.max(5, Math.min(350, acpl ?? 60));
  const acplElo = Math.max(200, Math.min(2800, 3150 - 445 * Math.log(safeAcpl)));

  let intrinsic = accElo * 0.62 + acplElo * 0.38;

  // 3. Si la partida és molt curta (<8 jugades), moderem valors extrems cap a la mitjana
  if (moveCount < 8) {
    const w = Math.max(0.25, moveCount / 8);
    const baseline = Number(ownElo) || Number(oppElo) || 1200;
    intrinsic = intrinsic * w + baseline * (1 - w);
  }

  // 4. Ancoratge suau a l'Elo del matx + resultat (estil Chess.com Game Rating)
  const wElo = parseInt(ownElo, 10);
  const oElo = parseInt(oppElo, 10);
  let finalElo = intrinsic;
  if (Number.isFinite(wElo) && Number.isFinite(oElo) && wElo > 100 && oElo > 100) {
    const avgMatchElo = (wElo + oElo) / 2;
    const resultAdj = score === 1 ? 220 : (score === 0 ? -180 : 20);
    const accAdj = (accClamped - 75) * 18;
    const matchAnchored = avgMatchElo + resultAdj + accAdj;
    finalElo = intrinsic * 0.55 + matchAnchored * 0.45;
  } else if (score === 1) {
    finalElo += 60;
  } else if (score === 0) {
    finalElo -= 60;
  }

  // Clamp i arrodoniment a múltiples de 50 (com Chess.com: 1450, 1800, ...)
  const clamped = Math.max(100, Math.min(3200, finalElo));
  return Math.round(clamped / 50) * 50;
}

/**
 * Executa l'anàlisi completa d'una partida.
 * Analitza totes les N+1 posicions una sola vegada.
 */
export async function analyzeGame(engine, pgnText, depth = 12, onProgress = null) {
  engine.aborted = false;
  if (typeof engine.newGame === 'function') {
    await engine.newGame();
  }
  const {
    headers,
    positions,
    hasClocks,
    initialClockWhiteSec,
    initialClockBlackSec
  } = parsePgnToPositions(pgnText);
  const totalPos = positions.length;

  const evals = [];
  for (let i = 0; i < totalPos; i++) {
    if (engine.aborted) {
      throw new Error('ANALYZE_ABORTED');
    }
    const pos = positions[i];
    const chess = new Chess(pos.fen);
    if (chess.isCheckmate()) {
      const winnerIsWhite = chess.turn() === 'b';
      evals.push({
        eval: { type: 'mate', value: 0 },
        secondEval: null,
        isMateTerminal: true,
        winner: winnerIsWhite ? 'w' : 'b',
        bestMove: null,
        pv: [],
        secondPv: []
      });
    } else if (chess.isDraw()) {
      evals.push({
        eval: { type: 'cp', value: 0 },
        secondEval: null,
        isDrawTerminal: true,
        bestMove: null,
        pv: [],
        secondPv: []
      });
    } else {
      const res = await engine.analyzeFen(pos.fen, depth);
      if (res.aborted || engine.aborted) {
        throw new Error('ANALYZE_ABORTED');
      }
      evals.push(res);
    }

    if (onProgress) {
      onProgress({ done: i + 1, total: totalPos, ply: i });
    }
  }

  const toEffectiveCpWhite = (entry) => {
    if (entry.isMateTerminal) return entry.winner === 'w' ? 1000 : -1000;
    if (entry.isDrawTerminal) return 0;
    return evalToCpWhite(entry.eval);
  };

  const sanSoFar = [];
  let lastOpeningName = null;
  let stillInBook = true;

  const moves = [];
  const counts = {
    w: { brilliant: 0, great: 0, book: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 },
    b: { brilliant: 0, great: 0, book: 0, best: 0, excellent: 0, good: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0 }
  };
  const accuracies = { w: [], b: [] };
  const cpLosses = { w: [], b: [] };
  const phaseAcc = {
    w: { opening: [], middlegame: [], endgame: [] },
    b: { opening: [], middlegame: [], endgame: [] }
  };
  let prevClassification = null;
  let reachedEndgame = false;

  for (let i = 1; i < totalPos; i++) {
    const prevPos = positions[i - 1];
    const currPos = positions[i];
    const prevEvalEntry = evals[i - 1];
    const currEvalEntry = evals[i];

    sanSoFar.push(currPos.san);
    let isBookMove = false;
    if (stillInBook && i <= 16) {
      const info = getOpeningInfo(sanSoFar);
      if (info.openingName) lastOpeningName = info.openingName;
      isBookMove = info.isInBook;
      if (!isBookMove) stillInBook = false;
    }

    const res = evaluateSingleMove({
      prevFen: prevPos.fen,
      currFen: currPos.fen,
      moveObj: currPos,
      prevEvalEntry,
      currEvalEntry,
      ply: i,
      legalMovesBefore: currPos.legalMovesBefore,
      isBook: isBookMove,
      prevMoveObj: i > 1 ? positions[i - 1] : null,
      prevClassification,
      openingName: lastOpeningName
    });

    // Fase de la partida (un cop entrem al final, ja no tornem enrere)
    let phase = reachedEndgame ? 'endgame' : detectGamePhase(prevPos.fen, i);
    if (phase === 'endgame') reachedEndgame = true;

    // Pèrdua en centipeons (acotada a 400cp per jugada per a un ACPL net)
    const prevCpW = toEffectiveCpWhite(prevEvalEntry);
    const currCpW = toEffectiveCpWhite(currEvalEntry);
    const cpLossRaw = currPos.color === 'w' ? (prevCpW - currCpW) : (currCpW - prevCpW);
    const cpLoss = Math.max(0, Math.min(400, cpLossRaw));

    prevClassification = res.classification;
    accuracies[currPos.color].push(res.accuracy);
    cpLosses[currPos.color].push(cpLoss);
    phaseAcc[currPos.color][phase].push(res.accuracy);
    counts[currPos.color][res.classification] += 1;

    let timeFlag = null;
    if (currPos.clockSec !== null && currPos.clockSec < 15) {
      timeFlag = 'time_trouble';
    } else if (
      currPos.thinkSec !== null &&
      currPos.thinkSec < 2.0 &&
      ['mistake', 'blunder', 'miss'].includes(res.classification)
    ) {
      timeFlag = 'rush';
    }

    moves.push({
      ply: i,
      moveNumber: currPos.moveNumber,
      color: currPos.color,
      phase,
      san: currPos.san,
      uci: currPos.uci,
      from: currPos.from,
      to: currPos.to,
      piece: currPos.piece,
      captured: currPos.captured,
      fen: currPos.fen,
      prevFen: prevPos.fen,
      eval: res.displayEval,
      evalEntry: currEvalEntry,
      prevEvalEntry,
      cpWhite: currCpW,
      winLoss: res.winLoss,
      accuracy: res.accuracy,
      classification: res.classification,
      bestMoveUci: prevEvalEntry.bestMove,
      bestMoveFrom: prevEvalEntry.bestMove?.slice(0, 2) || null,
      bestMoveTo: prevEvalEntry.bestMove?.slice(2, 4) || null,
      bestSan: res.bestSan,
      bestLineSan: res.bestLineSan,
      nextBestMoveUci: currEvalEntry.bestMove,
      nextBestLineSan: currEvalEntry.pv?.length ? uciLineToSan(currPos.fen, currEvalEntry.pv, 5) : [],
      openingName: lastOpeningName,
      motifs: res.motifs || [],
      comment: res.comment,
      clockSec: currPos.clockSec ?? null,
      clockFormatted: currPos.clockFormatted || '',
      thinkSec: currPos.thinkSec ?? null,
      timeFlag
    });
  }

  const avg = (arr) => arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : 0;
  const avgOrNull = (arr) => arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : null;

  const resultStr = headers.Result || '*';
  const whiteScore = resultStr === '1-0' ? 1 : (resultStr === '0-1' ? 0 : (resultStr === '1/2-1/2' ? 0.5 : null));
  const blackScore = resultStr === '0-1' ? 1 : (resultStr === '1-0' ? 0 : (resultStr === '1/2-1/2' ? 0.5 : null));

  const whiteAcc = avg(accuracies.w);
  const blackAcc = avg(accuracies.b);
  const whiteAcpl = Math.round(avg(cpLosses.w));
  const blackAcpl = Math.round(avg(cpLosses.b));

  const buildPhases = (colorKey) => {
    const out = {};
    for (const p of ['opening', 'middlegame', 'endgame']) {
      const val = avgOrNull(phaseAcc[colorKey][p]);
      out[p] = {
        accuracy: val,
        moves: phaseAcc[colorKey][p].length,
        grade: gradePhaseAccuracy(val)
      };
    }
    return out;
  };

  return {
    headers,
    openingName: lastOpeningName || headers.Opening || null,
    initialFen: positions[0].fen,
    initialEval: evals[0].eval,
    initialEvalEntry: evals[0],
    initialCpWhite: toEffectiveCpWhite(evals[0]),
    moves,
    summary: {
      white: {
        name: headers.White || 'Blanques',
        elo: headers.WhiteElo || '',
        accuracy: whiteAcc,
        acpl: whiteAcpl,
        performanceRating: estimateGameRating({
          accuracy: whiteAcc,
          acpl: whiteAcpl,
          moveCount: accuracies.w.length,
          ownElo: headers.WhiteElo,
          oppElo: headers.BlackElo,
          score: whiteScore
        }),
        phases: buildPhases('w'),
        counts: counts.w
      },
      black: {
        name: headers.Black || 'Negres',
        elo: headers.BlackElo || '',
        accuracy: blackAcc,
        acpl: blackAcpl,
        performanceRating: estimateGameRating({
          accuracy: blackAcc,
          acpl: blackAcpl,
          moveCount: accuracies.b.length,
          ownElo: headers.BlackElo,
          oppElo: headers.WhiteElo,
          score: blackScore
        }),
        phases: buildPhases('b'),
        counts: counts.b
      },
      result: resultStr
    },
    hasClocks: Boolean(hasClocks),
    initialClockWhiteSec: initialClockWhiteSec ?? null,
    initialClockBlackSec: initialClockBlackSec ?? null,
    depth
  };
}

/**
 * Reconstrueix un PGN anotat complet amb capçaleres, NAGs estàndard, [%eval], [%clk] i comentaris.
 */
export function buildAnnotatedPgn(review) {
  if (!review) return '';
  const srcHeaders = review.headers || {};
  const headers = { ...srcHeaders };
  if (!headers.White && review.summary?.white?.name) headers.White = review.summary.white.name;
  if (!headers.Black && review.summary?.black?.name) headers.Black = review.summary.black.name;
  if (!headers.Result && review.summary?.result) headers.Result = review.summary.result;
  headers.Annotator = 'Chess Local Review (Stockfish 19 WASM)';

  const escapeHeader = (val) => String(val ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .trim();
  const headerLines = Object.entries(headers)
    .filter(([, val]) => val !== undefined && val !== null && String(val) !== '')
    .map(([key, val]) => `[${key} "${escapeHeader(val)}"]`);

  const moves = Array.isArray(review.moves) ? review.moves : [];
  const moveTokens = [];

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const prefix = m.color === 'w'
      ? `${m.moveNumber}. `
      : (i === 0 ? `${m.moveNumber}... ` : '');
    const nag = NAG_BY_CLASS[m.classification] || '';
    const movePart = nag ? `${prefix}${m.san} ${nag}` : `${prefix}${m.san}`;

    const commentParts = [];
    const evalTag = formatPgnEvalTag(m.evalEntry || m.eval);
    commentParts.push(`[%eval ${evalTag}]`);
    if (m.clockSec !== null && m.clockSec !== undefined && Number.isFinite(m.clockSec)) {
      const clkTag = formatPgnClockTag(m.clockSec);
      if (clkTag) commentParts.push(`[%clk ${clkTag}]`);
    }
    if (m.comment) {
      const safeComment = String(m.comment).replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
      if (safeComment) commentParts.push(safeComment);
    }

    moveTokens.push(`${movePart} {${commentParts.join(' ')}}`);
  }

  const result = review.summary?.result || headers.Result || '*';
  moveTokens.push(result);

  return `${headerLines.join('\n')}\n\n${moveTokens.join(' ')}\n`;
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
      for (let i = archives.length - 1; i >= Math.max(0, archives.length - 3); i--) {
        const archiveUrl = String(archives[i] || '');
        if (!archiveUrl.startsWith('https://api.chess.com/')) continue;
        const gRes = await fetch(archiveUrl);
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
    const archiveUrl = String(archives[i] || '');
    if (!archiveUrl.startsWith('https://api.chess.com/')) continue;
    const gRes = await fetch(archiveUrl);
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
