const JOTLINE_API_BASE = "https://jotline-backend.onrender.com/api";
const JOTLINE_AUTH_KEY = "jotline_auth";
const DEFAULT_TIMEOUT_MS = 75000;
const SLOW_SERVER_DELAY_MS = 3500;

async function getAuth() {
  const data = await chrome.storage.local.get(JOTLINE_AUTH_KEY);
  return data[JOTLINE_AUTH_KEY] || null;
}

async function setAuth(auth) {
  await chrome.storage.local.set({ [JOTLINE_AUTH_KEY]: auth });
}

async function clearAuth() {
  await chrome.storage.local.remove(JOTLINE_AUTH_KEY);
}

async function apiRequest(path, options = {}) {
  const {
    skipAuth = false,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    onSlow = null,
    headers: customHeaders = {},
    ...fetchOptions
  } = options;

  const auth = await getAuth();
  const headers = {
    "Content-Type": "application/json",
    ...customHeaders
  };

  if (auth?.token && !skipAuth) {
    headers["Authorization"] = `Bearer ${auth.token}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const slowTimer =
    typeof onSlow === "function" ? setTimeout(() => onSlow(), SLOW_SERVER_DELAY_MS) : null;

  let res;
  try {
    res = await fetch(`${JOTLINE_API_BASE}${path}`, {
      ...fetchOptions,
      headers,
      signal: controller.signal
    });
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error("Server took too long to wake up. Please try again.");
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    if (slowTimer) clearTimeout(slowTimer);
  }

  if (res.status === 401 && !skipAuth) {
    await clearAuth();
    throw new Error("Session expired. Please sign in again.");
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      message = errBody.message || errBody.error || message;
    } catch (_) {
      // keep fallback message if response isn't JSON
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return null;
  }

  return res.json();
}

globalThis.JotLineAPI = {
  getAuth,
  clearAuth,

  wakeServer() {
    fetch(`${JOTLINE_API_BASE}/health`, { method: "GET" }).catch(() => {});
  },

  async register(email, password, requestOpts = {}) {
    const data = await apiRequest("/auth/register", {
      ...requestOpts,
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email, password })
    });
    await setAuth(data);
    return data;
  },

  async login(email, password, requestOpts = {}) {
    const data = await apiRequest("/auth/login", {
      ...requestOpts,
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email, password })
    });
    await setAuth(data);
    return data;
  },

    async forgotPassword(email, requestOpts = {}) {
    return apiRequest("/auth/forgot-password", {
      ...requestOpts,
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email })
    });
  },

  async resetPassword(email, code, newPassword, requestOpts = {}) {
    return apiRequest("/auth/reset-password", {
      ...requestOpts,
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email, code, newPassword })
    });
  },


  async me(requestOpts = {}) {
    return apiRequest("/auth/me", requestOpts);
  },

  async createHighlight(payload) {
    return apiRequest("/highlights", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  },

  async getHighlights(params = {}, requestOpts = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && String(val).trim() !== "") {
        qs.set(key, val);
      }
    });
    const query = qs.toString();
    return apiRequest(`/highlights${query ? `?${query}` : ""}`, requestOpts);
  },

  async updateHighlight(id, patch) {
    return apiRequest(`/highlights/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(patch)
    });
  },

  async deleteHighlight(id) {
    return apiRequest(`/highlights/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
  },

  async getPages(params = {}, requestOpts = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && String(val).trim() !== "") {
        qs.set(key, val);
      }
    });
    const query = qs.toString();
    return apiRequest(`/pages${query ? `?${query}` : ""}`, requestOpts);
  },

  async deletePage(pageId) {
    return apiRequest(`/pages/${encodeURIComponent(pageId)}`, {
      method: "DELETE"
    });
  }
};
