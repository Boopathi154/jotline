const PALETTE_KEY = "__jl_palette__";
const PAGES_META_KEY = "__jl_pages_meta__";
const CONTEXT_MENU_KEY = "__jl_context_menu__";
const DEFAULT_PALETTE = ["#fdd835", "#66bb6a", "#42a5f5"];

const LEGACY_HEX = {
  yellow: "#fdd835",
  green: "#66bb6a",
  blue: "#42a5f5",
  "#fff176": "#fdd835",
  "#a5d6a7": "#66bb6a",
  "#90caf9": "#42a5f5"
};

const listEl = document.getElementById("list");
const countEl = document.getElementById("count");
const tabPageBtn = document.getElementById("tab-page");
const tabAllBtn = document.getElementById("tab-all");
const pageControls = document.getElementById("page-controls");
const allControls = document.getElementById("all-controls");
const pageTitleEl = document.getElementById("page-title");
const rescanBtn = document.getElementById("rescan-btn");
const copyMdBtn = document.getElementById("copy-md-btn");
const resetColorsBtn = document.getElementById("reset-colors-btn");
const contextMenuToggle = document.getElementById("context-menu-toggle");
const colorInputs = [
  document.getElementById("color-0"),
  document.getElementById("color-1"),
  document.getElementById("color-2")
];

const pageSearchInput = document.getElementById("page-search");
const styleFilterSelect = document.getElementById("style-filter");
const tagFilterSelect = document.getElementById("tag-filter");
const colorFilterDotsEl = document.getElementById("color-filter-dots");
const clearFiltersBtn = document.getElementById("clear-filters-btn");

const allSearchInput = document.getElementById("all-search");
const allTagFilterSelect = document.getElementById("all-tag-filter");

let activeView = "page"; // "page" | "all"
let palette = [...DEFAULT_PALETTE];
let activeTab = null;
let activePageKey = null;
let currentItems = [];
let mountedSet = null;
let ignorePageStorageChange = false;

// Page filter state
let pageSearch = "";
let filterStyle = "all";
let filterTag = "all";
let filterColor = "all";

// All-pages filter state
let allSearch = "";
let allTagFilter = "all";
let allPagesCache = [];

function normalizeHex(color) {
  const mapped = LEGACY_HEX[color] || color;
  return /^#[0-9a-fA-F]{6}$/.test(mapped) ? mapped.toLowerCase() : DEFAULT_PALETTE[0];
}

function normalizeTag(raw) {
  return raw
    .trim()
    .replace(/^#+/, "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "");
}

function getPageKey(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin + url.pathname;
  } catch {
    return null;
  }
}

function isPageFilterActive() {
  return Boolean(
    pageSearch.trim() ||
    filterStyle !== "all" ||
    filterTag !== "all" ||
    filterColor !== "all"
  );
}

// --- 1. Settings (palette + context menu toggle) ---
async function loadSettings() {
  const data = await chrome.storage.local.get([PALETTE_KEY, CONTEXT_MENU_KEY]);
  if (Array.isArray(data[PALETTE_KEY]) && data[PALETTE_KEY].length === 3) {
    palette = data[PALETTE_KEY].map(normalizeHex);
  } else {
    palette = [...DEFAULT_PALETTE];
  }
  colorInputs.forEach((input, idx) => {
    input.value = palette[idx];
  });
  contextMenuToggle.checked = data[CONTEXT_MENU_KEY] !== false;
}

let paletteSaveTimer = null;
colorInputs.forEach((input, idx) => {
  input.addEventListener("input", () => {
    palette[idx] = input.value.toLowerCase();
    clearTimeout(paletteSaveTimer);
    paletteSaveTimer = setTimeout(() => {
      chrome.storage.local.set({ [PALETTE_KEY]: [...palette] });
      if (activeView === "page") renderColorFilterDots();
    }, 120);
  });
});

resetColorsBtn.addEventListener("click", async () => {
  palette = [...DEFAULT_PALETTE];
  colorInputs.forEach((input, idx) => {
    input.value = palette[idx];
  });
  await chrome.storage.local.set({ [PALETTE_KEY]: [...palette] });
  if (activeView === "page") renderColorFilterDots();
});

