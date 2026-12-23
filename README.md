# ♟️ Chess Local Review

Extensió personal per a **Google Chrome** i **Microsoft Edge** (**Manifest V3**) que permet revisar partides **acabades** de Chess.com **100% en local**, sense subscripcions, sense API keys i sense enviar dades a servidors externs.

Funciona amb **Stockfish 19 Lite WASM** (`~1,85 MB`, single-threaded) executat directament dins d'un Web Worker al navegador.

---

## ✨ Característiques principals

- **Anàlisi 100% local:** El motor **Stockfish 19 Lite WASM** i `chess.js` v1.4.0 corren íntegrament al teu ordinador dins del *Side Panel* del navegador.
- **Respectuós amb el Fair Play:** El content script (`content/chesscom-reader.js`) **bloqueja l'anàlisi** si detecta que la partida encara està en curs. Pensat exclusivament per revisar partides ja finalitzades.
- **Estètica nativa de Chess.com:** Interfície en *dark mode* oficial (`#302e2b` / `#262421` / `#81b64c`), tauler clàssic verd i crema (`#eeeed2` / `#769656`), peces vectorials SVG clàssiques i mini-icones SVG a la barra de material capturat.
- **4 pestanyes d'entrada i gestió:**
  1. **Pestanya:** Llegeix automàticament una partida acabada oberta a Chess.com (incloent navegació SPA i peces `data-figurine` / `icon-font-chess`) i, si falla el DOM, cerca el PGN oficial via `gameId` a l'API pública.
  2. **Partides:** Consulta les últimes 12 partides acabades d'un usuari via l'API pública oficial (`api.chess.com/pub/player/<usuari>/games/archives`) amb badges de resultat (`G` / `P` / `=`) i data.
  3. **PGN:** Enganxa qualsevol PGN (inclòs suport per a `[FEN "..."]` personalitzat i comentaris `{[%clk ...]}`).
  4. **Historial:** Memòria cau local LRU (`chrome.storage.local`, fins a 15 partides) per reobrir partides ja analitzades a l'instant (`0 ms`) sense recalcular amb Stockfish.
- **Revisió completa estil *Game Review*:**
  - **Precisió (%)**, **Requadres de Performance (Elo estimat en múltiples de 50 + ACPL)** i **valoració per fases** (*Obertura · Mig joc · Final*).
  - **10 classificacions calibrades i clicables:** `Brillant (!!)`, `Gran jugada (!)`, `Millor (★)`, `Excel·lent (✓)`, `Bona (·)`, `Llibre (L)`, `Imprecisió (?!)`, `Error (?)`, `Oportunitat (×)` i `Pifiada (??)`. Clicar qualsevol xip del resum salta a la següent jugada d'aquell tipus.
  - **Coach Tàctic en català:** Detecta i explica motius reals (forquilla/atac doble, clavada, peça penjada sense defensa, captura gratuïta desaprofitada, amenaces de mat i enroc).
  - **Mode *Retry Mistakes* («🎯 Tornar a provar» / «🎯 Practicar errors»):** Amaga la fletxa i la millor línia perquè puguis trobar tu mateix la millor jugada al tauler (amb pista de casella d'origen, acceptació d'alternatives bones `≤ 2,5%`, botó de revelar i salt al següent error).
  - **Barra d'avaluació calibrada estil Chess.com:** Amplada de `28px` alineada al píxel amb el tauler, línia central del `50%`, escala expressiva `[4%..96%]` per centipeons i `0%`/`100%` només per mats, etiquetes compactes (`1.4`, `M3`, `1-0`, `0-1`, `½`, `99+`), tooltip detallat i inversió sincronitzada amb `Girar tauler`.
  - **Tauler SVG interactiu (mode *Variant en viu*):** Clica o arrossega peces per explorar variants (amb coronació, rei en escac en vermell, gir automàtic si jugues amb Negres, selector de profunditat en viu `d12`–`d18`, botó de **⏸ Pausar / ▶ Reprendre** Stockfish i botó **Provar millor jugada**).
  - **Rellotges `[%clk]` i temps pensat:** Mostra el temps restant a cada franja de jugador (en vermell si `< 15s`) i el temps pensat a cada moviment (marcant jugades precipitades en errors `< 2s`).
  - **Sons de jugada locals (Web Audio API):** Efectes suaus de tauler de fusta per a moviment, captura, escac, enroc, coronació, fi de partida i encert/error al mode *Retry*, amb botó **🔊 / 🔇** a la capçalera.
  - **Exportació:** Botó **📋 PGN anotat** (copia i descarrega `.pgn` amb `{[%eval ...] [%clk ...]}` i comentaris tàctics) i botó **↗ Copiar per a Lichess**.

---

## 🛠️ Instal·lació (mode desenvolupador)

1. Descarrega o clona aquest repositori.
2. Obre `chrome://extensions` (Chrome) o `edge://extensions` (Edge).
3. Activa **Developer mode** (a la cantonada superior dreta).
4. Fes clic a **Load unpacked** i selecciona la carpeta arrel del projecte (`chess-local-review`).
5. Fixa la icona de **Chess Local Review** a la barra d'eines del navegador i fes-hi clic per obrir el *Side Panel*.

> **Després de qualsevol actualització de codi:** prem la icona de recarregar (🔄) a `chrome://extensions` i refresca la pestanya de Chess.com (`F5`).

---

## 🎮 Ús ràpid

1. **Pestanya:** Obre qualsevol partida **acabada** a Chess.com i prem **Analitzar partida actual**.
2. **Partides:** Escriu el teu nom d'usuari de Chess.com (es desa en local) i prem **Carregar** per analitzar en 1 clic qualsevol de les teves últimes 12 partides via l'API pública oficial.
3. **PGN:** Enganxa un PGN copiat d'enlloc i prem **Analitzar PGN**.
4. **Historial:** Reobre instantàniament qualsevol partida analitzada anteriorment des de la catxé local.

