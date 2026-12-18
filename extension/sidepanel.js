const PALETTE_KEY = "__jl_palette__";
const PAGES_META_KEY = "__jl_pages_meta__";
const CONTEXT_MENU_KEY = "__jl_context_menu__";
const AUTH_STORAGE_KEY = "jotline_auth";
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

const listEl = document.getElementById("list");
const countEl = document.getElementById("count");
const cloudPill = document.getElementById("cloud-pill");
const cloudPillLabel = document.getElementById("cloud-pill-label");
const settingsBtn = document.getElementById("settings-btn");
const settingsBox = document.getElementById("settings-box");

const authSignedOutEl = document.getElementById("auth-signed-out");
const authSignedInEl = document.getElementById("auth-signed-in");
const authEmailInput = document.getElementById("auth-email");
const authPasswordInput = document.getElementById("auth-password");
const loginBtn = document.getElementById("login-btn");
const registerBtn = document.getElementById("register-btn");
const authUserEmailEl = document.getElementById("auth-user-email");
const syncNowBtn = document.getElementById("sync-now-btn");
const logoutBtn = document.getElementById("logout-btn");
const authStatusEl = document.getElementById("auth-status");
const authLoginView = document.getElementById("auth-login-view");
const authResetView = document.getElementById("auth-reset-view");
const forgotPasswordBtn = document.getElementById("forgot-password-btn");
const resetEmailInput = document.getElementById("reset-email");
const resetStepRequest = document.getElementById("reset-step-request");
const sendCodeBtn = document.getElementById("send-code-btn");
const resetStepVerify = document.getElementById("reset-step-verify");
const resetCodeInput = document.getElementById("reset-code");
const resetNewPasswordInput = document.getElementById("reset-new-password");
const confirmResetBtn = document.getElementById("confirm-reset-btn");
const resendCodeBtn = document.getElementById("resend-code-btn");
const haveCodeBtn = document.getElementById("have-code-btn");
const resetBackBtn = document.getElementById("reset-back-btn");

const tabPageBtn = document.getElementById("tab-page");
const tabAllBtn = document.getElementById("tab-all");
const pageControls = document.getElementById("page-controls");
const allControls = document.getElementById("all-controls");
const pageTitleEl = document.getElementById("page-title");
const rescanBtn = document.getElementById("rescan-btn");
const copyMdBtn = document.getElementById("copy-md-btn");
const resetColorsBtn = document.getElementById("reset-colors-btn");
const contextMenuToggle = document.getElementById("context-menu-toggle");
const exportJsonBtn = document.getElementById("export-json-btn");
const importJsonBtn = document.getElementById("import-json-btn");
const importFileInput = document.getElementById("import-file-input");
const backupStatusEl = document.getElementById("backup-status");

const colorInputs = [
  document.getElementById("color-0"),
  document.getElementById("color-1"),
  document.getElementById("color-2")
];

const pageSearchInput = document.getElementById("page-search");
const styleFilterSelect = document.getElementById("style-filter");
const colorFilterDotsEl = document.getElementById("color-filter-dots");
const clearFiltersBtn = document.getElementById("clear-filters-btn");

const allSearchInput = document.getElementById("all-search");

const altqInheritToggle = document.getElementById("altq-inherit-toggle");
const altqCountRow = document.getElementById("altq-count-row");
const altqCountInput = document.getElementById("altq-count-input");

const tagFilterComboEl = document.getElementById("tag-filter-combo");
const allTagFilterComboEl = document.getElementById("all-tag-filter-combo");

const noteEditorModal = document.getElementById("note-editor-modal");
const noteModalQuote = document.getElementById("note-modal-quote");
const noteModalTextarea = document.getElementById("note-modal-textarea");
const noteModalStatus = document.getElementById("note-modal-status");
const noteModalCloseBtn = document.getElementById("note-modal-close");

let activeView = "page"; // "page" | "all"
let palette = [...DEFAULT_PALETTE];
let activeTab = null;
let activePageKey = null;
let currentItems = [];
let mountedSet = null;
let ignorePageStorageChange = false;
let isSyncingStorage = false;

let currentAuth = null;
let cloudOnline = false;

let pageSearch = "";
let filterStyle = "all";
let filterTag = "all";
let filterColor = "all";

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

function clampInheritCount(val) {
  const n = parseInt(val, 10);
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 20) : 1;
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