contextMenuToggle.addEventListener("change", () => {
  chrome.storage.local.set({ [CONTEXT_MENU_KEY]: contextMenuToggle.checked });
});

// --- 2. View switching ---
function setActiveView(view) {
  activeView = view;
  tabPageBtn.classList.toggle("active", view === "page");
  tabAllBtn.classList.toggle("active", view === "all");
  pageControls.classList.toggle("hidden", view !== "page");
  allControls.classList.toggle("hidden", view !== "all");

  if (view === "all") {
    refreshAllPages();
  } else {
    refreshPagePanel();
  }
}

tabPageBtn.addEventListener("click", () => setActiveView("page"));
tabAllBtn.addEventListener("click", () => setActiveView("all"));

// --- 3. This Page view ---
async function queryMountedIds(tabId, messageType = "GET_MOUNTED_IDS") {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: messageType });
    return new Set(res?.mountedIds || []);
  } catch {
    return null;
  }
}

async function backfillPageMeta(pageKey, tab, items) {
  if (!items.length || !tab?.url) return;
  const data = await chrome.storage.local.get(PAGES_META_KEY);
  const meta = data[PAGES_META_KEY] || {};
  if (!meta[pageKey] || !meta[pageKey].title) {
    meta[pageKey] = {
      title: tab.title || pageKey,
      url: tab.url,
      updatedAt: items[items.length - 1]?.createdAt || Date.now()
    };
    await chrome.storage.local.set({ [PAGES_META_KEY]: meta });
  }
}

async function refreshPagePanel() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab || null;
  const nextPageKey = tab?.url ? getPageKey(tab.url) : null;

  if (nextPageKey !== activePageKey) {
    pageSearch = "";
    filterStyle = "all";
    filterTag = "all";
    filterColor = "all";
    pageSearchInput.value = "";
    styleFilterSelect.value = "all";
  }
  activePageKey = nextPageKey;

  if (!activePageKey) {
    currentItems = [];
    mountedSet = null;
    if (activeView === "page") {
      pageTitleEl.textContent = "Open an HTTP/HTTPS webpage to use JotLine";
      countEl.textContent = "0 items";
      rescanBtn.disabled = true;
      copyMdBtn.disabled = true;
      renderColorFilterDots();
      renderEmpty("Highlights only work on regular webpages.");
    }
    return;
  }

  const data = await chrome.storage.local.get(activePageKey);
  currentItems = data[activePageKey] || [];
  await backfillPageMeta(activePageKey, tab, currentItems);

  if (activeView !== "page") return;

  pageTitleEl.textContent = tab.title || activePageKey;
  rescanBtn.disabled = false;
  mountedSet = await queryMountedIds(tab.id, "GET_MOUNTED_IDS");

  syncPageTagDropdown();
  renderColorFilterDots();
  renderPageList();
}

function syncPageTagDropdown() {
  const tagSet = new Set();
  currentItems.forEach((item) => {
    (item.tags || []).forEach((t) => tagSet.add(t));
  });
  const tags = Array.from(tagSet).sort();

  if (filterTag !== "all" && !tagSet.has(filterTag)) {
    filterTag = "all";
  }

  tagFilterSelect.innerHTML = `<option value="all">All tags (${tags.length})</option>`;
  tags.forEach((tag) => {
    const opt = document.createElement("option");
    opt.value = tag;
    opt.textContent = `#${tag}`;
    tagFilterSelect.appendChild(opt);
  });
  tagFilterSelect.value = filterTag;
}

function renderColorFilterDots() {
  colorFilterDotsEl.innerHTML = "";

  const allBtn = document.createElement("button");
  allBtn.className = `color-all-btn${filterColor === "all" ? " active" : ""}`;
  allBtn.textContent = "All";
  allBtn.addEventListener("click", () => {
    filterColor = "all";
    renderColorFilterDots();
    renderPageList();
  });
  colorFilterDotsEl.appendChild(allBtn);

  const uniqueColors = new Set(palette.map(normalizeHex));
  currentItems.forEach((item) => uniqueColors.add(normalizeHex(item.color)));

  uniqueColors.forEach((hex) => {
    const dot = document.createElement("button");
    dot.className = `color-dot-btn${filterColor === hex ? " active" : ""}`;
    dot.style.backgroundColor = hex;
    dot.title = `Filter by ${hex}`;
    dot.addEventListener("click", () => {
      filterColor = filterColor === hex ? "all" : hex;
      renderColorFilterDots();
      renderPageList();
    });
    colorFilterDotsEl.appendChild(dot);
  });

  clearFiltersBtn.classList.toggle("hidden", !isPageFilterActive());
}