Pots navegar per la partida amb els botons `|◄`, `◄`, `►`, `►|`, amb les tecles `←`, `→`, `Home`, `End` (`Esc` per sortir d'una variant, d'un repte *Retry* o cancel·lar coronació), o fent clic al **gràfic d'avaluació** i a la **taula de jugades** (la taula fa *scroll* només dins el seu marc intern sense moure la pàgina).

---

## 📊 Metodologia de classificació

L'extensió analitza cada posició amb **Stockfish 19 Lite WASM (`MultiPV = 2`, sincronitzat amb `isready`/`readyok` i filtrant bounds parcials)** i converteix cada avaluació en centipeons (perspectiva Blanques) a probabilitat esperada de victòria (`win %`, de `0` a `100`):

```text
win% = 50 + 50 × (2 / (1 + exp(-0.00368208 × cp)) - 1)
```

| Classificació | Símbol | Criteri calibrat | Color |
| :--- | :---: | :--- | :---: |
| **Brillant** | `!!` | Sacrifici real de peça verificat amb **SEE** (pèrdua neta `≤ -2`), millor jugada (`winLoss ≤ 1,5%`), no forçada i decisiva (mat únic o `gap ≥ 5%` sense estar ja guanyat de pallissa) | `#1baca6` |
| **Gran jugada** | `!` | Única jugada bona en posició crítica (`gap ≥ 18%` respecte la 2a línia, no forçada ni recaptura trivial) | `#5c8bb0` |
| **Millor** | `★` | Millor jugada UCI confirmada (`winLoss ≤ 4%`) o pèrdua `≤ 1,0%` | `#96bc4b` |
| **Excel·lent** | `✓` | Pèrdua `≤ 2,5%` | `#96bc4b` |
| **Bona** | `·` | Pèrdua `≤ 5,5%` | `#95af8a` |
| **Llibre** | `L` | Coincideix exactament amb una línia d'obertures ECO (`winLoss ≤ 8%`) | `#a88865` |
| **Imprecisió** | `?!` | Pèrdua `≤ 10,0%` | `#f7c631` |
| **Error** | `?` | Pèrdua `≤ 20,0%` | `#ffa459` |
| **Oportunitat** | `×` | Desaprofita un mat forçat o un error rival clar (`winLoss ≥ 15%`) sense quedar perdut (`≥ 38%`) | `#ff7769` |
| **Pifiada** | `??` | Pèrdua `> 20,0%` | `#fa412d` |

La precisió de cada jugada segueix la corba exponencial estàndard:

```text
accuracy = clamp(103.1668 × exp(-0.04354 × winLoss) - 3.1669, 0, 100)
```

---

## 🔧 Resolució de problemes freqüents

- **No detecta la partida actual:** Recarrega la pestanya de Chess.com (`F5`) després d'instal·lar o actualitzar l'extensió a `chrome://extensions`.
- **Surt `Bloqueig de Fair Play`:** La partida sembla en curs; l'extensió només s'activa quan la partida ja ha finalitzat.
- **No llegeix el PGN del DOM:** L'extensió intenta automàticament baixar el PGN oficial via l'API pública de Chess.com; si no el troba, fes servir la pestanya **Partides**.

---

## 📁 Estructura del projecte

```text
chess-local-review/
├── manifest.json              # Configuració Manifest V3 (sidePanel, CSP wasm-unsafe-eval)
├── service-worker.js          # Obertura del Side Panel i pont de missatges
├── content/
│   └── chesscom-reader.js     # Lector de només lectura amb protecció Fair Play
├── sidepanel/
│   ├── index.html             # Estructura del Side Panel (4 pestanyes, Retry, Variant)
│   ├── styles.css             # Tema dark mode oficial estil Chess.com
│   ├── app.js                 # UI, tauler SVG interactiu, barra d'avaluació, Retry i Variant
│   ├── analyzer.js            # Stockfish WASM, SEE, Coach Tàctic, rellotges i PGN anotat
│   ├── storage.js             # Catxé local LRU (15 partides) i Historial
│   ├── sounds.js              # Sintetitzador de sons locals (Web Audio API)
│   └── pieces.js              # 12 peces vectorials SVG clàssiques (Cburnett)
├── vendor/
│   ├── stockfish.js           # Stockfish 19 Lite single-threaded loader
│   ├── stockfish.wasm         # Binari WebAssembly (~1,85 MB)
│   └── chess.js               # chess.js v1.4.0 (ESM)
└── icons/
    ├── icon-16.png
    ├── icon-48.png
    └── icon-128.png
```

---

## ⚖️ Fair Play i privadesa

- **Només per a partides finalitzades:** No s'executa sobre partides en curs i no modifica el tauler ni injecta elements sobre el joc de Chess.com.
- **Zero telemetria:** No s'envia cap PGN, usuari ni estadística a tercers. Les úniques peticions externes són les que fa l'usuari voluntàriament a l'API pública oficial de Chess.com (`api.chess.com/pub/...`).
- **Eina personal i educativa:** Desenvolupada amb finalitat d'aprenentatge i anàlisi post-partida amb programari lliure (Stockfish i `chess.js`).

---

## 🧰 Tecnologies i llicències

- **[Stockfish 19](https://stockfishchess.org/)** (versió WASM Lite single-threaded) — GPLv3
- **[chess.js v1.4.0](https://github.com/jhlywa/chess.js)** — BSD-2-Clause
- Peces vectorials clàssiques d'estil **Cburnett** (SVG)
- Chrome Extensions **Manifest V3** (Side Panel API, Storage API, Tabs API)
