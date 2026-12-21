import { handleStaticPreviewRequest } from "./staticPreviewData";

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const API_BASE = RAW_API_BASE || "/api";

const TOKEN_KEY = "placement_ai_token";
const LLM_OVERRIDE_KEY = "placement_ai_llm_override";
const STATIC_HOST_KEY = "placement_ai_static_host";

export function isStaticHostMode() {
  return sessionStorage.getItem(STATIC_HOST_KEY) === "1";
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getSessionLlmConfig() {
  try {
    const raw = sessionStorage.getItem(LLM_OVERRIDE_KEY);
    return raw ? JSON.parse(raw) : { provider: "gemini", model: "gemini-flash-latest", apiKey: "" };
  } catch {
    return { provider: "gemini", model: "gemini-flash-latest", apiKey: "" };
  }
}

export function setSessionLlmConfig(cfg) {
  sessionStorage.setItem(LLM_OVERRIDE_KEY, JSON.stringify(cfg));
}

function buildHeaders(extraHeaders = {}, isFormData = false) {
  const headers = { ...extraHeaders };
  if (!isFormData && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const token = getStoredToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const llm = getSessionLlmConfig();
  if (llm?.apiKey) {
    headers["X-LLM-Api-Key"] = llm.apiKey;
  }
  if (llm?.provider) {
    headers["X-LLM-Provider"] = llm.provider;
  }
  if (llm?.model) {
    headers["X-LLM-Model"] = llm.model;
  }
  return headers;
}

export async function apiRequest(path, options = {}) {
  const { method = "GET", body, headers = {}, rawResponse = false } = options;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const url = `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
  const canUseStaticFallback = !RAW_API_BASE && !(body instanceof FormData);

  let response;
  try {
    response = await fetch(url, {
      method,
      headers: buildHeaders(headers, isFormData),
      body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (networkErr) {
    if (canUseStaticFallback && (isStaticHostMode() || window.location.hostname !== "127.0.0.1")) {
      sessionStorage.setItem(STATIC_HOST_KEY, "1");
      return handleStaticPreviewRequest(path, method, body);
    }
    throw networkErr;
  }

  if (rawResponse) {
    if (!response.ok) {
      let msg = `Request failed (${response.status})`;
      try {
        const err = await response.json();
        msg = err.detail || msg;
      } catch {}
      throw new Error(msg);
    }
    return response;
  }

  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  const text = await response.text();
  const looksLikeSpaHtml =
    contentType.includes("text/html") || /^\s*<!doctype\s+html/i.test(text);
  const looksLikeStaticNoBackend =
    looksLikeSpaHtml || (!contentType.includes("application/json") && response.status >= 404);

  if (canUseStaticFallback && looksLikeStaticNoBackend) {
    sessionStorage.setItem(STATIC_HOST_KEY, "1");
    return handleStaticPreviewRequest(path, method, body);
  }
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }

  if (contentType.includes("application/json") && !data?.netlify_serverless) {
    sessionStorage.removeItem(STATIC_HOST_KEY);
  }

  if (!response.ok) {
    const err = new Error(data?.detail || `Request failed with status ${response.status}`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

async function saveResponseBlob(res, filename) {
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  get: (path) => apiRequest(path, { method: "GET" }),
  post: (path, body) => apiRequest(path, { method: "POST", body }),
  put: (path, body) => apiRequest(path, { method: "PUT", body }),
  patch: (path, body) => apiRequest(path, { method: "PATCH", body }),
  delete: (path) => apiRequest(path, { method: "DELETE" }),
  upload: (path, formData) => apiRequest(path, { method: "POST", body: formData }),
  downloadBlob: async (path, filename) => {
    const res = await apiRequest(path, { method: "GET", rawResponse: true });
    await saveResponseBlob(res, filename);
  },
  downloadPostBlob: async (path, body, filename) => {
    const res = await apiRequest(path, { method: "POST", body, rawResponse: true });
    await saveResponseBlob(res, filename);
  },
};