function getFilteredPageItems() {
  const q = pageSearch.trim().toLowerCase();
  return currentItems.filter((item) => {
    const itemStyle = item.style || "highlight";
    if (filterStyle !== "all" && itemStyle !== filterStyle) return false;
    if (filterColor !== "all" && normalizeHex(item.color) !== filterColor) return false;
    const itemTags = item.tags || [];
    if (filterTag !== "all" && !itemTags.includes(filterTag)) return false;
    if (q) {
      const hay = `${item.text || ""} ${item.note || ""} ${itemTags.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderEmpty(message) {
  listEl.innerHTML = "";
  const div = document.createElement("div");
  div.className = "empty";
  div.textContent = message;
  listEl.appendChild(div);
}

function renderPageList() {
  const filtered = getFilteredPageItems();
  const filtering = isPageFilterActive();

  clearFiltersBtn.classList.toggle("hidden", !filtering);
  countEl.textContent = filtering
    ? `${filtered.length} of ${currentItems.length}`
    : `${currentItems.length} ${currentItems.length === 1 ? "item" : "items"}`;

  copyMdBtn.disabled = filtered.length === 0;
  copyMdBtn.textContent = filtering ? "Copy Filtered MD" : "Copy Markdown";

  if (!currentItems.length) {
    renderEmpty("No highlights on this page yet. Select text on the page, press Alt+Q, or use right-click.");
    return;
  }

  if (!filtered.length) {
    renderEmpty("No highlights match your current filters.");
    return;
  }

  listEl.innerHTML = "";

  filtered.forEach((item) => {
    const card = document.createElement("article");
    card.className = "card";
    card.dataset.jlCardId = item.id;
    card.style.borderLeftColor = normalizeHex(item.color);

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

    // Tags section
    const tagsBox = document.createElement("div");
    tagsBox.className = "tags-box";
    renderTagChips(tagsBox, item);

    // Note section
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

    card.append(meta, quote, tagsBox, noteInput, status);
    listEl.appendChild(card);
  });
}

function renderTagChips(container, item) {
  container.innerHTML = "";
  const tags = item.tags || [];

  tags.forEach((tag) => {
    const chip = document.createElement("span");
    chip.className = "tag-chip";

    const label = document.createElement("span");
    label.className = "tag-label";
    label.textContent = `#${tag}`;
    label.title = `Filter by #${tag}`;
    label.addEventListener("click", () => {
      filterTag = filterTag === tag ? "all" : tag;
      tagFilterSelect.value = filterTag;
      renderPageList();
    });

    const removeBtn = document.createElement("button");
    removeBtn.className = "tag-remove";
    removeBtn.textContent = "×";
    removeBtn.title = `Remove #${tag}`;
    removeBtn.addEventListener("click", () => removeTagFromItem(item.id, tag, container));

    chip.append(label, removeBtn);
    container.appendChild(chip);
  });

  const tagInput = document.createElement("input");
  tagInput.type = "text";
  tagInput.className = "tag-input";
  tagInput.placeholder = "+ tag (Enter)";

  const commitTags = async () => {
    const rawParts = tagInput.value.split(",").map(normalizeTag).filter(Boolean);
    if (!rawParts.length) {
      tagInput.value = "";
      return;
    }
    tagInput.value = "";
    await addTagsToItem(item.id, rawParts, container);
  };

  tagInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commitTags();
    }
  });
  tagInput.addEventListener("blur", commitTags);

  container.appendChild(tagInput);
}

async function addTagsToItem(id, newTags, container) {
  if (!activePageKey) return;
  const data = await chrome.storage.local.get(activePageKey);
  const list = data[activePageKey] || [];
  let updatedItem = null;

  const updated = list.map((item) => {
    if (item.id !== id) return item;
    const merged = Array.from(new Set([...(item.tags || []), ...newTags]));
    updatedItem = { ...item, tags: merged };
    return updatedItem;
  });

  currentItems = updated;
  ignorePageStorageChange = true;
  await chrome.storage.local.set({ [activePageKey]: updated });

  syncPageTagDropdown();
  if (updatedItem) renderTagChips(container, updatedItem);
}

