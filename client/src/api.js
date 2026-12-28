const CODE_KEY = "gecko-admin-code";

export function getAdminCode() {
  return sessionStorage.getItem(CODE_KEY) || "";
}

export function setAdminCode(code) {
  if (code) sessionStorage.setItem(CODE_KEY, code);
  else sessionStorage.removeItem(CODE_KEY);
}

async function send(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
  if (options.admin) headers["x-admin-code"] = getAdminCode();
  const response = await fetch(url, { ...options, headers });
  const text = await response.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: text };
    }
  }
  if (!response.ok) {
    const error = new Error(body?.error || "Something went wrong. Please try again.");
    error.status = response.status;
    error.body = body;
    throw error;
  }
  return body;
}

export function getQuote(slug) {
  return send(`/api/quotes/${encodeURIComponent(slug)}`);
}

export function recordView(slug) {
  return send(`/api/quotes/${encodeURIComponent(slug)}/view`, { method: "POST", body: "{}" });
}

export function approveQuote(slug, payload) {
  return send(`/api/quotes/${encodeURIComponent(slug)}/approve`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listQuotes() {
  return send("/api/admin/quotes", { admin: true });
}

export function createQuote(payload) {
  return send("/api/admin/quotes", { method: "POST", admin: true, body: JSON.stringify(payload) });
}

export function getSettings() {
  return send("/api/admin/settings", { admin: true });
}

export function saveSettings(payload) {
  return send("/api/admin/settings", { method: "PUT", admin: true, body: JSON.stringify(payload) });
}

export function testWebhook(webhookUrl) {
  return send("/api/admin/webhook-test", {
    method: "POST",
    admin: true,
    body: JSON.stringify({ webhookUrl }),
  });
}
