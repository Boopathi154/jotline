(() => {
  const MODE_KEY = "__jl_mode__";
  const PALETTE_KEY = "__jl_palette__";
  const LAST_COLOR_KEY = "__jl_last_color__";
  const PAGES_META_KEY = "__jl_pages_meta__";
  const ALTQ_INHERIT_KEY = "__jl_altq_inherit__";
  const ALTQ_COUNT_KEY = "__jl_altq_count__";
  const LAST_TAGS_KEY = "__jl_last_tags__";


  const DEFAULT_PALETTE = ["#fdd835", "#66bb6a", "#42a5f5"];
  const LEGACY_HEX = {
    yellow: "#fdd835",
    green: "#66bb6a",
    blue: "#42a5f5",
    "#fff176": "#fdd835",
    "#a5d6a7": "#66bb6a",
    "#90caf9": "#42a5f5"
  };

  let palette = [...DEFAULT_PALETTE];
  let currentStyle = "highlight";
  let lastColor = DEFAULT_PALETTE[0];
    let altQInheritEnabled = false;
  let altQInheritCount = 1;
  let lastTags = [];

  function clampInheritCount(val) {
    const n = parseInt(val, 10);
    return Number.isFinite(n) && n >= 1 ? Math.min(n, 20) : 1;
  }


  let toolbarMode = "create";
  let activeRange = null;
  let activeHighlightId = null;
  let activeHighlightStyle = "highlight";
  let isMutatingDom = false;
  let lastPageKey = getPageKey();
  const fetchedPageKeys = new Set();

  function getPageKey() {
    return window.location.origin + window.location.pathname;
  }

  function getPageFavicon() {
    const iconEl = document.querySelector('link[rel~="icon"], link[rel="apple-touch-icon"]');
    if (iconEl && iconEl.href) return iconEl.href;
    return `${window.location.origin}/favicon.ico`;
  }

  function isContextValid() {
    return Boolean(chrome.runtime && chrome.runtime.id);
  }

  function normalizeHex(color) {
    const mapped = LEGACY_HEX[color] || color;
    return /^#[0-9a-fA-F]{6}$/.test(mapped)
      ? mapped.toLowerCase()
      : palette[0] || DEFAULT_PALETTE[0];
  }

  function hexToRgba(hex, alpha = 0.34) {
    const clean = normalizeHex(hex).slice(1);
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  // --- 1. Local storage & background cloud sync helpers ---
  function sendCloudSync(message) {
    if (!isContextValid()) return Promise.resolve({ ok: false, skipped: true });
    return chrome.runtime.sendMessage(message).catch(() => ({ ok: false, skipped: true }));
  }

  async function loadHighlights(pageKey = getPageKey()) {
    if (!isContextValid()) return [];
    const data = await chrome.storage.local.get(pageKey);
    return data[pageKey] || [];
  }

  async function saveHighlights(list, pageKey = getPageKey()) {
    if (!isContextValid()) return;
    const metaData = await chrome.storage.local.get(PAGES_META_KEY);
    const pagesMeta = metaData[PAGES_META_KEY] || {};

    if (list.length > 0) {
      pagesMeta[pageKey] = {
        title: document.title || pageKey,
        url: window.location.href,
        favicon: pagesMeta[pageKey]?.favicon || getPageFavicon(),
        updatedAt: Date.now()
      };
    } else {
      delete pagesMeta[pageKey];
    }

    await chrome.storage.local.set({
      [pageKey]: list,
      [PAGES_META_KEY]: pagesMeta
    });
  }

  async function syncPageFromCloud(pageKey = getPageKey()) {
    if (!isContextValid() || fetchedPageKeys.has(pageKey)) return;
    fetchedPageKeys.add(pageKey);

    const res = await sendCloudSync({ type: "JL_SYNC_FETCH_PAGE", pageKey });
    if (!res?.ok || !Array.isArray(res.data) || !res.data.length) return;
    if (pageKey !== getPageKey()) return;

    const localList = await loadHighlights(pageKey);
    const mergedMap = new Map(localList.map((item) => [item.id, item]));
    let changed = false;

    res.data.forEach((h) => {
      const parsedTs = h.createdAt ? Date.parse(h.createdAt) : Date.now();
      const mapped = {
        id: h.id,
        text: h.text,
        prefix: h.prefix || "",
        suffix: h.suffix || "",
        color: normalizeHex(h.color),
        style: h.style === "underline" ? "underline" : "highlight",
        note: h.note || "",
        tags: Array.isArray(h.tags) ? h.tags : [],
        createdAt: Number.isNaN(parsedTs) ? Date.now() : parsedTs
      };

      const existing = mergedMap.get(h.id);
      if (
        !existing ||
        existing.color !== mapped.color ||
        existing.style !== mapped.style ||
        existing.note !== mapped.note ||
        JSON.stringify(existing.tags || []) !== JSON.stringify(mapped.tags)
      ) {
        mergedMap.set(h.id, mapped);
        changed = true;
      }
    });

    if (changed) {
      const mergedList = Array.from(mergedMap.values()).sort(
        (a, b) => (a.createdAt || 0) - (b.createdAt || 0)
      );
      await saveHighlights(mergedList, pageKey);
      restoreAllHighlights();
    }
  }

    async function loadPreferences() {
    if (!isContextValid()) return;
    const data = await chrome.storage.local.get([
      MODE_KEY,
      PALETTE_KEY,
      LAST_COLOR_KEY,
      ALTQ_INHERIT_KEY,
      ALTQ_COUNT_KEY,
      LAST_TAGS_KEY
    ]);
    if (Array.isArray(data[PALETTE_KEY]) && data[PALETTE_KEY].length === 3) {
      palette = data[PALETTE_KEY].map(normalizeHex);
    }
    if (data[MODE_KEY] === "underline" || data[MODE_KEY] === "highlight") {
      currentStyle = data[MODE_KEY];
    }
    if (data[LAST_COLOR_KEY]) {
      lastColor = normalizeHex(data[LAST_COLOR_KEY]);
    } else {
      lastColor = palette[0];
    }
    altQInheritEnabled = Boolean(data[ALTQ_INHERIT_KEY]);
    altQInheritCount = clampInheritCount(data[ALTQ_COUNT_KEY]);
    lastTags = Array.isArray(data[LAST_TAGS_KEY]) ? data[LAST_TAGS_KEY] : [];
    renderSwatches();
    updateModeButton();
  }

  // --- 2. Lazily mounted Shadow DOM toolbar ---
  const host = document.createElement("div");
  host.id = "jl-toolbar-host";

  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      .toolbar {
        position: fixed;
        display: none;
        flex-direction: column;
        align-items: stretch;
        gap: 0;
        padding: 6px 8px;
        background: #1e1e24;
        border: 1px solid rgba(255, 255, 255, 0.14);
        border-radius: 10px;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.38);
        transform: translateX(-50%);
        z-index: 2147483647;
        font-family: system-ui, -apple-system, sans-serif;
      }
      .toolbar-row {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .swatch-group {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .swatch {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        border: 2px solid rgba(255, 255, 255, 0.85);
        cursor: pointer;
        padding: 0;
        transition: transform 0.1s ease;
      }
      .swatch:hover { transform: scale(1.14); }
      .divider {
        width: 1px;
        height: 18px;
        background: rgba(255, 255, 255, 0.2);
        margin: 0 1px;
      }
      .mode-btn,
      .note-btn {
        background: rgba(255, 255, 255, 0.1);
        color: #f4f4f6;
        border: 1px solid rgba(255, 255, 255, 0.18);
        border-radius: 5px;
        padding: 3px 8px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
      }
      .mode-btn:hover,
      .note-btn:hover { background: rgba(255, 255, 255, 0.2); }
      .mode-btn.is-underline {
        text-decoration: underline;
        text-decoration-thickness: 2px;
        text-underline-offset: 2px;
      }
      .note-btn.active {
        background: rgba(253, 216, 53, 0.22);
        border-color: rgba(253, 216, 53, 0.65);
        color: #fff59d;
      }
      .delete-btn {
        background: #e53935;
        color: #fff;
        border: none;
        border-radius: 5px;
        padding: 4px 9px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .delete-btn:hover { background: #c62828; }
      .note-drawer {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-top: 8px;
        padding-top: 8px;
        border-top: 1px solid rgba(255, 255, 255, 0.14);
        width: 240px;
      }
      .note-input {
        width: 100%;
        box-sizing: border-box;
        resize: vertical;
        min-height: 58px;
        max-height: 160px;
        padding: 6px 8px;
        background: #141418;
        color: #f4f4f6;
        border: 1px solid rgba(255, 255, 255, 0.18);
        border-radius: 6px;
        font-family: inherit;
        font-size: 12.5px;
        line-height: 1.4;
        outline: none;
      }
      .note-input:focus { border-color: #fdd835; }
      .note-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 6px;
      }
      .note-hint {
        margin-right: auto;
        font-size: 11px;
        color: rgba(255, 255, 255, 0.5);
      }
      .note-cancel-btn,
      .note-save-btn {
        border-radius: 5px;
        padding: 4px 10px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        border: none;
      }
      .note-cancel-btn {
        background: rgba(255, 255, 255, 0.1);
        color: #d4d4d8;
      }
      .note-save-btn {
        background: #fdd835;
        color: #18181b;
      }
            .note-expand-btn {
        background: rgba(255, 255, 255, 0.08);
        color: #d4d4d8;
        border: 1px solid rgba(255, 255, 255, 0.16);
        border-radius: 5px;
        padding: 4px 8px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }
      .note-expand-btn:hover {
        background: rgba(255, 255, 255, 0.18);
        color: #ffffff;
      }
      .toolbar.is-note-expanded .note-drawer {
        width: min(520px, calc(100vw - 32px));
      }
      .toolbar.is-note-expanded .note-input {
        min-height: 240px;
        max-height: min(60vh, 460px);
        font-size: 13px;
        line-height: 1.5;
      }

      .hidden { display: none; }

      @media (pointer: coarse) {
        .toolbar {
          padding: 10px 14px;
          border-radius: 16px;
        }
        .toolbar-row { gap: 10px; }
        .swatch-group { gap: 10px; }
        .swatch {
          width: 28px;
          height: 28px;
        }
        .mode-btn,
        .note-btn,
        .delete-btn {
          padding: 6px 11px;
          font-size: 13px;
        }
        .note-drawer { width: min(86vw, 320px); }
        .note-input {
          font-size: 15px;
          min-height: 70px;
        }
                .toolbar.is-note-expanded .note-drawer {
          width: min(92vw, 460px);
        }
        .toolbar.is-note-expanded .note-input {
          min-height: 38vh;
          max-height: 55vh;
        }

        .note-hint { display: none; }
        .note-cancel-btn,
        .note-save-btn {
          padding: 6px 14px;
          font-size: 13px;
        }
      }
    </style>
    <div class="toolbar" id="toolbar">
      <div class="toolbar-row">
        <div class="swatch-group" id="color-group"></div>
        <div class="divider"></div>
        <button class="mode-btn" id="mode-btn" title="Switch between Highlight and Underline">Highlight</button>
        <button class="note-btn" id="note-btn" title="Add or edit note">Note</button>
        <div class="divider hidden" id="edit-divider"></div>
        <button class="delete-btn hidden" id="delete-btn">Delete</button>
      </div>
      <div class="note-drawer hidden" id="note-drawer">
        <textarea class="note-input" id="note-input" rows="3" placeholder="Jot a note..."></textarea>
        <div class="note-actions">
          <span class="note-hint">Ctrl+Enter to save</span>
          <button class="note-expand-btn" id="note-expand-btn" title="Expand note box">Expand</button>
          <button class="note-cancel-btn" id="note-cancel-btn">Cancel</button>
          <button class="note-save-btn" id="note-save-btn">Save</button>
        </div>
      </div>
    </div>
  `;

  const toolbar = shadow.getElementById("toolbar");
  const colorGroup = shadow.getElementById("color-group");
  const modeBtn = shadow.getElementById("mode-btn");
  const editDivider = shadow.getElementById("edit-divider");
  const deleteBtn = shadow.getElementById("delete-btn");
  const noteBtn = shadow.getElementById("note-btn");
  const noteDrawer = shadow.getElementById("note-drawer");
  const noteInput = shadow.getElementById("note-input");
  const noteSaveBtn = shadow.getElementById("note-save-btn");
  const noteCancelBtn = shadow.getElementById("note-cancel-btn");
  const noteExpandBtn = shadow.getElementById("note-expand-btn");
  let isNoteExpanded = false;

  function ensureToolbarMounted() {
    const root = document.body || document.documentElement;
    if (!root || host.isConnected) return;
    isMutatingDom = true;
    try {
      root.appendChild(host);
    } finally {
      isMutatingDom = false;
    }
  }

  function renderSwatches() {
    colorGroup.innerHTML = "";
    palette.forEach((hex) => {
      const btn = document.createElement("button");
      btn.className = "swatch";
      btn.style.backgroundColor = hex;
      btn.title = hex;
      btn.addEventListener("mousedown", (e) => e.preventDefault());
      btn.addEventListener("click", () => {
        if (toolbarMode === "edit" && activeHighlightId) {
          updateHighlight(activeHighlightId, { color: hex });
        } else {
          createHighlight(hex);
        }
      });
      colorGroup.appendChild(btn);
    });
  }

  function updateModeButton() {
    const styleToShow = toolbarMode === "edit" ? activeHighlightStyle : currentStyle;
    const isUnderline = styleToShow === "underline";
    modeBtn.textContent = isUnderline ? "Underline" : "Highlight";
    modeBtn.classList.toggle("is-underline", isUnderline);
  }

  modeBtn.addEventListener("mousedown", (e) => e.preventDefault());
  modeBtn.addEventListener("click", () => {
    if (toolbarMode === "edit" && activeHighlightId) {
      activeHighlightStyle = activeHighlightStyle === "highlight" ? "underline" : "highlight";
      updateModeButton();
      updateHighlight(activeHighlightId, { style: activeHighlightStyle });
    } else {
      currentStyle = currentStyle === "highlight" ? "underline" : "highlight";
      updateModeButton();
      if (isContextValid()) chrome.storage.local.set({ [MODE_KEY]: currentStyle });
    }
  });

  deleteBtn.addEventListener("mousedown", (e) => e.preventDefault());
  deleteBtn.addEventListener("click", () => {
    if (activeHighlightId) deleteHighlight(activeHighlightId);
  });

  function clampToolbarDesktop() {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    const margin = 8;
    const halfW = (toolbar.offsetWidth || 180) / 2;
    const toolbarH = toolbar.offsetHeight || 36;
    const curLeft = parseFloat(toolbar.style.left) || window.innerWidth / 2;
    const curTop = parseFloat(toolbar.style.top) || margin;

    const clampedX = Math.min(
      Math.max(curLeft, halfW + margin),
      Math.max(halfW + margin, window.innerWidth - halfW - margin)
    );
    const clampedY = Math.min(
      Math.max(curTop, margin),
      Math.max(margin, window.innerHeight - toolbarH - margin)
    );
    toolbar.style.left = `${clampedX}px`;
    toolbar.style.top = `${clampedY}px`;
  }

    function setNoteExpanded(expanded) {
    isNoteExpanded = expanded;
    toolbar.classList.toggle("is-note-expanded", expanded);
    noteExpandBtn.textContent = expanded ? "Shrink" : "Expand";
    noteExpandBtn.title = expanded ? "Shrink note box" : "Expand note box";
    if (!expanded) noteInput.style.height = "";
    clampToolbarDesktop();
  }

  function closeNoteDrawer() {
    setNoteExpanded(false);
    noteDrawer.classList.add("hidden");
    noteBtn.classList.remove("active");
  }


  function openNoteDrawer(initialText = "") {
    noteInput.value = initialText;
    noteDrawer.classList.remove("hidden");
    noteBtn.classList.add("active");
    clampToolbarDesktop();
    noteInput.focus();
  }

  async function saveInlineNote() {
    if (!activeHighlightId) return;
    await updateHighlight(activeHighlightId, { note: noteInput.value.trim() });
    hideToolbar();
  }

  noteBtn.addEventListener("mousedown", (e) => e.preventDefault());
  noteBtn.addEventListener("click", async () => {
    if (!noteDrawer.classList.contains("hidden")) {
      closeNoteDrawer();
      return;
    }

    if (toolbarMode === "create" && activeRange) {
      openNoteDrawer("");
      const created = await createHighlight(lastColor, { keepOpenForNote: true });
      if (!created) closeNoteDrawer();
      return;
    }

    if (toolbarMode === "edit" && activeHighlightId) {
      const targetId = activeHighlightId;
      openNoteDrawer("");
      const list = await loadHighlights();
      const item = list.find((h) => h.id === targetId);
      if (item && activeHighlightId === targetId && !noteInput.value) {
        noteInput.value = item.note || "";
      }
    }
  });

  noteSaveBtn.addEventListener("mousedown", (e) => e.preventDefault());
  noteSaveBtn.addEventListener("click", saveInlineNote);

  noteCancelBtn.addEventListener("click", closeNoteDrawer);
  noteExpandBtn.addEventListener("mousedown", (e) => e.preventDefault());
  noteExpandBtn.addEventListener("click", () => {
    setNoteExpanded(!isNoteExpanded);
    noteInput.focus();
  });

  noteInput.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      hideToolbar();
    } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      saveInlineNote();
    }
  });

  function positionToolbar(rect, mode) {
    ensureToolbarMounted();
    closeNoteDrawer();
    toolbarMode = mode;
    const isEdit = mode === "edit";
    editDivider.classList.toggle("hidden", !isEdit);
    deleteBtn.classList.toggle("hidden", !isEdit);
    updateModeButton();

    toolbar.style.visibility = "hidden";
    toolbar.style.display = "flex";

    const isTouch = window.matchMedia("(pointer: coarse)").matches;
    if (isTouch) {
      toolbar.style.left = "50%";
      toolbar.style.top = "auto";
      toolbar.style.bottom = "calc(24px + env(safe-area-inset-bottom, 0px))";
      toolbar.style.visibility = "visible";
      return;
    }

    toolbar.style.bottom = "auto";

    const margin = 8;
    const halfW = (toolbar.offsetWidth || 180) / 2;
    const toolbarH = toolbar.offsetHeight || 36;

    const rawX = rect.left + rect.width / 2;
    const clampedX = Math.min(
      Math.max(rawX, halfW + margin),
      Math.max(halfW + margin, window.innerWidth - halfW - margin)
    );

    const topY =
      rect.top - toolbarH - 8 >= margin
        ? rect.top - toolbarH - 8
        : Math.min(rect.bottom + 8, window.innerHeight - toolbarH - margin);

    toolbar.style.left = `${clampedX}px`;
    toolbar.style.top = `${Math.max(margin, topY)}px`;
    toolbar.style.visibility = "visible";
  }

  function hideToolbar() {
    closeNoteDrawer();
    noteInput.value = "";
    toolbar.style.display = "none";
    activeRange = null;
    activeHighlightId = null;
  }

  // --- 3. DOM text indexing, styling, and wrapping ---
  function isIgnoredNode(node) {
    const parent = node.parentElement;
    if (!parent || parent.closest("#jl-toolbar-host")) return true;
    return /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|INPUT)$/.test(parent.tagName);
  }

  function buildTextIndex() {
    if (!document.body) return { entries: [], fullText: "" };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const entries = [];
    let fullText = "";
    let node;
    while ((node = walker.nextNode())) {
      if (isIgnoredNode(node) || !node.nodeValue.length) continue;
      const start = fullText.length;
      fullText += node.nodeValue;
      entries.push({ node, start, end: fullText.length });
    }
    return { entries, fullText };
  }

  function getTextNodesInRange(range) {
    const nodes = [];
    if (range.commonAncestorContainer.nodeType === Node.TEXT_NODE) {
      if (!isIgnoredNode(range.commonAncestorContainer)) {
        nodes.push(range.commonAncestorContainer);
      }
      return nodes;
    }
    const walker = document.createTreeWalker(
      range.commonAncestorContainer,
      NodeFilter.SHOW_TEXT
    );
    let node;
    while ((node = walker.nextNode())) {
      if (isIgnoredNode(node) || !node.nodeValue.length) continue;
      if (!range.intersectsNode(node)) continue;
      if (node === range.endContainer && range.endOffset === 0) continue;
      if (node === range.startContainer && range.startOffset === node.length) continue;
      nodes.push(node);
    }
    return nodes;
  }

  function extractAnchor(range) {
    const textNodes = getTextNodesInRange(range);
    if (!textNodes.length) return null;

    const { entries, fullText } = buildTextIndex();
    const firstNode = textNodes[0];
    const lastNode = textNodes[textNodes.length - 1];

    const firstEntry = entries.find((e) => e.node === firstNode);
    const lastEntry = entries.find((e) => e.node === lastNode);
    if (!firstEntry || !lastEntry) return null;

    const startOffset = firstNode === range.startContainer ? range.startOffset : 0;
    const endOffset = lastNode === range.endContainer ? range.endOffset : lastNode.length;

    const globalStart = firstEntry.start + startOffset;
    const globalEnd = lastEntry.start + endOffset;

    return {
      text: fullText.slice(globalStart, globalEnd),
      prefix: fullText.slice(Math.max(0, globalStart - 30), globalStart),
      suffix: fullText.slice(globalEnd, globalEnd + 30)
    };
  }

  function applyMarkVisuals(mark, rawColor, style = "highlight") {
    const hex = normalizeHex(rawColor);
    mark.dataset.jlColor = hex;
    mark.dataset.jlStyle = style;
    mark.style.setProperty("--jl-accent", hex);
    mark.style.setProperty("color", "inherit", "important");

    if (style === "underline") {
      mark.classList.add("jl-underline");
      mark.style.setProperty("background-color", "transparent", "important");
      mark.style.setProperty("border-bottom", `2.5px solid ${hex}`, "important");
      mark.style.setProperty("border-radius", "0", "important");
      mark.style.setProperty("padding", "0", "important");
    } else {
      mark.classList.remove("jl-underline");
      mark.style.setProperty("background-color", hexToRgba(hex, 0.34), "important");
      mark.style.setProperty("border-bottom", "none", "important");
      mark.style.setProperty("border-radius", "3px", "important");
      mark.style.setProperty("padding", "0 1px", "important");
    }
  }

   function syncNoteIndicators(list) {
    isMutatingDom = true;
    try {
      document
        .querySelectorAll("mark.jl-highlight[data-jl-has-note], mark.jl-highlight[title]")
        .forEach((el) => {
          el.removeAttribute("data-jl-has-note");
          el.removeAttribute("title");
        });

      list.forEach((item) => {
        if (!item.note || !item.note.trim()) return;
        const marks = document.querySelectorAll(`mark.jl-highlight[data-jl-id="${item.id}"]`);
        if (!marks.length) return;

        const tooltip = `Note: ${item.note.trim()}`;
        marks.forEach((mark) => {
          mark.title = tooltip;
        });

        const lastMark = marks[marks.length - 1];
        lastMark.setAttribute("data-jl-has-note", "true");
      });
    } finally {
      isMutatingDom = false;
    }
  }


  function wrapRange(range, id, rawColor, style = "highlight") {
    const textNodes = getTextNodesInRange(range);
    const { startContainer, startOffset, endContainer, endOffset } = range;

    isMutatingDom = true;
    try {
      for (let node of textNodes) {
        if (node === endContainer && endOffset < node.length) {
          node.splitText(endOffset);
        }
        if (node === startContainer && startOffset > 0) {
          node = node.splitText(startOffset);
        }
        if (!node.nodeValue.trim() && node.nodeValue.includes("\n")) continue;

        const mark = document.createElement("mark");
        mark.className = "jl-highlight";
        mark.dataset.jlId = id;
        applyMarkVisuals(mark, rawColor, style);

        node.parentNode.insertBefore(mark, node);
        mark.appendChild(node);
      }
    } finally {
      isMutatingDom = false;
    }
  }

  function unwrapHighlight(id) {
    isMutatingDom = true;
    try {
      document
        .querySelectorAll(`mark.jl-highlight[data-jl-id="${id}"]`)
        .forEach((mark) => {
          const parent = mark.parentNode;
          while (mark.firstChild) {
            parent.insertBefore(mark.firstChild, mark);
          }
          mark.remove();
          parent.normalize();
        });
    } finally {
      isMutatingDom = false;
    }
  }

  function unwrapAllHighlights() {
    isMutatingDom = true;
    try {
      document.querySelectorAll("mark.jl-highlight").forEach((mark) => {
        const parent = mark.parentNode;
        while (mark.firstChild) {
          parent.insertBefore(mark.firstChild, mark);
        }
        mark.remove();
        parent.normalize();
      });
    } finally {
      isMutatingDom = false;
    }
  }

  function getMountedIds() {
    const ids = new Set();
    document.querySelectorAll("mark.jl-highlight[data-jl-id]").forEach((el) => {
      ids.add(el.dataset.jlId);
    });
    return Array.from(ids);
  }

  // --- 4. Create, update, restore, and delete highlights ---
    async function createHighlight(rawColor, { keepOpenForNote = false, inheritTags = false } = {}) {
    if (!activeRange) return false;
    const anchor = extractAnchor(activeRange);
    if (!anchor || !anchor.text.trim()) return false;

    const hex = normalizeHex(rawColor);
    const style = currentStyle;
    const pageKey = getPageKey();
    lastColor = hex;
    if (isContextValid()) chrome.storage.local.set({ [LAST_COLOR_KEY]: hex });

    const id = crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

    wrapRange(activeRange, id, hex, style);

    if (keepOpenForNote) {
      activeRange = null;
      activeHighlightId = id;
      activeHighlightStyle = style;
      toolbarMode = "edit";
      editDivider.classList.remove("hidden");
      deleteBtn.classList.remove("hidden");
      updateModeButton();
    }

    const list = await loadHighlights(pageKey);
    let initialTags = [];
    if (inheritTags && altQInheritEnabled) {
      const prevItem = list.length ? list[list.length - 1] : null;
      const sourceTags = prevItem
        ? (Array.isArray(prevItem.tags) ? prevItem.tags : [])
        : lastTags;
      initialTags = sourceTags.slice(0, altQInheritCount);
    }

    list.push({
      id,
      color: hex,
      style,
      note: "",
      tags: initialTags,
      ...anchor,
      createdAt: Date.now()
    });
    await saveHighlights(list, pageKey);

    if (initialTags.length && isContextValid()) {
      lastTags = [...initialTags];
      chrome.storage.local.set({ [LAST_TAGS_KEY]: lastTags });
    }

    if (!keepOpenForNote) {
      window.getSelection().removeAllRanges();
      hideToolbar();
    }

    sendCloudSync({
      type: "JL_SYNC_CREATE",
      payload: {
        id,
        pageKey,
        url: window.location.href,
        title: document.title || pageKey,
        faviconUrl: getPageFavicon(),
        text: anchor.text,
        prefix: anchor.prefix,
        suffix: anchor.suffix,
        color: hex,
        style,
        note: "",
        tags: initialTags
      }
    });

    return true;
  }

  async function updateHighlight(id, changes) {
    const normalizedChanges = {
      ...changes,
      ...(changes.color ? { color: normalizeHex(changes.color) } : {})
    };

    const list = await loadHighlights();
    let updatedItem = null;
    const updatedList = list.map((item) => {
      if (item.id !== id) return item;
      updatedItem = { ...item, ...normalizedChanges };
      return updatedItem;
    });

    if (!updatedItem) return;

    isMutatingDom = true;
    try {
      document
        .querySelectorAll(`mark.jl-highlight[data-jl-id="${id}"]`)
        .forEach((mark) => {
          applyMarkVisuals(mark, updatedItem.color, updatedItem.style || "highlight");
        });
    } finally {
      isMutatingDom = false;
    }

    if (normalizedChanges.color) {
      lastColor = normalizedChanges.color;
      if (isContextValid()) chrome.storage.local.set({ [LAST_COLOR_KEY]: lastColor });
    }

    syncNoteIndicators(updatedList);
    await saveHighlights(updatedList);

    sendCloudSync({
      type: "JL_SYNC_UPDATE",
      id,
      patch: normalizedChanges
    });
  }

  function findDomPosition(entries, targetOffset, isEnd) {
    for (const entry of entries) {
      const match = isEnd
        ? targetOffset > entry.start && targetOffset <= entry.end
        : targetOffset >= entry.start && targetOffset < entry.end;
      if (match) {
        return { node: entry.node, offset: targetOffset - entry.start };
      }
    }
    return null;
  }

  function restoreOne(item) {
    if (document.querySelector(`mark.jl-highlight[data-jl-id="${item.id}"]`)) {
      return;
    }

    const { entries, fullText } = buildTextIndex();
    const contextualQuery = (item.prefix || "") + item.text + (item.suffix || "");
    const contextualIdx = fullText.indexOf(contextualQuery);

    let matchStart =
      contextualIdx !== -1
        ? contextualIdx + (item.prefix || "").length
        : fullText.indexOf(item.text);

    if (matchStart === -1) return;

    const startPos = findDomPosition(entries, matchStart, false);
    const endPos = findDomPosition(entries, matchStart + item.text.length, true);
    if (!startPos || !endPos) return;

    const range = document.createRange();
    range.setStart(startPos.node, startPos.offset);
    range.setEnd(endPos.node, endPos.offset);
    wrapRange(range, item.id, item.color, item.style || "highlight");
  }

  async function restoreAllHighlights() {
    const list = await loadHighlights();
    if (!list.length) return;
    list.forEach(restoreOne);
    syncNoteIndicators(list);
  }

  async function deleteHighlight(id) {
    unwrapHighlight(id);
    const list = await loadHighlights();
    await saveHighlights(list.filter((item) => item.id !== id));
    hideToolbar();

    sendCloudSync({
      type: "JL_SYNC_DELETE",
      id
    });
  }

  // --- 5. Messaging & live storage sync ---
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "GET_MOUNTED_IDS") {
      sendResponse({ mountedIds: getMountedIds() });
      return;
    }

    if (msg.type === "RESCAN_HIGHLIGHTS") {
      restoreAllHighlights().then(() => {
        sendResponse({ mountedIds: getMountedIds() });
      });
      return true;
    }

    if (msg.type === "SCROLL_TO_HIGHLIGHT") {
      const marks = document.querySelectorAll(`mark.jl-highlight[data-jl-id="${msg.id}"]`);
      if (!marks.length) {
        sendResponse({ found: false });
        return;
      }
      marks[0].scrollIntoView({ behavior: "smooth", block: "center" });
      marks.forEach((m) => m.style.setProperty("outline", "2px solid #ffffff", "important"));
      setTimeout(() => {
        marks.forEach((m) => m.style.removeProperty("outline"));
      }, 900);
      sendResponse({ found: true });
      return;
    }

    if (msg.type === "UNWRAP_HIGHLIGHT") {
      unwrapHighlight(msg.id);
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === "UNWRAP_ALL_HIGHLIGHTS") {
      unwrapAllHighlights();
      hideToolbar();
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === "CONTEXT_MENU_HIGHLIGHT") {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim()) {
        activeRange = sel.getRangeAt(0).cloneRange();
        activeHighlightId = null;
        createHighlight(lastColor).then(() => sendResponse({ ok: true }));
        return true;
      }
      sendResponse({ ok: false });
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[PALETTE_KEY]?.newValue) {
      palette = changes[PALETTE_KEY].newValue.map(normalizeHex);
      renderSwatches();
    }
    if (changes[MODE_KEY]?.newValue) {
      currentStyle = changes[MODE_KEY].newValue;
      updateModeButton();
    }
    if (changes[LAST_COLOR_KEY]?.newValue) {
      lastColor = normalizeHex(changes[LAST_COLOR_KEY].newValue);
    }
        if (changes[ALTQ_INHERIT_KEY] !== undefined) {
      altQInheritEnabled = Boolean(changes[ALTQ_INHERIT_KEY].newValue);
    }
    if (changes[ALTQ_COUNT_KEY] !== undefined) {
      altQInheritCount = clampInheritCount(changes[ALTQ_COUNT_KEY].newValue);
    }
    if (Array.isArray(changes[LAST_TAGS_KEY]?.newValue)) {
      lastTags = changes[LAST_TAGS_KEY].newValue;
    }

    const key = getPageKey();
    if (changes[key]?.newValue) {
      syncNoteIndicators(changes[key].newValue);
    }
    
  });

  // --- 6. Page interaction listeners ---
  document.addEventListener(
    "mouseup",
    (e) => {
      if (e.target === host || e.target?.closest?.("#jl-toolbar-host")) return;

      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.toString().trim()) {
        if (!e.target?.closest?.("mark.jl-highlight")) hideToolbar();
        return;
      }

      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (!rect.width && !rect.height) return;

      activeRange = range.cloneRange();
      activeHighlightId = null;
      positionToolbar(rect, "create");
    },
    true
  );

  document.addEventListener(
    "click",
    (e) => {
      if (e.target === host || e.target?.closest?.("#jl-toolbar-host")) return;

      const mark = e.target?.closest?.("mark.jl-highlight");
      const sel = window.getSelection();
      if (mark && (!sel || sel.isCollapsed)) {
        activeHighlightId = mark.dataset.jlId;
        activeHighlightStyle = mark.dataset.jlStyle || "highlight";
        activeRange = null;
        positionToolbar(mark.getBoundingClientRect(), "edit");

        if (isContextValid()) {
          chrome.runtime
            .sendMessage({ type: "FOCUS_HIGHLIGHT_IN_PANEL", id: activeHighlightId })
            .catch(() => {});
        }
        return;
      }

      if (!sel || sel.isCollapsed) hideToolbar();
    },
    true
  );

  document.addEventListener(
    "keydown",
    (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.code !== "KeyQ") return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable) {
        return;
      }

      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.toString().trim()) return;

      e.preventDefault();
      e.stopPropagation();
      activeRange = sel.getRangeAt(0).cloneRange();
      activeHighlightId = null;
      createHighlight(lastColor, { inheritTags: true });

    },
    true
  );

  let touchTimer = null;
  document.addEventListener(
    "touchend",
    (e) => {
      if (e.target === host || e.target?.closest?.("#jl-toolbar-host")) return;
      if (e.target?.closest?.("mark.jl-highlight")) return;

      clearTimeout(touchTimer);
      touchTimer = setTimeout(() => {
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || !sel.toString().trim()) return;

        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (!rect.width && !rect.height) return;

        activeRange = range.cloneRange();
        activeHighlightId = null;
        positionToolbar(rect, "create");
      }, 250);
    },
    true
  );

  let selectionTimer = null;
  document.addEventListener("selectionchange", () => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    if (isMutatingDom || activeHighlightId || !noteDrawer.classList.contains("hidden")) return;

    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(() => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.toString().trim()) return;

      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (!rect.width && !rect.height) return;

      activeRange = range.cloneRange();
      activeHighlightId = null;
      positionToolbar(rect, "create");
    }, 200);
  });

  // --- 7. Auto-restore for lazy-loaded pages and SPA route changes ---
  let restoreTimer = null;
  function scheduleRestore() {
    clearTimeout(restoreTimer);
    restoreTimer = setTimeout(() => {
      const currentKey = getPageKey();
      if (currentKey !== lastPageKey) {
        lastPageKey = currentKey;
        hideToolbar();
        syncPageFromCloud(currentKey);
      }
      restoreAllHighlights();
    }, 450);
  }

  function startObserver() {
    if (!document.body) return;
    const observer = new MutationObserver((mutations) => {
      if (isMutatingDom) return;
      const hasAddedNodes = mutations.some(
        (m) => m.addedNodes.length > 0 && m.target !== host
      );
      if (hasAddedNodes) scheduleRestore();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  window.addEventListener("popstate", scheduleRestore);
  window.addEventListener("hashchange", scheduleRestore);

  loadPreferences().then(() => {
    setTimeout(() => {
      restoreAllHighlights();
      syncPageFromCloud();
      startObserver();
    }, 300);
  });
})();