// Content script de només lectura per a Chess.com
// Regla de Fair Play: NOMÉS retorna dades si la partida ha acabat (o estem a /analysis).
// Mai interfereix amb partides en curs ni modifica el DOM del tauler.

(() => {
  if (window.__chessLocalReviewLoaded) return;
  window.__chessLocalReviewLoaded = true;

  function extractGameId(urlStr) {
    try {
      const url = new URL(urlStr);
      const match = url.pathname.match(/\/(?:game\/(?:live|daily)|live\/game|daily\/game)\/(\d+)/i);
      if (match) return { id: match[1], kind: url.pathname.includes('daily') ? 'daily' : 'live' };
      const generic = url.pathname.match(/\/game\/(\d+)/i);
      if (generic) return { id: generic[1], kind: 'live' };
      return null;
    } catch {
      return null;
    }
  }

  function detectIsGameFinished() {
    const path = location.pathname;
    if (path.startsWith('/analysis')) return true;

    // 1. Primer, seguretat absoluta de Fair Play: si el botó de rendir-se/taules és visible i actiu -> EN CURS!
    const liveButtons = document.querySelectorAll(
      '[aria-label*="Resign" i], [aria-label*="Abandonar" i], [aria-label*="Rendirse" i], [data-cy="resign-button"], .resign-button-component'
    );
    for (const btn of liveButtons) {
      if (btn.offsetParent !== null && !btn.disabled) return false;
    }

    // 2. Indicadors positius de partida acabada al DOM de Chess.com (fins i tot amb el modal tancat)
    const gameOverSelectors = [
      '.game-over-modal-content',
      '.game-over-header-component',
      '.game-over-buttons-component',
      '.game-review-buttons-component',
      '.game-review-buttons-review',
      '[data-cy="game-over-modal"]',
      'a[href*="/analysis/game/"]',
      '.live-game-over-message',
      '.result-message',
      '[data-cy="new-game-index-play"]'
    ];
    for (const sel of gameOverSelectors) {
      if (document.querySelector(sel)) return true;
    }

    // 3. Buscar text explícit de resultat a la llista de jugades o a la capçalera
    const moveList = document.querySelector('wc-simple-move-list, .move-list, .move-list-wrapper-component, [data-cy="move-list"]');
    if (moveList) {
      const text = (moveList.textContent || '').trim();
      if (/(?:^|\s)(1-0|0-1|1\/2-1\/2)(?:\s|$)/.test(text)) {
        return true;
      }
    }

    // Per seguretat de Fair Play, davant el dubte considerem que no s'ha verificat el final
    return false;
  }

  function extractPgnFromDom() {
    // 1. Si hi ha un textarea/input amb PGN visible (p. ex. modal de compartir)
    const textareas = document.querySelectorAll('textarea');
    for (const ta of textareas) {
      const val = (ta.value || '').trim();
      if (val.includes('[Event ') || (val.includes('1.') && /\b(1-0|0-1|1\/2-1\/2)\b/.test(val))) {
        return val;
      }
    }

    // 2. Extreure metadades de jugadors si existeixen
    const playerNodes = document.querySelectorAll('.user-username-component, [data-test-element="user-tagline-username"]');
    const usernames = [];
    for (const node of playerNodes) {
      const name = (node.textContent || '').trim();
      if (name && !usernames.includes(name)) usernames.push(name);
    }

    return { usernames };
  }

  const FIGURINE_CLASS_MAP = {
    knight: 'N',
    bishop: 'B',
    rook: 'R',
    queen: 'Q',
    king: 'K'
  };

  function getNodeFigurine(el) {
    // 1. Atribut directe data-figurine (Chess.com modern)
    const figEl = el.matches?.('[data-figurine]') ? el : el.querySelector?.('[data-figurine]');
    if (figEl) {
      const f = (figEl.getAttribute('data-figurine') || '').trim().toUpperCase();
      if (/^[NBRQK]$/.test(f)) return f;
    }

    // 2. Classe CSS icon-font-chess / figurine (ex: "knight-white")
    const iconEl = el.querySelector?.('[class*="icon-font-chess"], [class*="figurine"]');
    if (iconEl) {
      const cls = (iconEl.className || '').toLowerCase();
      for (const [pieceName, letter] of Object.entries(FIGURINE_CLASS_MAP)) {
        if (cls.includes(pieceName)) return letter;
      }
    }

    // 3. Símbol Unicode de peça dins del text
    const txt = el.textContent || '';
    const unicodeMap = { '♘': 'N', '♞': 'N', '♗': 'B', '♝': 'B', '♖': 'R', '♜': 'R', '♕': 'Q', '♛': 'Q', '♔': 'K', '♚': 'K' };
    for (const [sym, letter] of Object.entries(unicodeMap)) {
      if (txt.includes(sym)) return letter;
    }
    return '';
  }

  function cleanMoveToken(el) {
    // Eliminem possibles textos ocults de rellotge o anotacions secundàries
    let raw = '';
    const textParts = [];
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        textParts.push(node.textContent);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const cls = (node.className || '').toString().toLowerCase();
        if (cls.includes('clock') || cls.includes('time') || cls.includes('eval') || cls.includes('timestamp')) {
          continue;
        }
        // Si és una icona de figurine, no hi ha text útil però ja la capturem a getNodeFigurine
        if (cls.includes('icon-font-chess') || node.hasAttribute?.('data-figurine')) {
          continue;
        }
        textParts.push(node.textContent);
      }
    }
    raw = textParts.join('').replace(/\s+/g, '').trim();

    // Neteja de símbols Unicode de peces, números de jugada enganxats i anotacions ?!/!
    raw = raw.replace(/[♘♞♗♝♖♜♕♛♔♚♙♟]/g, '');
    raw = raw.replace(/^\d+\.+/, '');
    raw = raw.replace(/[!?]+$/g, '');
    raw = raw.replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O');

    if (!raw || raw === '1-0' || raw === '0-1' || raw === '1/2-1/2') return '';

    const fig = getNodeFigurine(el);
    // Afegim la lletra de peça si no hi és ja i no és un enroc
    if (fig && !raw.startsWith('O-O') && !/^[NBRQK]/.test(raw)) {
      raw = fig + raw;
    }

    // Validació bàsica de forma SAN (si no sembla una jugada d'escacs, la descartem)
    if (!/^(O-O(-O)?|[NBRQK]?[a-h]?[1-8]?x?[a-h][1-8](=[NBRQ])?[+#]?)$/.test(raw)) {
      return '';
    }
    return raw;
  }

  function extractSimpleMoves() {
    // Prioritzem selectors precisos que no dupliquen jugades ni inclouen variacions
    const selectorCandidates = [
      'wc-simple-move-list [data-node]',
      'wc-simple-move-list .node.white-move, wc-simple-move-list .node.black-move',
      '.move-list .node.white-move, .move-list .node.black-move',
      '.vertical-move-list .node.white-move, .vertical-move-list .node.black-move',
      'wc-simple-move-list .node',
      '.move-list .node',
      '.vertical-move-list .node'
    ];

    let moveEls = [];
    for (const sel of selectorCandidates) {
      const found = Array.from(document.querySelectorAll(sel));
      if (found.length >= 2) {
        moveEls = found;
        break;
      }
    }

    const tokens = [];
    for (const el of moveEls) {
      const san = cleanMoveToken(el);
      if (san) tokens.push(san);
    }
    return tokens;
  }

  function extractResultText() {
    const moveList = document.querySelector('wc-simple-move-list, .move-list, [data-cy="move-list"]');
    const text = (moveList?.textContent || '');
    const m = text.match(/\b(1-0|0-1|1\/2-1\/2)\b/);
    return m ? m[1] : '*';
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== 'READ_CHESSCOM_GAME') return false;

    const url = location.href;
    const gameInfo = extractGameId(url);
    const isFinished = detectIsGameFinished();
    const domData = extractPgnFromDom();
    const pgnFromTextarea = typeof domData === 'string' ? domData : null;
    const usernames = typeof domData === 'object' && domData?.usernames ? domData.usernames : [];

    // Si està en curs, no retornem jugades ni PGN per respectar el Fair Play
    if (!isFinished) {
      sendResponse({
        url,
        gameId: gameInfo?.id || null,
        gameKind: gameInfo?.kind || null,
        isFinished: false,
        fairPlayBlocked: true,
        usernames
      });
      return true;
    }

    let pgn = pgnFromTextarea;
    if (!pgn) {
      const moves = extractSimpleMoves();
      const result = extractResultText();
      if (moves.length >= 2) {
        const lines = [];
        for (let i = 0; i < moves.length; i += 2) {
          const num = Math.floor(i / 2) + 1;
          const w = moves[i] || '';
          const b = moves[i + 1] || '';
          lines.push(b ? `${num}. ${w} ${b}` : `${num}. ${w}`);
        }
        pgn = lines.join(' ') + (result !== '*' ? ` ${result}` : '');
      }
    }

    sendResponse({
      url,
      gameId: gameInfo?.id || null,
      gameKind: gameInfo?.kind || null,
      isFinished: true,
      fairPlayBlocked: false,
      pgn: pgn || null,
      usernames
    });
    return true;
  });
})();
