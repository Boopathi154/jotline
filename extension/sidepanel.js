const ACCENT_COLORS = {
  yellow: "#fdd835",
  green: "#66bb6a",
  blue: "#42a5f5",
  "#fff176": "#fdd835",
  "#a5d6a7": "#66bb6a",
  "#90caf9": "#42a5f5"
};

const listEl = document.getElementById("list");
const countEl = document.getElementById("count");
const pageTitleEl = document.getElementById("page-title");
const rescanBtn = document.getElementById("rescan-btn");
const copyMdBtn = document.getElementById("copy-md-btn");

let activeTab = null;
let activePageKey = null;
let currentItems = [];
let mountedSet = null; // null if content script is unreachable on this tab
let ignoreNextStorageChange = false;

function getPageKey(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin + url.pathname;
  } catch {
    return null;
  }
}

async function queryMountedIds(tabId, messageType = "GET_MOUNTED_IDS") {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: messageType });
    return new Set(res?.mountedIds || []);
  } catch {
    return null;
  }
}

async function refreshPanel() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab || null;
  activePageKey = tab?.url ? getPageKey(tab.url) : null;

  if (!activePageKey) {
    currentItems = [];
    mountedSet = null;
    pageTitleEl.textContent = "Open an HTTP/HTTPS webpage to use JotLine";
    countEl.textContent = "0 items";
    rescanBtn.disabled = true;
    copyMdBtn.disabled = true;
    renderEmpty("Highlights only work on regular webpages.");
    return;
  }

  pageTitleEl.textContent = tab.title || activePageKey;
  rescanBtn.disabled = false;

  const data = await chrome.storage.local.get(activePageKey);
  currentItems = data[activePageKey] || [];
  mountedSet = await queryMountedIds(tab.id, "GET_MOUNTED_IDS");

  renderList();
}

function renderEmpty(message) {
  listEl.innerHTML = "";
  const div = document.createElement("div");
  div.className = "empty";
  div.textContent = message;
  listEl.appendChild(div);
}

function renderList() {
  countEl.textContent = `${currentItems.length} ${currentItems.length === 1 ? "item" : "items"}`;
  copyMdBtn.disabled = currentItems.length === 0;

  if (!currentItems.length) {
    renderEmpty("No highlights on this page yet. Select any text on the page to start.");
    return;
  }

  listEl.innerHTML = "";

  currentItems.forEach((item) => {
    const card = document.createElement("article");
    card.className = "card";
    card.style.borderLeftColor = ACCENT_COLORS[item.color] || ACCENT_COLORS.yellow;

    const meta = document.createElement("div");
    meta.className = "card-meta";

    const badges = document.createElement("div");
    badges.className = "badges";

    const typePill = document.createElement("span");
    typePill.className = "pill";
    typePill.textContent = item.style === "underline" ? "Underline" : "Highlight";
    badges.appendChild(typePill);

    if (mountedSet && !mountedSet.has(item.id)) {
      const orphanPill = document.createElement("span");
      orphanPill.className = "pill orphan";
      orphanPill.title = "Text changed or not loaded yet—try Re-scan";
      orphanPill.textContent = "Not on page";
      badges.appendChild(orphanPill);
    }

    const delBtn = document.createElement("button");
    delBtn.className = "card-delete";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => deleteItem(item.id));

    meta.append(badges, delBtn);

    const quote = document.createElement("div");
    quote.className = "quote";
    quote.title = "Click to scroll to highlight";
    quote.textContent = item.text;
    quote.addEventListener("click", () => {
      if (!activeTab?.id) return;
      chrome.tabs
        .sendMessage(activeTab.id, { type: "SCROLL_TO_HIGHLIGHT", id: item.id })
        .catch(() => {});
    });

    const noteInput = document.createElement("textarea");
    noteInput.className = "note-input";
    noteInput.placeholder = "Jot a note...";
    noteInput.value = item.note || "";

    const status = document.createElement("div");
    status.className = "note-status";

    let saveTimer = null;
    noteInput.addEventListener("input", () => {
      status.textContent = "Saving...";
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => updateNote(item.id, noteInput.value, status), 350);
    });

    card.append(meta, quote, noteInput, status);
    listEl.appendChild(card);
  });
}

async function updateNote(id, noteText, statusEl) {
  if (!activePageKey) return;
  const data = await chrome.storage.local.get(activePageKey);
  const list = data[activePageKey] || [];
  const updated = list.map((item) =>
    item.id === id ? { ...item, note: noteText } : item
  );

  currentItems = updated;
  ignoreNextStorageChange = true;
  await chrome.storage.local.set({ [activePageKey]: updated });

  statusEl.textContent = "Saved";
  setTimeout(() => {
    if (statusEl.textContent === "Saved") statusEl.textContent = "";
  }, 1200);
}

async function deleteItem(id) {
  if (!activePageKey) return;
  const data = await chrome.storage.local.get(activePageKey);
  const updated = (data[activePageKey] || []).filter((item) => item.id !== id);

  currentItems = updated;
  ignoreNextStorageChange = true;
  await chrome.storage.local.set({ [activePageKey]: updated });

  if (activeTab?.id) {
    chrome.tabs
      .sendMessage(activeTab.id, { type: "UNWRAP_HIGHLIGHT", id })
      .catch(() => {});
  }

  renderList();
}

rescanBtn.addEventListener("click", async () => {
  if (!activeTab?.id) return;
  rescanBtn.textContent = "Scanning...";
  mountedSet = await queryMountedIds(activeTab.id, "RESCAN_HIGHLIGHTS");
  renderList();
  rescanBtn.textContent = "Done";
  setTimeout(() => {
    rescanBtn.textContent = "Re-scan page";
  }, 1000);
});

copyMdBtn.addEventListener("click", async () => {
  if (!currentItems.length || !activeTab) return;

  const title = activeTab.title || activePageKey;
  const lines = [`# ${title}`, `[Source](${activeTab.url})`, ""];

  currentItems.forEach((item) => {
    const cleanQuote = item.text.replace(/\s+/g, " ").trim();
    lines.push(`> ${cleanQuote}`);
    if (item.note && item.note.trim()) {
      lines.push("", `**Note:** ${item.note.trim()}`);
    }
    lines.push("");
  });

  await navigator.clipboard.writeText(lines.join("\n"));
  copyMdBtn.textContent = "Copied!";
  setTimeout(() => {
    copyMdBtn.textContent = "Copy Markdown";
  }, 1400);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !activePageKey || !changes[activePageKey]) return;
  if (ignoreNextStorageChange) {
    ignoreNextStorageChange = false;
    return;
  }
  refreshPanel();
});

chrome.tabs.onActivated.addListener(() => {
  refreshPanel();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (activeTab && tabId === activeTab.id && (changeInfo.status === "complete" || changeInfo.url)) {
    refreshPanel();
  }
});

refreshPanel();