function getFallbackFaviconUrl(pageKey) {
  try {
    return `${new URL(pageKey).origin}/favicon.ico`;
  } catch {
    return "";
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

// --- Searchable tag dropdowns ---
function createSearchableTagDropdown(container, onChange) {
  container.innerHTML = "";

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "tag-combo-trigger";

  const labelEl = document.createElement("span");
  labelEl.className = "tag-combo-label";
  labelEl.textContent = "All tags (0)";

  const arrowEl = document.createElement("span");
  arrowEl.className = "tag-combo-arrow";
  arrowEl.textContent = "▾";

  trigger.append(labelEl, arrowEl);

  const menu = document.createElement("div");
  menu.className = "tag-combo-menu hidden";

  const searchInput = document.createElement("input");
  searchInput.type = "text";
  searchInput.className = "tag-combo-search";
  searchInput.placeholder = "Type to filter tags...";
  searchInput.autocomplete = "off";

  const listWrap = document.createElement("div");
  listWrap.className = "tag-combo-list";

  menu.append(searchInput, listWrap);
  container.append(trigger, menu);

  let allTags = [];
  let selectedValue = "all";
  let visibleOptions = [];
  let highlightedIdx = -1;

  function updateLabel() {
    labelEl.textContent =
      selectedValue === "all" ? `All tags (${allTags.length})` : `#${selectedValue}`;
  }

  function close() {
    menu.classList.add("hidden");
    trigger.classList.remove("is-open");
  }

  function selectOption(val) {
    selectedValue = val;
    updateLabel();
    close();
    onChange(val);
  }

  function renderOptions() {
    const q = searchInput.value.trim().replace(/^#+/, "").toLowerCase();
    visibleOptions = [];

    if (!q || "all tags".includes(q)) {
      visibleOptions.push({ value: "all", label: `All tags (${allTags.length})` });
    }
    allTags.forEach((tag) => {
      if (!q || tag.toLowerCase().includes(q)) {
        visibleOptions.push({ value: tag, label: `#${tag}` });
      }
    });

    listWrap.innerHTML = "";
    highlightedIdx = visibleOptions.length ? 0 : -1;

    if (!visibleOptions.length) {
      const empty = document.createElement("div");
      empty.className = "tag-combo-empty";
      empty.textContent = "No matching tags";
      listWrap.appendChild(empty);
      return;
    }

    visibleOptions.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tag-combo-option";
      if (opt.value === selectedValue) btn.classList.add("is-selected");
      if (idx === highlightedIdx) btn.classList.add("is-highlighted");
      btn.textContent = opt.label;
      btn.addEventListener("click", () => selectOption(opt.value));
      listWrap.appendChild(btn);
    });
  }

  function updateHighlight(nextIdx) {
    const btns = listWrap.querySelectorAll(".tag-combo-option");
    if (!btns.length) return;
    highlightedIdx = (nextIdx + btns.length) % btns.length;
    btns.forEach((b, i) => b.classList.toggle("is-highlighted", i === highlightedIdx));
    btns[highlightedIdx]?.scrollIntoView({ block: "nearest" });
  }

  function open() {
    searchInput.value = "";
    renderOptions();
    menu.classList.remove("hidden");
    trigger.classList.add("is-open");
    searchInput.focus();
  }

  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    if (menu.classList.contains("hidden")) open();
    else close();
  });

  menu.addEventListener("click", (e) => e.stopPropagation());
  searchInput.addEventListener("input", renderOptions);
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      trigger.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      updateHighlight(highlightedIdx + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      updateHighlight(highlightedIdx - 1);
    } else if (e.key === "Enter" && highlightedIdx >= 0 && visibleOptions[highlightedIdx]) {
      e.preventDefault();
      selectOption(visibleOptions[highlightedIdx].value);
    }
  });

  document.addEventListener("click", close);

  return {
    setOptions(tags, value) {
      allTags = tags;
      selectedValue = value;
      updateLabel();
      if (!menu.classList.contains("hidden")) renderOptions();
    },
    setValue(value) {
      selectedValue = value;
      updateLabel();
    },
    close
  };
}

const pageTagDropdown = createSearchableTagDropdown(tagFilterComboEl, (val) => {
  filterTag = val;
  renderPageList();
});

const allTagDropdown = createSearchableTagDropdown(allTagFilterComboEl, (val) => {
  allTagFilter = val;
  renderAllPagesList();
});

// --- Full-panel note editor modal ---
let activeModalState = null;
let activeModalSaveTimer = null;

function autoSizeNoteTextarea(el) {
  el.style.height = "auto";
  el.style.height = `${Math.min(Math.max(el.scrollHeight, 44), 120)}px`;
}

function openNoteModal(item, cardInput, cardStatus) {
  activeModalState = { id: item.id, cardInput, cardStatus };
  noteModalQuote.textContent = item.text;
  noteModalQuote.style.borderLeftColor = normalizeHex(item.color);
  noteModalTextarea.value = cardInput.value;
  noteModalStatus.textContent = "";
  noteEditorModal.classList.remove("hidden");
  noteModalTextarea.focus();
  noteModalTextarea.setSelectionRange(
    noteModalTextarea.value.length,
    noteModalTextarea.value.length
  );
}

function closeNoteModal() {
  if (activeModalSaveTimer && activeModalState) {
    clearTimeout(activeModalSaveTimer);
    activeModalSaveTimer = null;
    updateNote(activeModalState.id, noteModalTextarea.value, activeModalState.cardStatus);
  }
  activeModalState = null;
  noteEditorModal.classList.add("hidden");
}

