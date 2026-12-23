// Service worker MV3 per a Chess Local Review
// Obre el Side Panel en fer clic a la icona de l'extensió.
// Nota: chrome.sidePanel.setPanelBehavior fa servir 'openPanelOnActionClick'.

chrome.runtime.onInstalled.addListener(async () => {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (err) {
    console.warn('[Chess Local Review] Error configurant sidePanel:', err);
  }
});

// També s'executa en arrencar el service worker per garantir el comportament
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(() => {});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'GET_ACTIVE_CHESS_GAME') {
    // Només acceptem peticions des de pàgines internes de l'extensió (Side Panel), no des de content scripts
    if (sender?.tab) {
      sendResponse({ ok: false, reason: 'unauthorized_sender' });
      return false;
    }
    (async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id || !tab.url?.startsWith('https://www.chess.com/')) {
          sendResponse({ ok: false, reason: 'not_chess_com', url: tab?.url || '' });
          return;
        }
        try {
          const result = await chrome.tabs.sendMessage(tab.id, { type: 'READ_CHESSCOM_GAME' });
          sendResponse({ ok: true, tabUrl: tab.url, ...result });
        } catch {
          // El content script pot no estar injectat encara si la pestanya era oberta d'abans
          sendResponse({ ok: false, reason: 'content_script_missing', tabUrl: tab.url });
        }
      } catch (err) {
        sendResponse({ ok: false, reason: 'error', error: String(err) });
      }
    })();
    return true;
  }
  return false;
});
