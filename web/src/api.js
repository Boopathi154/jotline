const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8080/api").replace(/\/$/, "");
const AUTH_KEY = "jotline_web_auth";

export function getStoredAuth() {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredAuth(auth) {
  localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
}

export function clearStoredAuth() {
  localStorage.removeItem(AUTH_KEY);
}

async function apiRequest(path, options = {}) {
  const auth = getStoredAuth();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };

  if (auth?.token && !options.skipAuth) {
    headers["Authorization"] = `Bearer ${auth.token}`;
  }

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers
    });
  } catch {
    throw new Error("Cannot reach the JotLine server. Make sure Spring Boot is running on localhost:8080.");
  }

  if (res.status === 401 && !options.skipAuth) {
    clearStoredAuth();
    const err = new Error("Session expired. Please sign in again.");
    err.status = 401;
    throw err;
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      message = errBody.message || errBody.error || message;
    } catch {
      // keep fallback message if response is not JSON
    }
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }

  if (res.status === 204) {
    return null;
  }

  return res.json();
}

export const JotLineAPI = {
  async register(email, password) {
    const data = await apiRequest("/auth/register", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email, password })
    });
    setStoredAuth(data);
    return data;
  },

  async login(email, password) {
    const data = await apiRequest("/auth/login", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email, password })
    });
    setStoredAuth(data);
    return data;
  },
    async forgotPassword(email) {
    return apiRequest("/auth/forgot-password", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email })
    });
  },

  async resetPassword(email, code, newPassword) {
    return apiRequest("/auth/reset-password", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email, code, newPassword })
    });
  },
  async getHighlights() {
    return apiRequest("/highlights");
  },

  async createHighlight(payload) {
    return apiRequest("/highlights", {
      method: "POST",
      body: JSON.stringify(payload)
    });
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

  async getPages() {
    return apiRequest("/pages");
  },

  async deletePage(pageId) {
    return apiRequest(`/pages/${encodeURIComponent(pageId)}`, {
      method: "DELETE"
    });
  }
};