noteModalTextarea.addEventListener("input", () => {
  if (!activeModalState) return;
  const val = noteModalTextarea.value;
  activeModalState.cardInput.value = val;
  autoSizeNoteTextarea(activeModalState.cardInput);
  noteModalStatus.textContent = "Saving...";
  clearTimeout(activeModalSaveTimer);
  const { id, cardStatus } = activeModalState;
  activeModalSaveTimer = setTimeout(() => {
    activeModalSaveTimer = null;
    updateNote(id, val, noteModalStatus);
    if (cardStatus) cardStatus.textContent = "";
  }, 350);
});

noteModalTextarea.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    closeNoteModal();
  }
});

noteModalCloseBtn.addEventListener("click", closeNoteModal);

// --- 1. Settings drawer, Cloud Auth, and Sync ---
function toggleSettingsDrawer(forceOpen) {
  const shouldOpen =
    typeof forceOpen === "boolean" ? forceOpen : settingsBox.classList.contains("hidden");
  settingsBox.classList.toggle("hidden", !shouldOpen);
  settingsBtn.classList.toggle("active", shouldOpen);
  settingsBtn.setAttribute("aria-expanded", String(shouldOpen));
  if (shouldOpen && !cloudOnline) {
    JotLineAPI.wakeServer();
  }
}

settingsBtn.addEventListener("click", () => toggleSettingsDrawer());
cloudPill.addEventListener("click", () => {
  toggleSettingsDrawer(true);
  if (!currentAuth) {
    authEmailInput.focus();
  }
});

let authStatusTimer = null;
function showAuthStatus(message, isError = false, persist = false, isInfo = false) {
  clearTimeout(authStatusTimer);
  authStatusEl.textContent = message;
  authStatusEl.classList.toggle("is-error", isError);
  authStatusEl.classList.toggle("is-info", isInfo && !isError);
  authStatusEl.classList.remove("hidden");
  if (!persist) {
    authStatusTimer = setTimeout(() => {
      authStatusEl.classList.add("hidden");
    }, 4000);
  }
}

function renderAuthUI() {
  const signedIn = Boolean(currentAuth?.token);
  authSignedOutEl.classList.toggle("hidden", signedIn);
    if (signedIn) showLoginView();
  authSignedInEl.classList.toggle("hidden", !signedIn);

  cloudPill.classList.remove("is-online", "is-offline");
  if (!signedIn) {
    cloudPillLabel.textContent = "Sign in";
    authUserEmailEl.textContent = "";
    return;
  }

  authUserEmailEl.textContent = currentAuth.email || "Signed in";
  if (cloudOnline) {
    cloudPill.classList.add("is-online");
    cloudPillLabel.textContent = "Synced";
  } else {
    cloudPill.classList.add("is-offline");
    cloudPillLabel.textContent = "Offline";
  }
}

