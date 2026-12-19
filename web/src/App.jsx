import { useEffect, useMemo, useRef, useState } from "react";
import { clearStoredAuth, getStoredAuth, JotLineAPI } from "./api";

const DEFAULT_PALETTE = ["#fdd835", "#66bb6a", "#42a5f5"];

function normalizeHex(color) {
  return /^#[0-9a-fA-F]{6}$/.test(color || "")
    ? color.toLowerCase()
    : DEFAULT_PALETTE[0];
}

function normalizeTag(raw) {
  return raw
    .trim()
    .replace(/^#+/, "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "");
}

function parseUrlInfo(rawUrl) {
  const trimmed = rawUrl.trim();
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const url = new URL(withProto);
  return {
    url: url.href,
    pageKey: url.origin + url.pathname,
    faviconUrl: `${url.origin}/favicon.ico`,
    host: url.hostname
  };
}

function FaviconBadge({ src, title }) {
  const [failed, setFailed] = useState(false);
  const letter = (title || "?").trim().charAt(0).toUpperCase() || "?";

  if (!src || failed) {
    return <span className="page-favicon-fallback">{letter}</span>;
  }

  return (
    <img
      className="page-favicon"
      src={src}
      alt=""
      onError={() => setFailed(true)}
    />
  );
}

function HighlightCard({
  item,
  showSource,
  onSelectPage,
  onSelectTag,
  onPatch,
  onDelete
}) {
  const [noteDraft, setNoteDraft] = useState(item.note || "");
  const [noteStatus, setNoteStatus] = useState("");
  const [noteError, setNoteError] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const timerRef = useRef(null);

  useEffect(() => {
    setNoteDraft(item.note || "");
  }, [item.id, item.note]);

  useEffect(() => {
    return () => clearTimeout(timerRef.current);
  }, []);

  function handleNoteChange(e) {
    const nextVal = e.target.value;
    setNoteDraft(nextVal);
    setNoteError(false);
    setNoteStatus("Saving...");

    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      try {
        await onPatch(item.id, { note: nextVal });
        setNoteStatus("Saved");
        setTimeout(() => {
          setNoteStatus((prev) => (prev === "Saved" ? "" : prev));
        }, 1200);
      } catch {
        setNoteError(true);
        setNoteStatus("Failed to save");
      }
    }, 450);
  }

  async function commitTags() {
    const parsed = tagDraft.split(",").map(normalizeTag).filter(Boolean);
    setTagDraft("");
    if (!parsed.length) return;
    const merged = Array.from(new Set([...(item.tags || []), ...parsed]));
    await onPatch(item.id, { tags: merged });
  }

  async function removeTag(tagToRemove) {
    const nextTags = (item.tags || []).filter((t) => t !== tagToRemove);
    await onPatch(item.id, { tags: nextTags });
  }

  const accent = normalizeHex(item.color);
  const isUnderline = item.style === "underline";

  return (
    <article className="card" style={{ borderLeftColor: accent }}>
      <div className="card-top">
        <div className="card-badges">
          <button
            type="button"
            className="pill is-clickable"
            title="Click to toggle Highlight / Underline"
            onClick={() =>
              onPatch(item.id, { style: isUnderline ? "highlight" : "underline" })
            }
          >
            {isUnderline ? "Underline" : "Highlight"}
          </button>

          {showSource && (
            <button
              type="button"
              className="clear-link card-source-link"
              title={`Filter by ${item.pageTitle || item.pageKey}`}
              onClick={() => onSelectPage(item.pageKey)}
            >
              {item.pageTitle || item.pageKey}
            </button>
          )}
        </div>

        <div className="card-actions">
          <div className="mini-swatch-group">
            {DEFAULT_PALETTE.map((hex) => (
              <button
                key={hex}
                type="button"
                className={`mini-swatch${accent === hex ? " active" : ""}`}
                style={{ backgroundColor: hex }}
                title={`Change colour to ${hex}`}
                onClick={() => onPatch(item.id, { color: hex })}
              />
            ))}
          </div>

          <button
            type="button"
            className="btn-danger-ghost"
            onClick={() => onDelete(item.id)}
          >
            Delete
          </button>
        </div>
      </div>

      <div className="quote-text">{item.text}</div>

      <div className="tags-row">
        {(item.tags || []).map((tag) => (
          <span key={tag} className="tag-chip">
            <span className="tag-label" onClick={() => onSelectTag(tag)}>
              #{tag}
            </span>
            <button
              type="button"
              className="tag-remove"
              title={`Remove #${tag}`}
              onClick={() => removeTag(tag)}
            >
              ×
            </button>
          </span>
        ))}

        <input
          type="text"
          className="tag-input"
          placeholder="+ tag (Enter)"
          value={tagDraft}
          onChange={(e) => setTagDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              commitTags();
            }
          }}
          onBlur={commitTags}
        />
      </div>

      <div className="note-box">
        <textarea
          className="textarea"
          placeholder="Jot a note..."
          value={noteDraft}
          onChange={handleNoteChange}
        />
        <div className={`note-status${noteError ? " is-error" : ""}`}>
          {noteStatus}
        </div>
      </div>
    </article>
  );
}

