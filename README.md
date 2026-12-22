# Chess Local Review

Extensió personal per a Google Chrome / Microsoft Edge (**Manifest V3**) que analitza partides **acabades** de Chess.com de manera **100% local** amb **Stockfish 19 Lite WASM** (`~1,8 MB`, sense servidors externs ni subscripcions).

## Característiques
- **100% Local i sense API keys:** El motor Stockfish 19 WASM i `chess.js` s'executen directament dins del navegador en un Web Worker.
- **Respectuós amb el Fair Play:** El lector (`content/chesscom-reader.js`) bloqueja l'anàlisi si detecta que la partida encara està en curs.
- **3 maneres d'entrar una partida:**
  1. **Pestanya actual** (llegeix una partida acabada de Chess.com).
  2. **Les meves partides** (API pública oficial `api.chess.com/pub/player/<usuari>/games/archives`).
  3. **PGN manual**.
- **Resum estil *Game Review*:** Precisió (%) per a Blanques i Negres, classificació (`Llibre`, `Millor`, `Excel·lent`, `Bona`, `Imprecisió`, `Error`, `Pifiada`), tauler SVG interactiu amb fletxa verda de millor jugada, barra d'avaluació, gràfic clicable i navegació per teclat (`←`, `→`, `Home`, `End`).

## Instal·lació (mode desenvolupador)
1. Obre `chrome://extensions` (o `edge://extensions`).
2. Activa **Developer mode** (dalt a la dreta).
3. Fes clic a **Load unpacked**.
4. Selecciona la carpeta:
   `D:\Programació\Idees_Apps\chess-local-review`
5. Fixa la icona de **Chess Local Review** a la barra d'extensions i fes-hi clic per obrir el *Side Panel*.

## Estructura
- `manifest.json` — Configuració MV3 amb `sidePanel` i CSP `'wasm-unsafe-eval'`.
- `service-worker.js` — Obertura del Side Panel i pont de missatges cap a la pestanya activa.
- `content/chesscom-reader.js` — Lector de només lectura amb protecció de Fair Play.
- `sidepanel/` — Interfície Dark Academia (`index.html`, `styles.css`, `app.js`) i motor d'anàlisi (`analyzer.js`).
- `vendor/` — `stockfish.js`, `stockfish.wasm` (Stockfish 19 Lite single-threaded) i `chess.js` 1.4.0.
- `icons/` — Icones PNG 16×16, 48×48 i 128×128.