function mapCloudHighlightToLocal(h) {
  const parsedTs = h.createdAt ? Date.parse(h.createdAt) : Date.now();
  return {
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
}

async function syncWithCloud({ uploadLocal = true, silent = false } = {}) {
  if (!currentAuth?.token) return false;

  syncNowBtn.disabled = true;
  syncNowBtn.textContent = "Syncing...";

  const onServerWaking = () => {
    cloudPillLabel.textContent = "Waking...";
    syncNowBtn.textContent = "Waking server...";
    if (!silent) {
      showAuthStatus(
        "Server is waking up — please wait up to a minute...",
        false,
        true,
        true
      );
    }
  };

  try {
    const [cloudHighlights, cloudPages] = await Promise.all([
      JotLineAPI.getHighlights({}, { onSlow: onServerWaking }),
      JotLineAPI.getPages({}, { onSlow: onServerWaking })
    ]);

    cloudOnline = true;
    renderAuthUI();

    const cloudIds = new Set(cloudHighlights.map((h) => h.id));
    const cloudPagesByKey = new Map(cloudPages.map((p) => [p.pageKey, p]));

    const localData = await chrome.storage.local.get(null);
    const localMeta = { ...(localData[PAGES_META_KEY] || {}) };

    // 1) Upload any local-only highlights to Spring Boot
    let uploadedCount = 0;
    if (uploadLocal) {
      for (const [key, value] of Object.entries(localData)) {
        if (!key.startsWith("http://") && !key.startsWith("https://")) continue;
        if (!Array.isArray(value)) continue;

        const meta = localMeta[key] || {};
        for (const item of value) {
          if (!item?.id || !item?.text || cloudIds.has(item.id)) continue;
          try {
            const created = await JotLineAPI.createHighlight({
              id: item.id,
              pageKey: key,
              url: meta.url || key,
              title: meta.title || key,
              faviconUrl: meta.favicon || getFallbackFaviconUrl(key),
              text: item.text,
              prefix: item.prefix || "",
              suffix: item.suffix || "",
              color: normalizeHex(item.color),
              style: item.style === "underline" ? "underline" : "highlight",
              note: item.note || "",
              tags: Array.isArray(item.tags) ? item.tags : []
            });
            cloudHighlights.push(created);
            cloudIds.add(created.id);
            uploadedCount += 1;
          } catch (uploadErr) {
            console.warn("Failed to upload highlight:", item.id, uploadErr);
          }
        }
      }
    }

    // 2) Merge cloud highlights into chrome.storage.local
    const byPage = new Map();
    cloudHighlights.forEach((h) => {
      if (!byPage.has(h.pageKey)) byPage.set(h.pageKey, []);
      byPage.get(h.pageKey).push(h);
    });

    const toWrite = {};
    let pulledCount = 0;

    for (const [pageKey, serverItems] of byPage.entries()) {
      const existingList = Array.isArray(localData[pageKey]) ? localData[pageKey] : [];
      const mergedMap = new Map(existingList.map((item) => [item.id, item]));

      serverItems.forEach((serverH) => {
        if (!mergedMap.has(serverH.id)) pulledCount += 1;
        mergedMap.set(serverH.id, mapCloudHighlightToLocal(serverH));
      });

      const mergedList = Array.from(mergedMap.values()).sort(
        (a, b) => (a.createdAt || 0) - (b.createdAt || 0)
      );
      toWrite[pageKey] = mergedList;

      const pageSummary = cloudPagesByKey.get(pageKey);
      const firstH = serverItems[0];
      const existingMeta = localMeta[pageKey] || {};
      const parsedUpdated = pageSummary?.updatedAt ? Date.parse(pageSummary.updatedAt) : 0;

      localMeta[pageKey] = {
        title: pageSummary?.title || firstH?.pageTitle || existingMeta.title || pageKey,
        url: pageSummary?.url || firstH?.url || existingMeta.url || pageKey,
        favicon:
          pageSummary?.faviconUrl || existingMeta.favicon || getFallbackFaviconUrl(pageKey),
        updatedAt: Math.max(existingMeta.updatedAt || 0, parsedUpdated || 0, Date.now())
      };
    }

    toWrite[PAGES_META_KEY] = localMeta;

    isSyncingStorage = true;
    await chrome.storage.local.set(toWrite);
    isSyncingStorage = false;

    if (activeTab?.id) {
      chrome.tabs.sendMessage(activeTab.id, { type: "RESCAN_HIGHLIGHTS" }).catch(() => {});
    }
    if (activeView === "all") {
      await refreshAllPages();
    } else {
      await refreshPagePanel();
    }

    if (!silent) {
      const parts = [];
      if (pulledCount > 0) parts.push(`pulled ${pulledCount}`);
      if (uploadedCount > 0) parts.push(`uploaded ${uploadedCount}`);
      showAuthStatus(parts.length ? `Synced (${parts.join(", ")}).` : "Everything is up to date.");
    }
    return true;
  } catch (err) {
    isSyncingStorage = false;
    const updatedAuth = await JotLineAPI.getAuth();
    currentAuth = updatedAuth;
    cloudOnline = false;
    renderAuthUI();

    if (!silent) {
      const msg =
        err.message === "Failed to fetch"
          ? "Cannot reach backend server."
          : err.message || "Sync failed.";
      showAuthStatus(msg, true, true);
    }
    return false;
  } finally {
    syncNowBtn.disabled = false;
    syncNowBtn.textContent = "Sync Now";
  }
}

async function handleAuthSubmit(mode) {
  const email = authEmailInput.value.trim();
  const password = authPasswordInput.value;

  if (!email || !password) {
    showAuthStatus("Enter both email and password.", true);
    return;
  }
  if (password.length < 6) {
    showAuthStatus("Password must be at least 6 characters.", true);
    return;
  }

  loginBtn.disabled = true;
  registerBtn.disabled = true;
  showAuthStatus(mode === "register" ? "Creating account..." : "Signing in...", false, true);

  const onServerWaking = () => {
    showAuthStatus(
      "Server is waking up — please wait up to a minute...",
      false,
      true,
      true
    );
  };

  try {
    currentAuth =
      mode === "register"
        ? await JotLineAPI.register(email, password, { onSlow: onServerWaking })
        : await JotLineAPI.login(email, password, { onSlow: onServerWaking });
    cloudOnline = true;
    authPasswordInput.value = "";
    renderAuthUI();
    await syncWithCloud({ uploadLocal: true, silent: false });
  } catch (err) {
    const msg =
      err.message === "Failed to fetch"
        ? "Cannot reach backend server."
        : err.message || "Authentication failed.";
    showAuthStatus(msg, true, true);
  } finally {
    loginBtn.disabled = false;
    registerBtn.disabled = false;
  }
}

loginBtn.addEventListener("click", () => handleAuthSubmit("login"));
registerBtn.addEventListener("click", () => handleAuthSubmit("register"));
authPasswordInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleAuthSubmit("login");
});
function showLoginView() {
  authResetView.classList.add("hidden");
  authLoginView.classList.remove("hidden");
  resetStepRequest.classList.remove("hidden");
  resetStepVerify.classList.add("hidden");
  haveCodeBtn.classList.remove("hidden");
}