export default function App() {
  const [auth, setAuth] = useState(() => getStoredAuth());
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [authMode, setAuthMode] = useState("login"); // "login" | "forgot" | "reset"
  const [resetCode, setResetCode] = useState("");
  const [newResetPassword, setNewResetPassword] = useState("");

  const [highlights, setHighlights] = useState([]);
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState("");

  const [selectedPageKey, setSelectedPageKey] = useState("ALL");
  const [search, setSearch] = useState("");
  const [styleFilter, setStyleFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [colorFilter, setColorFilter] = useState("all");
  const [copiedLabel, setCopiedLabel] = useState("Copy Markdown");
  const [confirmPageDelete, setConfirmPageDelete] = useState(false);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newUrl, setNewUrl] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newText, setNewText] = useState("");
  const [newNote, setNewNote] = useState("");
  const [newTags, setNewTags] = useState("");
  const [newColor, setNewColor] = useState(DEFAULT_PALETTE[0]);
  const [newStyle, setNewStyle] = useState("highlight");
  const [creating, setCreating] = useState(false);

  async function loadLibrary() {
    setLoading(true);
    setErrorBanner("");
    try {
      const [hData, pData] = await Promise.all([
        JotLineAPI.getHighlights(),
        JotLineAPI.getPages()
      ]);
      setHighlights(Array.isArray(hData) ? hData : []);
      setPages(Array.isArray(pData) ? pData : []);
    } catch (err) {
      if (err.status === 401) {
        setAuth(null);
        setAuthError(err.message);
      } else {
        setErrorBanner(err.message || "Failed to load your library.");
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (auth?.token) {
      loadLibrary();
    }
  }, [auth?.token]);

  useEffect(() => {
    setConfirmPageDelete(false);
  }, [selectedPageKey]);

  async function handleAuth(mode) {
    if (!email.trim() || !password) {
      setAuthError("Enter both email and password.");
      return;
    }
    if (password.length < 6) {
      setAuthError("Password must be at least 6 characters.");
      return;
    }

    setAuthBusy(true);
    setAuthError("");
    setAuthNotice("");
    try {
      const data =
        mode === "register"
          ? await JotLineAPI.register(email.trim(), password)
          : await JotLineAPI.login(email.trim(), password);
      setPassword("");
      setAuth(data);
    } catch (err) {
      setAuthError(err.message || "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleRequestResetCode(e) {
    if (e) e.preventDefault();
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setAuthError("Enter a valid email address.");
      return;
    }

    setAuthBusy(true);
    setAuthError("");
    setAuthNotice("");
    try {
      await JotLineAPI.forgotPassword(trimmed);
      setAuthMode("reset");
      setAuthNotice("If an account exists for that email, a 6-digit code has been sent. Check your inbox and Spam folder.");
    } catch (err) {
      setAuthError(err.message || "Could not send reset code.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleConfirmReset(e) {
    e.preventDefault();
    const trimmed = email.trim();
    const code = resetCode.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setAuthError("Enter a valid email address.");
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setAuthError("Enter the 6-digit code from your email.");
      return;
    }
    if (newResetPassword.length < 6) {
      setAuthError("New password must be at least 6 characters.");
      return;
    }

    setAuthBusy(true);
    setAuthError("");
    setAuthNotice("");
    try {
      await JotLineAPI.resetPassword(trimmed, code, newResetPassword);
      setResetCode("");
      setNewResetPassword("");
      setPassword("");
      setAuthMode("login");
      setAuthNotice("Password updated. You can now sign in with your new password.");
    } catch (err) {
      setAuthError(err.message || "Could not reset password.");
    } finally {
      setAuthBusy(false);
    }
  }

  function handleSignOut() {
    clearStoredAuth();
    setAuth(null);
    setHighlights([]);
    setPages([]);
    setSelectedPageKey("ALL");
    setErrorBanner("");
  }

  const pageList = useMemo(() => {
    const counts = new Map();
    const metaFallback = new Map();

    highlights.forEach((h) => {
      counts.set(h.pageKey, (counts.get(h.pageKey) || 0) + 1);
      if (!metaFallback.has(h.pageKey)) {
        metaFallback.set(h.pageKey, {
          pageKey: h.pageKey,
          title: h.pageTitle || h.pageKey,
          url: h.url || h.pageKey,
          faviconUrl: ""
        });
      }
    });

    const merged = new Map();
    pages.forEach((p) => {
      merged.set(p.pageKey, {
        id: p.id,
        pageKey: p.pageKey,
        title: p.title || p.pageKey,
        url: p.url || p.pageKey,
        faviconUrl: p.faviconUrl || "",
        updatedAt: p.updatedAt || "",
        count: counts.get(p.pageKey) || 0
      });
    });

    counts.forEach((count, key) => {
      if (!merged.has(key)) {
        const fb = metaFallback.get(key);
        merged.set(key, {
          id: null,
          pageKey: key,
          title: fb.title,
          url: fb.url,
          faviconUrl: fb.faviconUrl,
          updatedAt: "",
          count
        });
      }
    });

    return Array.from(merged.values())
      .filter((p) => p.count > 0)
      .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
  }, [highlights, pages]);

  const activePage = useMemo(
    () => pageList.find((p) => p.pageKey === selectedPageKey) || null,
    [pageList, selectedPageKey]
  );

  useEffect(() => {
    if (selectedPageKey !== "ALL" && !activePage) {
      setSelectedPageKey("ALL");
    }
  }, [selectedPageKey, activePage]);

  const scopeHighlights = useMemo(() => {
    if (selectedPageKey === "ALL") return highlights;
    return highlights.filter((h) => h.pageKey === selectedPageKey);
  }, [highlights, selectedPageKey]);

  const availableTags = useMemo(() => {
    const set = new Set();
    scopeHighlights.forEach((h) => {
      (h.tags || []).forEach((t) => set.add(t));
    });
    return Array.from(set).sort();
  }, [scopeHighlights]);

  const availableColors = useMemo(() => {
    const set = new Set(DEFAULT_PALETTE);
    scopeHighlights.forEach((h) => set.add(normalizeHex(h.color)));
    return Array.from(set);
  }, [scopeHighlights]);

  const filteredHighlights = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopeHighlights.filter((h) => {
      const style = h.style === "underline" ? "underline" : "highlight";
      if (styleFilter !== "all" && style !== styleFilter) return false;
      if (colorFilter !== "all" && normalizeHex(h.color) !== colorFilter) return false;
      const tags = h.tags || [];
      if (tagFilter !== "all" && !tags.includes(tagFilter)) return false;
      if (q) {
        const hay = `${h.text || ""} ${h.note || ""} ${h.pageTitle || ""} ${tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopeHighlights, search, styleFilter, colorFilter, tagFilter]);

  const filtersActive =
    Boolean(search.trim()) ||
    styleFilter !== "all" ||
    tagFilter !== "all" ||
    colorFilter !== "all";

  function clearFilters() {
    setSearch("");
    setStyleFilter("all");
    setTagFilter("all");
    setColorFilter("all");
  }

  async function handlePatchHighlight(id, patch) {
    setErrorBanner("");
    const updated = await JotLineAPI.updateHighlight(id, patch);
    setHighlights((prev) =>
      prev.map((h) => (h.id === id ? { ...h, ...updated } : h))
    );
  }

  async function handleDeleteHighlight(id) {
    setErrorBanner("");
    try {
      await JotLineAPI.deleteHighlight(id);
      setHighlights((prev) => prev.filter((h) => h.id !== id));
    } catch (err) {
      setErrorBanner(err.message || "Failed to delete highlight.");
    }
  }

  async function handleDeleteCurrentPage() {
    if (!activePage?.id) return;
    if (!confirmPageDelete) {
      setConfirmPageDelete(true);
      setTimeout(() => setConfirmPageDelete(false), 3000);
      return;
    }

    setErrorBanner("");
    try {
      await JotLineAPI.deletePage(activePage.id);
      setHighlights((prev) => prev.filter((h) => h.pageKey !== activePage.pageKey));
      setPages((prev) => prev.filter((p) => p.id !== activePage.id));
      setSelectedPageKey("ALL");
      setConfirmPageDelete(false);
    } catch (err) {
      setErrorBanner(err.message || "Failed to delete page.");
    }
  }

  async function handleCreateHighlight(e) {
    e.preventDefault();
    if (!newUrl.trim() || !newText.trim()) {
      setErrorBanner("Both URL and highlight text are required.");
      return;
    }

    let urlInfo;
    try {
      urlInfo = parseUrlInfo(newUrl);
    } catch {
      setErrorBanner("Please enter a valid URL (for example, https://spring.io/guides).");
      return;
    }

    const parsedTags = Array.from(
      new Set(newTags.split(",").map(normalizeTag).filter(Boolean))
    );
    const id = crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

    setCreating(true);
    setErrorBanner("");
    try {
      const created = await JotLineAPI.createHighlight({
        id,
        pageKey: urlInfo.pageKey,
        url: urlInfo.url,
        title: newTitle.trim() || urlInfo.host,
        faviconUrl: urlInfo.faviconUrl,
        text: newText.trim(),
        prefix: "",
        suffix: "",
        color: newColor,
        style: newStyle,
        note: newNote.trim(),
        tags: parsedTags
      });

      setHighlights((prev) => [created, ...prev]);
      const refreshedPages = await JotLineAPI.getPages();
      setPages(Array.isArray(refreshedPages) ? refreshedPages : []);

      setNewUrl("");
      setNewTitle("");
      setNewText("");
      setNewNote("");
      setNewTags("");
      setShowCreateForm(false);
      setSelectedPageKey(created.pageKey);
    } catch (err) {
      setErrorBanner(err.message || "Failed to create highlight.");
    } finally {
      setCreating(false);
    }
  }

  async function handleCopyMarkdown() {
    if (!filteredHighlights.length) return;
    const lines = [];

    if (activePage) {
      lines.push(`# ${activePage.title}`, `[Source](${activePage.url})`, "");
    } else {
      lines.push("# JotLine Highlights", "");
    }

    filteredHighlights.forEach((h) => {
      if (!activePage) {
        lines.push(`### ${h.pageTitle || h.pageKey}`);
        if (h.url) lines.push(`[Source](${h.url})`, "");
      }
      lines.push(`> ${h.text.replace(/\s+/g, " ").trim()}`);
      if (h.note && h.note.trim()) {
        lines.push("", `**Note:** ${h.note.trim()}`);
      }
      if (h.tags?.length) {
        lines.push("", h.tags.map((t) => `#${t}`).join(" "));
      }
      lines.push("");
    });

    await navigator.clipboard.writeText(lines.join("\n"));
    setCopiedLabel("Copied!");
    setTimeout(() => setCopiedLabel("Copy Markdown"), 1400);
  }

  const CHROME_STORE_URL = "https://chromewebstore.google.com/detail/mphigamiggapobanbobhibanlkabcmog";
  const EDGE_ADDONS_URL = "https://microsoftedge.microsoft.com/addons/detail/jotline/kfdjekckcpbaodbcpjcidfihbcfckhnm";
  const FIREFOX_ADDON_URL = "https://addons.mozilla.org/addon/jotline/";

  if (!auth?.token) {
    return (
      <div className="landing-shell">
        <header className="landing-nav">
          <div className="landing-nav-inner">
            <span className="brand-title">
              Jot<span>Line</span>
            </span>
            <nav className="landing-nav-links">
              <a href="#features">Features</a>
              <a href={CHROME_STORE_URL} target="_blank" rel="noreferrer">
                Chrome
              </a>
              <a href={EDGE_ADDONS_URL} target="_blank" rel="noreferrer">
                Edge
              </a>
              <a href={FIREFOX_ADDON_URL} target="_blank" rel="noreferrer">
                Firefox
              </a>
            </nav>
          </div>
        </header>

        <main className="landing-main">
          <section className="hero-grid">
            <div className="hero-copy">
              <span className="hero-badge">
                Free &amp; Local-First · Chrome, Edge, Firefox &amp; Android
              </span>

              <h1 className="hero-title">
                Highlight the web. <span>Jot notes anywhere.</span>
              </h1>

              <p className="hero-subtitle">
                Highlight or underline any webpage, attach inline notes and tags,
                and keep your reading library synced across desktop and mobile—local-first
                by default, with zero lock-in.
              </p>

              <div className="hero-cta-row">
                <a
                  className="btn btn-primary"
                  href={CHROME_STORE_URL}
                  target="_blank"
                  rel="noreferrer"
                >
                  Chrome Web Store
                </a>
                <a
                  className="btn"
                  href={EDGE_ADDONS_URL}
                  target="_blank"
                  rel="noreferrer"
                >
                  Edge Add-ons
                </a>
                <a
                  className="btn"
                  href={FIREFOX_ADDON_URL}
                  target="_blank"
                  rel="noreferrer"
                >
                  Firefox &amp; Android
                </a>
              </div>

              <div className="hero-preview" aria-label="JotLine toolbar preview">
                <p className="preview-paragraph">
                  Reading online shouldn&apos;t mean losing good ideas in 40 open
                  tabs.{" "}
                  <mark className="preview-mark">
                    Select any sentence to highlight, underline, or jot a note
                    right on the page
                  </mark>{" "}
                  and revisit it whenever you return.
                </p>
                <div className="preview-toolbar">
                  <span className="preview-dot" style={{ background: "#fdd835" }} />
                  <span className="preview-dot" style={{ background: "#66bb6a" }} />
                  <span className="preview-dot" style={{ background: "#42a5f5" }} />
                  <span className="preview-divider" />
                  <span className="preview-pill">Highlight</span>
                  <span className="preview-pill preview-pill-active">Note</span>
                </div>
              </div>
            </div>

            <div className="auth-card">
              <div className="auth-brand">
                <h2>
                  {authMode === "login" ? (
                    <>Cloud <span>Library</span></>
                  ) : (
                    <>Reset <span>Password</span></>
                  )}
                </h2>
                <p>
                  {authMode === "login"
                    ? "Sign in to view, search, and edit your synced highlights."
                    : authMode === "forgot"
                      ? "Enter your account email to receive a 6-digit reset code."
                      : "Enter the 6-digit code from your email and choose a new password."}
                </p>
              </div>

              {authError && <div className="banner is-error">{authError}</div>}
              {authNotice && (
                <div
                  className="banner"
                  style={{
                    borderColor: "rgba(102, 187, 106, 0.45)",
                    color: "#81c784",
                    background: "rgba(102, 187, 106, 0.1)"
                  }}
                >
                  {authNotice}
                </div>
              )}

              {authMode === "login" && (
                <form
                  className="auth-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAuth("login");
                  }}
                >
                  <div className="field">
                    <label htmlFor="email">Email</label>
                    <input
                      id="email"
                      type="email"
                      className="input"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="password">Password</label>
                    <input
                      id="password"
                      type="password"
                      className="input"
                      placeholder="At least 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                    />
                  </div>

                  <div className="btn-row">
                    <button
                      type="submit"
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      disabled={authBusy}
                    >
                      {authBusy ? "Please wait..." : "Sign In"}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ flex: 1 }}
                      disabled={authBusy}
                      onClick={() => handleAuth("register")}
                    >
                      Sign Up
                    </button>
                  </div>

                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="clear-link"
                      onClick={() => {
                        setAuthError("");
                        setAuthNotice("");
                        setAuthMode("forgot");
                      }}
                    >
                      Forgot password?
                    </button>
                  </div>
                </form>
              )}

              {authMode === "forgot" && (
                <form className="auth-form" onSubmit={handleRequestResetCode}>
                  <div className="field">
                    <label htmlFor="reset-email">Account Email</label>
                    <input
                      id="reset-email"
                      type="email"
                      className="input"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={authBusy}
                  >
                    {authBusy ? "Sending code..." : "Send 6-digit code"}
                  </button>

                  <div style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>
                    <button
                      type="button"
                      className="clear-link"
                      onClick={() => {
                        setAuthError("");
                        setAuthNotice("");
                        setAuthMode("reset");
                      }}
                    >
                      Already have a code?
                    </button>
                    <button
                      type="button"
                      className="clear-link"
                      onClick={() => {
                        setAuthError("");
                        setAuthNotice("");
                        setAuthMode("login");
                      }}
                    >
                      Back to Sign In
                    </button>
                  </div>
                </form>
              )}

              {authMode === "reset" && (
                <form className="auth-form" onSubmit={handleConfirmReset}>
                  <div className="field">
                    <label htmlFor="reset-email-verify">Account Email</label>
                    <input
                      id="reset-email-verify"
                      type="email"
                      className="input"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="reset-code">6-Digit Code</label>
                    <input
                      id="reset-code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      className="input"
                      style={{ letterSpacing: "4px", textAlign: "center", fontWeight: 600 }}
                      placeholder="000000"
                      value={resetCode}
                      onChange={(e) =>
                        setResetCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                      }
                      autoComplete="one-time-code"
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="reset-new-password">New Password</label>
                    <input
                      id="reset-new-password"
                      type="password"
                      className="input"
                      placeholder="At least 6 characters"
                      value={newResetPassword}
                      onChange={(e) => setNewResetPassword(e.target.value)}
                      autoComplete="new-password"
                    />
                  </div>

                  <div className="btn-row">
                    <button
                      type="submit"
                      className="btn btn-primary"
                      style={{ flex: 1 }}
                      disabled={authBusy}
                    >
                      {authBusy ? "Updating..." : "Reset Password"}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={authBusy}
                      onClick={handleRequestResetCode}
                    >
                      Resend
                    </button>
                  </div>

                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="clear-link"
                      onClick={() => {
                        setAuthError("");
                        setAuthNotice("");
                        setAuthMode("login");
                      }}
                    >
                      Back to Sign In
                    </button>
                  </div>
                </form>
              )}

              <p className="auth-footnote">
                Account is optional—the extension works completely offline out of
                the box. First cloud request after inactivity may take ~45s while
                the server wakes up.
              </p>
            </div>
          </section>

          <section className="features-section" id="features">
            <div className="features-header">
              <h2>Built for focused reading across devices</h2>
              <p>Everything you need to capture, organise, and export what you read.</p>
            </div>

            <div className="features-grid">
              <article className="feature-card">
                <span className="feature-accent" style={{ background: "#fdd835" }} />
                <h3>Highlight &amp; Underline</h3>
                <p>
                  Customise your 3-colour palette, switch between highlight and
                  underline styles, or press <code>Alt+Q</code> to mark text instantly.
                </p>
              </article>

              <article className="feature-card">
                <span className="feature-accent" style={{ background: "#66bb6a" }} />
                <h3>Inline Notes &amp; #tags</h3>
                <p>
                  Jot notes directly from the floating toolbar without opening a
                  popup, organise quotes with tags, and click any card to scroll
                  straight back.
                </p>
              </article>

              <article className="feature-card">
                <span className="feature-accent" style={{ background: "#42a5f5" }} />
                <h3>Desktop &amp; Android</h3>
                <p>
                  Works on Chrome, Edge, Firefox desktop, and Firefox for Android with
                  a bottom-docked touch toolbar that stays clear of Android&apos;s
                  Copy/Share menu.
                </p>
              </article>

              <article className="feature-card">
                <span className="feature-accent" style={{ background: "#fdd835" }} />
                <h3>Smart DOM Restoration</h3>
                <p>
                  Contextual prefix and suffix anchoring automatically re-applies
                  your highlights on reload—even on dynamic pages and single-page
                  apps.
                </p>
              </article>

              <article className="feature-card">
                <span className="feature-accent" style={{ background: "#66bb6a" }} />
                <h3>Local-First &amp; Exportable</h3>
                <p>
                  Runs offline with browser storage by default. Copy filtered
                  highlights as clean Markdown or export/import full JSON backups
                  anytime.
                </p>
              </article>

              <article className="feature-card">
                <span className="feature-accent" style={{ background: "#42a5f5" }} />
                <h3>Optional Cloud Sync</h3>
                <p>
                  Sign in to sync highlights across browsers and search, filter,
                  or edit your entire reading library from this web dashboard.
                </p>
              </article>
            </div>
          </section>
        </main>

        <footer className="landing-footer">
          <div className="landing-footer-inner">
            <span>
              <strong>JotLine</strong> · Web highlighter &amp; notes
            </span>
            <div className="landing-footer-links">
              <a href={CHROME_STORE_URL} target="_blank" rel="noreferrer">
                Chrome Web Store
              </a>
              <a href={EDGE_ADDONS_URL} target="_blank" rel="noreferrer">
                Edge Add-ons
              </a>
              <a href={FIREFOX_ADDON_URL} target="_blank" rel="noreferrer">
                Firefox Add-ons
              </a>
              <a href="/privacy.html">Privacy</a>
            </div>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <span className="brand-title">
            Jot<span>Line</span>
          </span>
          <span className="stats-pill">
            {pageList.length} {pageList.length === 1 ? "page" : "pages"} ·{" "}
            {highlights.length} {highlights.length === 1 ? "highlight" : "highlights"}
          </span>
        </div>

        <div className="topbar-right">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setShowCreateForm((v) => !v)}
          >
            {showCreateForm ? "Close Form" : "+ Add Highlight"}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={loadLibrary}
            disabled={loading}
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
          <span className="user-email">{auth.email}</span>
          <button type="button" className="btn btn-sm" onClick={handleSignOut}>
            Sign Out
          </button>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <div className="sidebar-heading">Library</div>
          <button
            type="button"
            className={`page-nav-item${selectedPageKey === "ALL" ? " active" : ""}`}
            onClick={() => setSelectedPageKey("ALL")}
          >
            <span className="page-nav-main">
              <span className="page-nav-title">All Highlights</span>
            </span>
            <span className="count-badge">{highlights.length}</span>
          </button>

          {pageList.length > 0 && <div className="sidebar-heading">Saved Pages</div>}

          {pageList.map((page) => (
            <button
              key={page.pageKey}
              type="button"
              className={`page-nav-item${
                selectedPageKey === page.pageKey ? " active" : ""
              }`}
              onClick={() => setSelectedPageKey(page.pageKey)}
              title={page.title}
            >
              <span className="page-nav-main">
                <FaviconBadge src={page.faviconUrl} title={page.title} />
                <span className="page-nav-title">{page.title}</span>
              </span>
              <span className="count-badge">{page.count}</span>
            </button>
          ))}
        </aside>

        <main className="main-col">
          {errorBanner && <div className="banner is-error">{errorBanner}</div>}

          {showCreateForm && (
            <form className="panel-box" onSubmit={handleCreateHighlight}>
              <div className="page-header-row">
                <h2>Add Highlight</h2>
              </div>

              <div className="create-form-grid">
                <div className="field">
                  <label htmlFor="new-url">Page URL *</label>
                  <input
                    id="new-url"
                    type="text"
                    className="input"
                    placeholder="https://docs.spring.io/..."
                    value={newUrl}
                    onChange={(e) => setNewUrl(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="new-title">Page Title</label>
                  <input
                    id="new-title"
                    type="text"
                    className="input"
                    placeholder="Optional page title"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="new-text">Highlighted Quote *</label>
                <textarea
                  id="new-text"
                  className="textarea"
                  placeholder="Paste or type the quote you want to save..."
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                />
              </div>

              <div className="create-form-grid">
                <div className="field">
                  <label htmlFor="new-note">Note</label>
                  <input
                    id="new-note"
                    type="text"
                    className="input"
                    placeholder="Optional note"
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="new-tags">Tags (comma-separated)</label>
                  <input
                    id="new-tags"
                    type="text"
                    className="input"
                    placeholder="java, spring, interview"
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                  />
                </div>
              </div>

              <div className="create-options-row">
                <div className="color-dots">
                  {DEFAULT_PALETTE.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`color-dot${newColor === hex ? " active" : ""}`}
                      style={{ backgroundColor: hex }}
                      onClick={() => setNewColor(hex)}
                    />
                  ))}
                  <select
                    className="select"
                    style={{ width: "auto" }}
                    value={newStyle}
                    onChange={(e) => setNewStyle(e.target.value)}
                  >
                    <option value="highlight">Highlight</option>
                    <option value="underline">Underline</option>
                  </select>
                </div>

                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setShowCreateForm(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={creating}
                  >
                    {creating ? "Saving..." : "Save Highlight"}
                  </button>
                </div>
              </div>
            </form>
          )}

          <section className="panel-box">
            <div className="page-header-row">
              <div className="page-header-info">
                <h2>{activePage ? activePage.title : "All Highlights"}</h2>
                {activePage && (
                  <a
                    className="page-header-url"
                    href={activePage.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {activePage.url}
                  </a>
                )}
              </div>

              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!filteredHighlights.length}
                  onClick={handleCopyMarkdown}
                >
                  {copiedLabel}
                </button>
                {activePage?.id && (
                  <button
                    type="button"
                    className={`btn-danger-ghost${confirmPageDelete ? " confirming" : ""}`}
                    onClick={handleDeleteCurrentPage}
                  >
                    {confirmPageDelete ? "Confirm Delete Page?" : "Delete Page"}
                  </button>
                )}
              </div>
            </div>

            <div className="filter-grid">
              <input
                type="search"
                className="input"
                placeholder="Search quotes, notes, pages, tags..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                className="select"
                value={styleFilter}
                onChange={(e) => setStyleFilter(e.target.value)}
              >
                <option value="all">All styles</option>
                <option value="highlight">Highlight</option>
                <option value="underline">Underline</option>
              </select>
              <select
                className="select"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
              >
                <option value="all">All tags ({availableTags.length})</option>
                {availableTags.map((tag) => (
                  <option key={tag} value={tag}>
                    #{tag}
                  </option>
                ))}
              </select>
            </div>

            <div className="color-row">
              <div className="color-dots">
                <button
                  type="button"
                  className={`color-all-btn${colorFilter === "all" ? " active" : ""}`}
                  onClick={() => setColorFilter("all")}
                >
                  All
                </button>
                {availableColors.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`color-dot${colorFilter === hex ? " active" : ""}`}
                    style={{ backgroundColor: hex }}
                    title={`Filter by ${hex}`}
                    onClick={() =>
                      setColorFilter((prev) => (prev === hex ? "all" : hex))
                    }
                  />
                ))}
              </div>

              {filtersActive && (
                <button type="button" className="clear-link" onClick={clearFilters}>
                  Clear filters
                </button>
              )}
            </div>
          </section>

          {loading && !highlights.length ? (
            <div className="empty-state">Loading your highlights...</div>
          ) : !filteredHighlights.length ? (
            <div className="empty-state">
              {highlights.length
                ? "No highlights match your current filters."
                : "No highlights yet. Highlight any webpage with the browser extension or click '+ Add Highlight' above."}
            </div>
          ) : (
            <div className="cards-list">
              {filteredHighlights.map((item) => (
                <HighlightCard
                  key={item.id}
                  item={item}
                  showSource={selectedPageKey === "ALL"}
                  onSelectPage={(pageKey) => setSelectedPageKey(pageKey)}
                  onSelectTag={(tag) =>
                    setTagFilter((prev) => (prev === tag ? "all" : tag))
                  }
                  onPatch={handlePatchHighlight}
                  onDelete={handleDeleteHighlight}
                />
              ))}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