async function removeTagFromItem(id, tagToRemove, container) {
  if (!activePageKey) return;
  const data = await chrome.storage.local.get(activePageKey);
  const list = data[activePageKey] || [];
  let updatedItem = null;

  const updated = list.map((item) => {
    if (item.id !== id) return item;
    const nextTags = (item.tags || []).filter((t) => t !== tagToRemove);
    updatedItem = { ...item, tags: nextTags };
    return updatedItem;
  });

  currentItems = updated;
  ignorePageStorageChange = true;
  await chrome.storage.local.set({ [activePageKey]: updated });

  syncPageTagDropdown();
  if (filterTag !== "all") {
    renderPageList();
  } else if (updatedItem) {
    renderTagChips(container, updatedItem);
  }
}

async function updateNote(id, noteText, statusEl) {
  if (!activePageKey) return;
  const data = await chrome.storage.local.get(activePageKey);
  const list = data[activePageKey] || [];
  const updated = list.map((item) =>
    item.id === id ? { ...item, note: noteText } : item
  );

  currentItems = updated;
  ignorePageStorageChange = true;
  await chrome.storage.local.set({ [activePageKey]: updated });

  statusEl.textContent = "Saved";
  setTimeout(() => {
    if (statusEl.textContent === "Saved") statusEl.textContent = "";
  }, 1200);
}

async function deleteItem(id) {
  if (!activePageKey) return;
  const data = await chrome.storage.local.get([activePageKey, PAGES_META_KEY]);
  const updated = (data[activePageKey] || []).filter((item) => item.id !== id);
  const pagesMeta = data[PAGES_META_KEY] || {};

  if (!updated.length) {
    delete pagesMeta[activePageKey];
  }

  currentItems = updated;
  ignorePageStorageChange = true;
  await chrome.storage.local.set({
    [activePageKey]: updated,
    [PAGES_META_KEY]: pagesMeta
  });

  if (activeTab?.id) {
    chrome.tabs
      .sendMessage(activeTab.id, { type: "UNWRAP_HIGHLIGHT", id })
      .catch(() => {});
  }

  syncPageTagDropdown();
  renderColorFilterDots();
  renderPageList();
}

function focusCardInPanel(id) {
  if (activeView !== "page") {
    setActiveView("page");
  }
  if (isPageFilterActive()) {
    pageSearch = "";
    filterStyle = "all";
    filterTag = "all";
    filterColor = "all";
    pageSearchInput.value = "";
    styleFilterSelect.value = "all";
    tagFilterSelect.value = "all";
    renderColorFilterDots();
    renderPageList();
  }

  setTimeout(() => {
    const card = listEl.querySelector(`[data-jl-card-id="${id}"]`);
    if (!card) return;
    card.scrollIntoView({ behavior: "smooth", block: "center" });
    card.classList.add("is-focused");
    setTimeout(() => card.classList.remove("is-focused"), 1300);
  }, 40);
}

// Page filter event listeners
pageSearchInput.addEventListener("input", () => {
  pageSearch = pageSearchInput.value;
  renderPageList();
});

styleFilterSelect.addEventListener("change", () => {
  filterStyle = styleFilterSelect.value;
  renderPageList();
});

tagFilterSelect.addEventListener("change", () => {
  filterTag = tagFilterSelect.value;
  renderPageList();
});

clearFiltersBtn.addEventListener("click", () => {
  pageSearch = "";
  filterStyle = "all";
  filterTag = "all";
  filterColor = "all";
  pageSearchInput.value = "";
  styleFilterSelect.value = "all";
  tagFilterSelect.value = "all";
  renderColorFilterDots();
  renderPageList();
});

rescanBtn.addEventListener("click", async () => {
  if (!activeTab?.id) return;
  rescanBtn.textContent = "Scanning...";
  mountedSet = await queryMountedIds(activeTab.id, "RESCAN_HIGHLIGHTS");
  renderPageList();
  rescanBtn.textContent = "Done";
  setTimeout(() => {
    rescanBtn.textContent = "Re-scan page";
  }, 1000);
});