function showResetView(step = "request") {
  authLoginView.classList.add("hidden");
  authResetView.classList.remove("hidden");
  const isVerify = step === "verify";
  resetStepRequest.classList.toggle("hidden", isVerify);
  resetStepVerify.classList.toggle("hidden", !isVerify);
  haveCodeBtn.classList.toggle("hidden", isVerify);
}

function isValidEmail(val) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
}

forgotPasswordBtn.addEventListener("click", () => {
  resetEmailInput.value = authEmailInput.value.trim();
  resetCodeInput.value = "";
  resetNewPasswordInput.value = "";
  authStatusEl.classList.add("hidden");
  showResetView("request");
  resetEmailInput.focus();
});

haveCodeBtn.addEventListener("click", () => {
  showResetView("verify");
  if (!resetEmailInput.value.trim()) {
    resetEmailInput.focus();
  } else {
    resetCodeInput.focus();
  }
});

resetBackBtn.addEventListener("click", () => {
  if (resetEmailInput.value.trim()) {
    authEmailInput.value = resetEmailInput.value.trim();
  }
  authStatusEl.classList.add("hidden");
  showLoginView();
  authEmailInput.focus();
});

resetCodeInput.addEventListener("input", () => {
  resetCodeInput.value = resetCodeInput.value.replace(/\D/g, "").slice(0, 6);
});

async function handleSendResetCode() {
  const email = resetEmailInput.value.trim();
  if (!isValidEmail(email)) {
    showAuthStatus("Enter a valid email address.", true);
    resetEmailInput.focus();
    return;
  }

  sendCodeBtn.disabled = true;
  resendCodeBtn.disabled = true;
  showAuthStatus("Sending reset code...", false, true);

  const onServerWaking = () => {
    showAuthStatus(
      "Server is waking up — please wait up to a minute...",
      false,
      true,
      true
    );
  };

  try {
    await JotLineAPI.forgotPassword(email, { onSlow: onServerWaking });
    showResetView("verify");
    showAuthStatus("Code sent if an account exists. Check your inbox or Spam.", false, true);
    resetCodeInput.focus();
  } catch (err) {
    const msg =
      err.message === "Failed to fetch"
        ? "Cannot reach backend server."
        : err.message || "Could not send reset code.";
    showAuthStatus(msg, true, true);
  } finally {
    sendCodeBtn.disabled = false;
    resendCodeBtn.disabled = false;
  }
}

async function handleConfirmPasswordReset() {
  const email = resetEmailInput.value.trim();
  const code = resetCodeInput.value.trim();
  const newPassword = resetNewPasswordInput.value;

  if (!isValidEmail(email)) {
    showAuthStatus("Enter a valid email address.", true);
    resetEmailInput.focus();
    return;
  }
  if (!/^\d{6}$/.test(code)) {
    showAuthStatus("Enter the 6-digit reset code.", true);
    resetCodeInput.focus();
    return;
  }
  if (newPassword.length < 6) {
    showAuthStatus("New password must be at least 6 characters.", true);
    resetNewPasswordInput.focus();
    return;
  }

  confirmResetBtn.disabled = true;
  resendCodeBtn.disabled = true;
  showAuthStatus("Updating password...", false, true);

  const onServerWaking = () => {
    showAuthStatus(
      "Server is waking up — please wait up to a minute...",
      false,
      true,
      true
    );
  };

  try {
    await JotLineAPI.resetPassword(email, code, newPassword, { onSlow: onServerWaking });
    authEmailInput.value = email;
    authPasswordInput.value = "";
    resetCodeInput.value = "";
    resetNewPasswordInput.value = "";
    showLoginView();
    showAuthStatus("Password updated. Sign in with your new password.", false, true);
    authPasswordInput.focus();
  } catch (err) {
    const msg =
      err.message === "Failed to fetch"
        ? "Cannot reach backend server."
        : err.message || "Could not reset password.";
    showAuthStatus(msg, true, true);
  } finally {
    confirmResetBtn.disabled = false;
    resendCodeBtn.disabled = false;
  }
}

sendCodeBtn.addEventListener("click", handleSendResetCode);
resendCodeBtn.addEventListener("click", handleSendResetCode);
confirmResetBtn.addEventListener("click", handleConfirmPasswordReset);
resetEmailInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && resetStepVerify.classList.contains("hidden")) {
    handleSendResetCode();
  }
});
resetNewPasswordInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleConfirmPasswordReset();
});


syncNowBtn.addEventListener("click", () => syncWithCloud({ uploadLocal: true, silent: false }));

logoutBtn.addEventListener("click", async () => {
  await JotLineAPI.clearAuth();
  currentAuth = null;
  cloudOnline = false;
  renderAuthUI();
  showAuthStatus("Signed out. Local highlights kept.");
});

async function initAuth() {
  currentAuth = await JotLineAPI.getAuth();
  renderAuthUI();
  if (currentAuth?.token) {
    await syncWithCloud({ uploadLocal: false, silent: true });
  }
}

