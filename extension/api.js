const JOTLINE_API_BASE = "https://jotline-backend.onrender.com/api";
const JOTLINE_AUTH_KEY = "jotline_auth";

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
  const auth = await getAuth();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };

  if (auth?.token && !options.skipAuth) {
    headers["Authorization"] = `Bearer ${auth.token}`;
  }

  const res = await fetch(`${JOTLINE_API_BASE}${path}`, {
    ...options,
    headers
  });

  if (res.status === 401 && !options.skipAuth) {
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

  async register(email, password) {
    const data = await apiRequest("/auth/register", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email, password })
    });
    await setAuth(data);
    return data;
  },

  async login(email, password) {
    const data = await apiRequest("/auth/login", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email, password })
    });
    await setAuth(data);
    return data;
  },

  async me() {
    return apiRequest("/auth/me");
  },

  async createHighlight(payload) {
    return apiRequest("/highlights", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  },

  async getHighlights(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && String(val).trim() !== "") {
        qs.set(key, val);
      }
    });
    const query = qs.toString();
    return apiRequest(`/highlights${query ? `?${query}` : ""}`);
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

  async getPages(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== null && String(val).trim() !== "") {
        qs.set(key, val);
      }
    });
    const query = qs.toString();
    return apiRequest(`/pages${query ? `?${query}` : ""}`);
  },

  async deletePage(pageId) {
    return apiRequest(`/pages/${encodeURIComponent(pageId)}`, {
      method: "DELETE"
    });
  }
};