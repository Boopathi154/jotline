const CONTEXT_MENU_ID = "jl-highlight-selection";
const CONTEXT_MENU_KEY = "__jl_context_menu__";

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err) => console.error("Failed to set side panel behavior:", err));

async function syncContextMenu() {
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