// --- 2. Palette, context menu, Alt+Q tag inheritance, and JSON backup ---
let backupStatusTimer = null;
function showBackupStatus(message, isError = false) {
  clearTimeout(backupStatusTimer);
  backupStatusEl.textContent = message;
  backupStatusEl.classList.toggle("is-error", isError);
  backupStatusEl.classList.remove("hidden");
  backupStatusTimer = setTimeout(() => {
    backupStatusEl.classList.add("hidden");
  }, 3500);
}

async function loadSettings() {
  const data = await chrome.storage.local.get([
    PALETTE_KEY,
    CONTEXT_MENU_KEY,
    ALTQ_INHERIT_KEY,
    ALTQ_COUNT_KEY
  ]);
  if (Array.isArray(data[PALETTE_KEY]) && data[PALETTE_KEY].length === 3) {
    palette = data[PALETTE_KEY].map(normalizeHex);
  } else {
    palette = [...DEFAULT_PALETTE];
  }
  colorInputs.forEach((input, idx) => {
    input.value = palette[idx];
  });
  contextMenuToggle.checked = data[CONTEXT_MENU_KEY] !== false;

  const inheritEnabled = Boolean(data[ALTQ_INHERIT_KEY]);
  altqInheritToggle.checked = inheritEnabled;
  altqCountRow.classList.toggle("hidden", !inheritEnabled);
  altqCountInput.value = String(clampInheritCount(data[ALTQ_COUNT_KEY]));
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

altqInheritToggle.addEventListener("change", () => {
  const enabled = altqInheritToggle.checked;
  altqCountRow.classList.toggle("hidden", !enabled);
  chrome.storage.local.set({ [ALTQ_INHERIT_KEY]: enabled });
});

altqCountInput.addEventListener("change", () => {
  const count = clampInheritCount(altqCountInput.value);
  altqCountInput.value = String(count);
  chrome.storage.local.set({ [ALTQ_COUNT_KEY]: count });
});

exportJsonBtn.addEventListener("click", async () => {
  const allData = await chrome.storage.local.get(null);
  // Never export JWT auth credentials into a JSON backup
  delete allData[AUTH_STORAGE_KEY];

  const payload = {
    app: "JotLine",
    version: "0.6.0",
    exportedAt: new Date().toISOString(),
    data: allData
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);

  const link = document.createElement("a");
  link.href = url;
  link.download = `jotline-backup-${dateStamp}.json`;
  link.click();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showBackupStatus("Backup exported.");
});

importJsonBtn.addEventListener("click", () => {
  importFileInput.click();
});

importFileInput.addEventListener("change", async () => {
  const file = importFileInput.files?.[0];
  importFileInput.value = "";
  if (!file) return;

  try {
    const rawText = await file.text();
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid JSON file.");
    }

    const incoming =
      parsed.app === "JotLine" && parsed.data && typeof parsed.data === "object"
        ? parsed.data
        : parsed;

    const incomingKeys = Object.keys(incoming);
    const looksValid = incomingKeys.some(
      (k) => k.startsWith("http://") || k.startsWith("https://") || k.startsWith("__jl_")
    );
    if (!looksValid) {
      throw new Error("This file does not look like a JotLine backup.");
    }

    const existing = await chrome.storage.local.get(null);
    const toWrite = {};
    let importedPages = 0;
    let addedHighlights = 0;

    incomingKeys.forEach((key) => {
      if (!key.startsWith("http://") && !key.startsWith("https://")) return;
      if (!Array.isArray(incoming[key])) return;

      const currentList = Array.isArray(existing[key]) ? existing[key] : [];
      const seenIds = new Set(currentList.map((item) => item.id));
      const merged = [...currentList];
      let pageAdded = 0;

      incoming[key].forEach((item) => {
        if (!item || typeof item !== "object" || !item.id || !item.text) return;
        if (seenIds.has(item.id)) return;
        seenIds.add(item.id);
        merged.push(item);
        pageAdded += 1;
      });

      if (pageAdded > 0) {
        toWrite[key] = merged;
        importedPages += 1;
        addedHighlights += pageAdded;
      }
    });

    if (incoming[PAGES_META_KEY] && typeof incoming[PAGES_META_KEY] === "object") {
      toWrite[PAGES_META_KEY] = {
        ...incoming[PAGES_META_KEY],
        ...(existing[PAGES_META_KEY] || {})
      };
    }

    if (Array.isArray(incoming[PALETTE_KEY]) && incoming[PALETTE_KEY].length === 3) {
      toWrite[PALETTE_KEY] = incoming[PALETTE_KEY].map(normalizeHex);
    }
    if (typeof incoming[CONTEXT_MENU_KEY] === "boolean") {
      toWrite[CONTEXT_MENU_KEY] = incoming[CONTEXT_MENU_KEY];
    }
    if (typeof incoming[ALTQ_INHERIT_KEY] === "boolean") {
      toWrite[ALTQ_INHERIT_KEY] = incoming[ALTQ_INHERIT_KEY];
    }
    if (incoming[ALTQ_COUNT_KEY] !== undefined) {
      toWrite[ALTQ_COUNT_KEY] = clampInheritCount(incoming[ALTQ_COUNT_KEY]);
    }

    if (Object.keys(toWrite).length > 0) {
      await chrome.storage.local.set(toWrite);
      await loadSettings();
      if (activeTab?.id) {
        chrome.tabs.sendMessage(activeTab.id, { type: "RESCAN_HIGHLIGHTS" }).catch(() => {});
      }
      if (activeView === "all") {
        refreshAllPages();
      } else {
        refreshPagePanel();
      }
    }

    if (addedHighlights > 0) {
      showBackupStatus(`Imported ${addedHighlights} items across ${importedPages} pages.`);
      if (currentAuth?.token) {
        syncWithCloud({ uploadLocal: true, silent: true });
      }
    } else {
      showBackupStatus("All items in this backup already exist.");
    }
  } catch (err) {
    showBackupStatus(err.message || "Failed to import JSON.", true);
  }
});