copyMdBtn.addEventListener("click", async () => {
  const itemsToExport = getFilteredPageItems();
  if (!itemsToExport.length || !activeTab) return;

  const title = activeTab.title || activePageKey;
  const lines = [`# ${title}`, `[Source](${activeTab.url})`, ""];

  itemsToExport.forEach((item) => {
    const cleanQuote = item.text.replace(/\s+/g, " ").trim();
    lines.push(`> ${cleanQuote}`);
    if (item.note && item.note.trim()) {
      lines.push("", `**Note:** ${item.note.trim()}`);
    }
    const tags = item.tags || [];
    if (tags.length) {
      lines.push("", tags.map((t) => `#${t}`).join(" "));
    }
    lines.push("");
  });

  await navigator.clipboard.writeText(lines.join("\n"));
  const originalLabel = copyMdBtn.textContent;
  copyMdBtn.textContent = "Copied!";
  setTimeout(() => {
    copyMdBtn.textContent = originalLabel;
  }, 1400);
});

// --- 4. All Pages library view ---
async function refreshAllPages() {
  const allData = await chrome.storage.local.get(null);
  const pagesMeta = allData[PAGES_META_KEY] || {};
  const pages = [];
  const globalTags = new Set();

  Object.entries(allData).forEach(([key, value]) => {
    if (!key.startsWith("http://") && !key.startsWith("https://")) return;
    if (!Array.isArray(value) || value.length === 0) return;

    const meta = pagesMeta[key] || {};
    const pageTags = new Set();
    let latestTs = meta.updatedAt || 0;

    value.forEach((item) => {
      if (item.createdAt && item.createdAt > latestTs) latestTs = item.createdAt;
      (item.tags || []).forEach((t) => {
        pageTags.add(t);
        globalTags.add(t);
      });
    });

    pages.push({
      pageKey: key,
      title: meta.title || key,
      url: meta.url || key,
      updatedAt: latestTs,
      items: value,
      tags: Array.from(pageTags).sort()
    });
  });

  pages.sort((a, b) => b.updatedAt - a.updatedAt);
  allPagesCache = pages;

  const sortedTags = Array.from(globalTags).sort();
  if (allTagFilter !== "all" && !globalTags.has(allTagFilter)) {
    allTagFilter = "all";
  }

  allTagFilterSelect.innerHTML = `<option value="all">All tags (${sortedTags.length})</option>`;
  sortedTags.forEach((tag) => {
    const opt = document.createElement("option");
    opt.value = tag;
    opt.textContent = `#${tag}`;
    allTagFilterSelect.appendChild(opt);
  });
  allTagFilterSelect.value = allTagFilter;

  renderAllPagesList();
}

async function openOrFocusPage(page) {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const existing = tabs.find((t) => t.url && getPageKey(t.url) === page.pageKey);
  if (existing) {
    await chrome.tabs.update(existing.id, { active: true });
  } else {
    await chrome.tabs.create({ url: page.url });
  }
  setActiveView("page");
}

async function clearEntirePage(pageKey) {
  const data = await chrome.storage.local.get(PAGES_META_KEY);
  const pagesMeta = data[PAGES_META_KEY] || {};
  delete pagesMeta[pageKey];

  await chrome.storage.local.remove(pageKey);
  await chrome.storage.local.set({ [PAGES_META_KEY]: pagesMeta });
  refreshAllPages();
}

