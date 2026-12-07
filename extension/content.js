(() => {
  const PAGE_KEY = window.location.origin + window.location.pathname;
  const MODE_KEY = "__jl_mode__";

  const PALETTE = {
    yellow: { swatch: "#fdd835", bg: "rgba(255, 213, 79, 0.32)", line: "#fbc02d" },
    green:  { swatch: "#66bb6a", bg: "rgba(76, 175, 80, 0.34)",  line: "#4caf50" },
    blue:   { swatch: "#42a5f5", bg: "rgba(66, 165, 245, 0.34)", line: "#42a5f5" }
  };

  const LEGACY_COLORS = {
    "#fff176": "yellow",
    "#a5d6a7": "green",
    "#90caf9": "blue"
  };

  let activeRange = null;
  let activeHighlightId = null;
  let currentStyle = "highlight";

  function resolveColor(colorKey) {
    const key = LEGACY_COLORS[colorKey] || colorKey;
    return PALETTE[key] || PALETTE.yellow;
  }

  // --- 1. Local storage helpers ---
  async function loadHighlights() {
    const data = await chrome.storage.local.get(PAGE_KEY);
    return data[PAGE_KEY] || [];
  }

  async function saveHighlights(list) {
    await chrome.storage.local.set({ [PAGE_KEY]: list });
  }

  async function loadMode() {
    const data = await chrome.storage.local.get(MODE_KEY);
    if (data[MODE_KEY] === "underline" || data[MODE_KEY] === "highlight") {
      currentStyle = data[MODE_KEY];
      updateModeButton();
    }
  }

  async function saveMode(mode) {
    await chrome.storage.local.set({ [MODE_KEY]: mode });
  }

  // --- 2. Isolated Shadow DOM toolbar ---
  const host = document.createElement("div");
  host.id = "jl-toolbar-host";
  document.documentElement.appendChild(host);

  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>
      .toolbar {
        position: fixed;
        display: none;
        align-items: center;
        gap: 6px;
        padding: 6px 8px;
        background: #1e1e24;
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 8px;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
        transform: translateX(-50%);
        z-index: 2147483647;
        font-family: system-ui, sans-serif;
      }
      .create-group {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .swatch {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        border: 2px solid rgba(255, 255, 255, 0.8);
        cursor: pointer;
        padding: 0;
      }
      .swatch:hover { transform: scale(1.12); }
      .divider {
        width: 1px;
        height: 18px;
        background: rgba(255, 255, 255, 0.2);
        margin: 0 2px;
      }
      .mode-btn {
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
      .mode-btn:hover { background: rgba(255, 255, 255, 0.2); }
      .mode-btn.is-underline {
        text-decoration: underline;
        text-decoration-thickness: 2px;
        text-underline-offset: 2px;
      }
      .delete-btn {
        background: #e53935;
        color: #fff;
        border: none;
        border-radius: 5px;
        padding: 4px 10px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .delete-btn:hover { background: #c62828; }
      .hidden { display: none; }
    </style>
    <div class="toolbar" id="toolbar">
      <div class="create-group" id="create-group">
        <div id="color-group" style="display:flex; gap:6px;"></div>
        <div class="divider"></div>
        <button class="mode-btn" id="mode-btn" title="Switch between Highlight and Underline">Highlight</button>
      </div>
      <button class="delete-btn hidden" id="delete-btn">Delete</button>
    </div>
  `;

  const toolbar = shadow.getElementById("toolbar");
  const createGroup = shadow.getElementById("create-group");
  const colorGroup = shadow.getElementById("color-group");
  const modeBtn = shadow.getElementById("mode-btn");
  const deleteBtn = shadow.getElementById("delete-btn");

  function updateModeButton() {
    const isUnderline = currentStyle === "underline";
    modeBtn.textContent = isUnderline ? "Underline" : "Highlight";
    modeBtn.classList.toggle("is-underline", isUnderline);
  }

  Object.entries(PALETTE).forEach(([colorKey, paletteItem]) => {
    const btn = document.createElement("button");
    btn.className = "swatch";
    btn.style.backgroundColor = paletteItem.swatch;
    btn.title = colorKey;
    btn.addEventListener("mousedown", (e) => e.preventDefault());
    btn.addEventListener("click", () => createHighlight(colorKey));
    colorGroup.appendChild(btn);
  });

  modeBtn.addEventListener("mousedown", (e) => e.preventDefault());
  modeBtn.addEventListener("click", () => {
    currentStyle = currentStyle === "highlight" ? "underline" : "highlight";
    updateModeButton();
    saveMode(currentStyle);
  });

  deleteBtn.addEventListener("mousedown", (e) => e.preventDefault());
  deleteBtn.addEventListener("click", () => {
    if (activeHighlightId) deleteHighlight(activeHighlightId);
  });

  function positionToolbar(rect, mode) {
    createGroup.style.display = mode === "create" ? "flex" : "none";
    deleteBtn.classList.toggle("hidden", mode !== "delete");
    toolbar.style.left = `${rect.left + rect.width / 2}px`;
    toolbar.style.top = `${Math.max(8, rect.top - 44)}px`;
    toolbar.style.display = "flex";
  }

  function hideToolbar() {
    toolbar.style.display = "none";
    activeRange = null;
    activeHighlightId = null;
  }

  // --- 3. DOM text indexing and wrapping ---
  function isIgnoredNode(node) {
    const parent = node.parentElement;
    if (!parent || parent.closest("#jl-toolbar-host")) return true;
    return /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|INPUT)$/.test(parent.tagName);
  }

  function buildTextIndex() {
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

  function wrapRange(range, id, colorKey, style = "highlight") {
    const textNodes = getTextNodesInRange(range);
    const { startContainer, startOffset, endContainer, endOffset } = range;
    const paletteItem = resolveColor(colorKey);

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
      mark.style.setProperty("color", "inherit", "important");

      if (style === "underline") {
        mark.classList.add("jl-underline");
        mark.style.setProperty("background-color", "transparent", "important");
        mark.style.setProperty("border-bottom", `2.5px solid ${paletteItem.line}`, "important");
        mark.style.setProperty("border-radius", "0", "important");
        mark.style.setProperty("padding", "0", "important");
      } else {
        mark.style.setProperty("background-color", paletteItem.bg, "important");
        mark.style.setProperty("border-bottom", "none", "important");
      }

      node.parentNode.insertBefore(mark, node);
      mark.appendChild(node);
    }
  }

  function unwrapHighlight(id) {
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
  }

  function getMountedIds() {
    const ids = new Set();
    document.querySelectorAll("mark.jl-highlight[data-jl-id]").forEach((el) => {
      ids.add(el.dataset.jlId);
    });
    return Array.from(ids);
  }

  // --- 4. Create, restore, and delete highlights ---
  async function createHighlight(colorKey) {
    if (!activeRange) return;
    const anchor = extractAnchor(activeRange);
    if (!anchor || !anchor.text.trim()) return;

    const id = crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

    const style = currentStyle;
    wrapRange(activeRange, id, colorKey, style);

    const list = await loadHighlights();
    list.push({ id, color: colorKey, style, note: "", ...anchor, createdAt: Date.now() });
    await saveHighlights(list);

    window.getSelection().removeAllRanges();
    hideToolbar();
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
    const contextualQuery = item.prefix + item.text + item.suffix;
    const contextualIdx = fullText.indexOf(contextualQuery);

    let matchStart =
      contextualIdx !== -1
        ? contextualIdx + item.prefix.length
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
    list.forEach(restoreOne);
  }

  async function deleteHighlight(id) {
    unwrapHighlight(id);
    const list = await loadHighlights();
    await saveHighlights(list.filter((item) => item.id !== id));
    hideToolbar();
  }

  // --- 5. Side Panel message handlers ---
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
    }
  });

  // --- 6. Page event listeners ---
  document.addEventListener("mouseup", (e) => {
    if (e.target.closest("#jl-toolbar-host")) return;

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString().trim()) {
      if (!e.target.closest("mark.jl-highlight")) hideToolbar();
      return;
    }

    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) return;

    activeRange = range.cloneRange();
    activeHighlightId = null;
    positionToolbar(rect, "create");
  });

  document.addEventListener("click", (e) => {
    if (e.target.closest("#jl-toolbar-host")) return;

    const mark = e.target.closest("mark.jl-highlight");
    const sel = window.getSelection();
    if (mark && (!sel || sel.isCollapsed)) {
      activeHighlightId = mark.dataset.jlId;
      activeRange = null;
      positionToolbar(mark.getBoundingClientRect(), "delete");
      return;
    }

    if (!sel || sel.isCollapsed) hideToolbar();
  });

  loadMode();
  restoreAllHighlights();
})();