// --- 3. View switching ---
function setActiveView(view) {
  closeNoteModal();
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

// --- 4. This Page view ---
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
  const existing = meta[pageKey];

  if (!existing || !existing.title || (!existing.favicon && tab.favIconUrl)) {
    meta[pageKey] = {
      title: tab.title || existing?.title || pageKey,
      url: tab.url || existing?.url || pageKey,
      favicon: tab.favIconUrl || existing?.favicon || getFallbackFaviconUrl(pageKey),
      updatedAt: existing?.updatedAt || items[items.length - 1]?.createdAt || Date.now()
    };
    await chrome.storage.local.set({ [PAGES_META_KEY]: meta });
  }
}

async function refreshPagePanel() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab || null;
  const nextPageKey = tab?.url ? getPageKey(tab.url) : null;

  if (nextPageKey !== activePageKey) {
    closeNoteModal();
    pageSearch = "";
    filterStyle = "all";
    filterTag = "all";
    filterColor = "all";
    pageSearchInput.value = "";
    styleFilterSelect.value = "all";
    pageTagDropdown.setValue("all");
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
      pageTagDropdown.setOptions([], "all");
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

  pageTagDropdown.setOptions(tags, filterTag);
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

    const tagsBox = document.createElement("div");
    tagsBox.className = "tags-box";
    renderTagChips(tagsBox, item);

    const noteInput = document.createElement("textarea");
    noteInput.className = "note-input";
    noteInput.placeholder = "Jot a note...";
    noteInput.value = item.note || "";

    const noteFooter = document.createElement("div");
    noteFooter.className = "note-footer";

    const status = document.createElement("div");
    status.className = "note-status";

    const expandBtn = document.createElement("button");
    expandBtn.type = "button";
    expandBtn.className = "note-expand-btn";
    expandBtn.textContent = "Expand";
    expandBtn.addEventListener("click", () => openNoteModal(item, noteInput, status));

    noteFooter.append(expandBtn, status);

    let saveTimer = null;
    noteInput.addEventListener("input", () => {
      autoSizeNoteTextarea(noteInput);
      status.textContent = "Saving...";
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => updateNote(item.id, noteInput.value, status), 350);
    });

    card.append(meta, quote, tagsBox, noteInput, noteFooter);
    listEl.appendChild(card);
    autoSizeNoteTextarea(noteInput);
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
      pageTagDropdown.setValue(filterTag);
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