function renderAllPagesList() {
  const q = allSearch.trim().toLowerCase();

  const filteredPages = allPagesCache.filter((page) => {
    if (allTagFilter !== "all" && !page.tags.includes(allTagFilter)) return false;
    if (!q) return true;
    if (`${page.title} ${page.url} ${page.tags.join(" ")}`.toLowerCase().includes(q)) {
      return true;
    }
    return page.items.some((item) =>
      `${item.text || ""} ${item.note || ""} ${(item.tags || []).join(" ")}`
        .toLowerCase()
        .includes(q)
    );
  });

  const totalHighlights = filteredPages.reduce((sum, p) => sum + p.items.length, 0);
  countEl.textContent = `${filteredPages.length} ${filteredPages.length === 1 ? "page" : "pages"} · ${totalHighlights} items`;

  if (!allPagesCache.length) {
    renderEmpty("No saved pages yet. Highlight text on any article to build your library.");
    return;
  }

  if (!filteredPages.length) {
    renderEmpty("No saved pages match your search.");
    return;
  }

  listEl.innerHTML = "";

  filteredPages.forEach((page) => {
    const card = document.createElement("article");
    card.className = "page-card";

    const head = document.createElement("div");
    head.className = "page-card-head";

    const titleBtn = document.createElement("button");
    titleBtn.className = "page-link";
    titleBtn.textContent = page.title;
    titleBtn.title = "Open page";
    titleBtn.addEventListener("click", () => openOrFocusPage(page));

    const delBtn = document.createElement("button");
    delBtn.className = "card-delete";
    delBtn.textContent = "Remove";
    delBtn.title = "Delete all highlights on this page";
    delBtn.addEventListener("click", () => clearEntirePage(page.pageKey));

    head.append(titleBtn, delBtn);

    const urlEl = document.createElement("div");
    urlEl.className = "page-url";
    urlEl.textContent = page.pageKey.replace(/^https?:\/\//, "");

    card.append(head, urlEl);

    // Show up to 2 matching (or latest) quote previews
    const matchingQuotes = q
      ? page.items.filter((item) =>
          `${item.text || ""} ${item.note || ""} ${(item.tags || []).join(" ")}`
            .toLowerCase()
            .includes(q)
        )
      : page.items;
    const previews = (matchingQuotes.length ? matchingQuotes : page.items).slice(0, 2);

    previews.forEach((item) => {
      const p = document.createElement("div");
      p.className = "page-preview";
      p.style.borderLeftColor = normalizeHex(item.color);
      p.textContent = item.text;
      card.appendChild(p);
    });

    const foot = document.createElement("div");
    foot.className = "page-card-foot";

    const badges = document.createElement("div");
    badges.className = "badges";

    const countPill = document.createElement("span");
    countPill.className = "pill";
    countPill.textContent = `${page.items.length} ${page.items.length === 1 ? "item" : "items"}`;
    badges.appendChild(countPill);

    page.tags.slice(0, 4).forEach((tag) => {
      const chip = document.createElement("span");
      chip.className = "tag-chip";
      chip.textContent = `#${tag}`;
      chip.style.cursor = "pointer";
      chip.addEventListener("click", () => {
        allTagFilter = allTagFilter === tag ? "all" : tag;
        allTagFilterSelect.value = allTagFilter;
        renderAllPagesList();
      });
      badges.appendChild(chip);
    });

    foot.appendChild(badges);
    card.appendChild(foot);
    listEl.appendChild(card);
  });
}

allSearchInput.addEventListener("input", () => {
  allSearch = allSearchInput.value;
  renderAllPagesList();
});

allTagFilterSelect.addEventListener("change", () => {
  allTagFilter = allTagFilterSelect.value;
  renderAllPagesList();
});

// --- 5. Extension listeners ---
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "FOCUS_HIGHLIGHT_IN_PANEL" && msg.id) {
    focusCardInPanel(msg.id);
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;

  if (changes[PALETTE_KEY]?.newValue) {
    palette = changes[PALETTE_KEY].newValue.map(normalizeHex);
    colorInputs.forEach((input, idx) => {
      input.value = palette[idx];
    });
    if (activeView === "page") renderColorFilterDots();
  }

  if (changes[CONTEXT_MENU_KEY]) {
    contextMenuToggle.checked = changes[CONTEXT_MENU_KEY].newValue !== false;
  }

  if (activeView === "all") {
    const touchedPages = Object.keys(changes).some(
      (k) => k === PAGES_META_KEY || k.startsWith("http://") || k.startsWith("https://")
    );
    if (touchedPages) refreshAllPages();
    return;
  }

  if (!activePageKey || !changes[activePageKey]) return;
  if (ignorePageStorageChange) {
    ignorePageStorageChange = false;
    return;
  }
  refreshPagePanel();
});

chrome.tabs.onActivated.addListener(() => {
  if (activeView === "page") refreshPagePanel();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (
    activeView === "page" &&
    activeTab &&
    tabId === activeTab.id &&
    (changeInfo.status === "complete" || changeInfo.url)
  ) {
    refreshPagePanel();
  }
});

loadSettings();
refreshPagePanel();