if (typeof importScripts === "function" && typeof JotLineAPI === "undefined") {
  try {
    importScripts("api.js");
  } catch (_) {
    // Loaded via manifest background.scripts on Firefox
  }
}

const CONTEXT_MENU_ID = "jl-highlight-selection";
const CONTEXT_MENU_KEY = "__jl_context_menu__";

if (chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((err) => console.error("Failed to set side panel behavior:", err));
}
if (!chrome.sidePanel && typeof browser !== "undefined") {
  if (browser.sidebarAction?.toggle) {
    // Firefox Desktop: toggle the docked sidebar synchronously
    browser.action.onClicked.addListener(() => {
      browser.sidebarAction.toggle();
    });
  } else {
    // Firefox for Android: no sidebar API, so attach the popup dynamically
    const enableMobilePopup = () => {
      browser.action.setPopup({ popup: "sidepanel.html" }).catch(() => {});
    };

    enableMobilePopup();
    browser.runtime.onInstalled.addListener(enableMobilePopup);
    browser.runtime.onStartup.addListener(enableMobilePopup);

    // Fallback if tapped right after cold start before onStartup finishes
    browser.action.onClicked.addListener(() => {
      enableMobilePopup();
      browser.action.openPopup().catch(() => {});
    });
  }
}

async function syncContextMenu() {
  if (!chrome.contextMenus) return;
  const data = await chrome.storage.local.get(CONTEXT_MENU_KEY);
  const enabled = data[CONTEXT_MENU_KEY] !== false; // enabled by default

  chrome.contextMenus.removeAll(() => {
    if (!enabled) return;
    chrome.contextMenus.create(
      {
        id: CONTEXT_MENU_ID,
        title: "JotLine: Highlight",
        contexts: ["selection"]
      },
      () => {
        void chrome.runtime.lastError;
      }
    );
  });
}

if (chrome.contextMenus) {
  chrome.runtime.onInstalled.addListener(syncContextMenu);
  chrome.runtime.onStartup.addListener(syncContextMenu);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[CONTEXT_MENU_KEY]) {
      syncContextMenu();
    }
  });

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== CONTEXT_MENU_ID || !tab?.id) return;
    chrome.tabs
      .sendMessage(tab.id, { type: "CONTEXT_MENU_HIGHLIGHT" })
      .catch(() => {});
  });
}

// Relay cloud sync requests from content.js
async function handleSyncMessage(message) {
  const auth = await JotLineAPI.getAuth();
  if (!auth?.token) {
    return { ok: false, skipped: true };
  }

  switch (message.type) {
    case "JL_SYNC_CREATE": {
      const data = await JotLineAPI.createHighlight(message.payload);
      return { ok: true, data };
    }
    case "JL_SYNC_UPDATE": {
      const data = await JotLineAPI.updateHighlight(message.id, message.patch);
      return { ok: true, data };
    }
    case "JL_SYNC_DELETE": {
      await JotLineAPI.deleteHighlight(message.id);
      return { ok: true };
    }
    case "JL_SYNC_FETCH_PAGE": {
      const data = await JotLineAPI.getHighlights({ pageKey: message.pageKey });
      return { ok: true, data };
    }
    default:
      return { ok: false, error: "Unknown sync action" };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message?.type?.startsWith("JL_SYNC_")) return;

  handleSyncMessage(message)
    .then((result) => sendResponse(result))
    .catch((err) => sendResponse({ ok: false, error: err.message }));

  return true; // keeps the async response channel open in Manifest V3
});