async function syncPatchToCloud(id, patch) {
  if (!currentAuth?.token) return false;
  try {
    await JotLineAPI.updateHighlight(id, patch);
    if (!cloudOnline) {
      cloudOnline = true;
      renderAuthUI();
    }
    return true;
  } catch (err) {
    console.warn("Cloud update failed:", err.message);
    currentAuth = await JotLineAPI.getAuth();
    cloudOnline = false;
    renderAuthUI();
    return false;
  }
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
  const storagePatch = { [activePageKey]: updated };
  if (updatedItem) storagePatch[LAST_TAGS_KEY] = updatedItem.tags;
  await chrome.storage.local.set(storagePatch);

  syncPageTagDropdown();
  if (updatedItem) {
    renderTagChips(container, updatedItem);
    syncPatchToCloud(id, { tags: updatedItem.tags });
  }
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
  const storagePatch = { [activePageKey]: updated };
  if (updatedItem) storagePatch[LAST_TAGS_KEY] = updatedItem.tags;
  await chrome.storage.local.set(storagePatch);

  syncPageTagDropdown();
  if (filterTag !== "all") {
    renderPageList();
  } else if (updatedItem) {
    renderTagChips(container, updatedItem);
  }
  if (updatedItem) {
    syncPatchToCloud(id, { tags: updatedItem.tags });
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

  if (statusEl) {
    if (currentAuth?.token) {
      const synced = await syncPatchToCloud(id, { note: noteText });
      statusEl.textContent = synced ? "Saved · Synced" : "Saved locally";
    } else {
      statusEl.textContent = "Saved";
    }

    setTimeout(() => {
      if (statusEl.textContent.startsWith("Saved")) statusEl.textContent = "";
    }, 1400);
  } else if (currentAuth?.token) {
    await syncPatchToCloud(id, { note: noteText });
  }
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

  if (currentAuth?.token) {
    JotLineAPI.deleteHighlight(id).catch((err) => {
      console.warn("Cloud delete failed:", err.message);
    });
  }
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
    pageTagDropdown.setValue("all");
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

pageSearchInput.addEventListener("input", () => {
  pageSearch = pageSearchInput.value;
  renderPageList();
});

styleFilterSelect.addEventListener("change", () => {
  filterStyle = styleFilterSelect.value;
  renderPageList();
});

clearFiltersBtn.addEventListener("click", () => {
  pageSearch = "";
  filterStyle = "all";
  filterTag = "all";
  filterColor = "all";
  pageSearchInput.value = "";
  styleFilterSelect.value = "all";
  pageTagDropdown.setValue("all");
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

// --- 5. All Pages library view ---
function createFaviconBadge(page) {
  const cleanHost = page.pageKey.replace(/^https?:\/\/(www\.)?/, "");
  const fallbackLetter = (page.title || cleanHost).trim().charAt(0).toUpperCase() || "?";

  const makeFallback = () => {
    const span = document.createElement("span");
    span.className = "page-icon-fallback";
    span.textContent = fallbackLetter;
    return span;
  };

  if (!page.favicon) return makeFallback();

  const img = document.createElement("img");
  img.className = "page-icon";
  img.src = page.favicon;
  img.alt = "";
  img.addEventListener("error", () => {
    img.replaceWith(makeFallback());
  });
  return img;
}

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
      favicon: meta.favicon || getFallbackFaviconUrl(key),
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

  allTagDropdown.setOptions(sortedTags, allTagFilter);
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

  const tabs = await chrome.tabs.query({ currentWindow: true });
  tabs.forEach((t) => {
    if (t.url && getPageKey(t.url) === pageKey) {
      chrome.tabs.sendMessage(t.id, { type: "UNWRAP_ALL_HIGHLIGHTS" }).catch(() => {});
    }
  });

  refreshAllPages();

  if (currentAuth?.token) {
    try {
      const serverPages = await JotLineAPI.getPages();
      const match = serverPages.find((p) => p.pageKey === pageKey);
      if (match) {
        await JotLineAPI.deletePage(match.id);
      }
    } catch (err) {
      console.warn("Cloud page delete failed:", err.message);
    }
  }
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

    const titleWrap = document.createElement("div");
    titleWrap.className = "page-title-wrap";

    const iconEl = createFaviconBadge(page);

    const titleBtn = document.createElement("button");
    titleBtn.className = "page-link";
    titleBtn.textContent = page.title;
    titleBtn.title = "Open page";
    titleBtn.addEventListener("click", () => openOrFocusPage(page));

    titleWrap.append(iconEl, titleBtn);

    const delBtn = document.createElement("button");
    delBtn.className = "card-delete";
    delBtn.textContent = "Remove";
    delBtn.title = "Delete all highlights on this page";

    let confirmTimer = null;
    delBtn.addEventListener("click", () => {
      if (delBtn.dataset.confirming === "true") {
        clearTimeout(confirmTimer);
        clearEntirePage(page.pageKey);
        return;
      }
      delBtn.dataset.confirming = "true";
      delBtn.textContent = "Confirm?";
      delBtn.classList.add("confirming");
      confirmTimer = setTimeout(() => {
        delBtn.dataset.confirming = "false";
        delBtn.textContent = "Remove";
        delBtn.classList.remove("confirming");
      }, 3000);
    });

    head.append(titleWrap, delBtn);

    const urlEl = document.createElement("div");
    urlEl.className = "page-url";
    urlEl.textContent = page.pageKey.replace(/^https?:\/\//, "");

    card.append(head, urlEl);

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
        allTagDropdown.setValue(allTagFilter);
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

// --- 6. Extension listeners ---
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "FOCUS_HIGHLIGHT_IN_PANEL" && msg.id) {
    focusCardInPanel(msg.id);
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;

  if (changes[AUTH_STORAGE_KEY]) {
    currentAuth = changes[AUTH_STORAGE_KEY].newValue || null;
    if (!currentAuth) cloudOnline = false;
    renderAuthUI();
  }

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

  if (changes[ALTQ_INHERIT_KEY] !== undefined) {
    const enabled = Boolean(changes[ALTQ_INHERIT_KEY].newValue);
    altqInheritToggle.checked = enabled;
    altqCountRow.classList.toggle("hidden", !enabled);
  }

  if (changes[ALTQ_COUNT_KEY] !== undefined) {
    altqCountInput.value = String(clampInheritCount(changes[ALTQ_COUNT_KEY].newValue));
  }

  if (isSyncingStorage) return;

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
initAuth();
