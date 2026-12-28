import { lookup } from "node:dns/promises";
import net from "node:net";
import { TIERS } from "../shared/brand.js";

export function approvalPayload(quote, { test = false, quoteUrl = "" } = {}) {
  const tier = TIERS[quote.approvedTier] || TIERS.better;
  return {
    event: test ? "webhook.test" : "quote.approved",
    test,
    customerName: quote.customerName,
    email: quote.email || "",
    phone: quote.phone || "",
    tier: tier.level,
    tierName: tier.name,
    color: quote.colorName || "",
    hybridStone: Boolean(quote.hybridSelected),
    total: quote.approvedTotal ?? quote.priceBetter,
    timestamp: quote.approvedAt || new Date().toISOString(),
    estimateNumber: quote.estimateNumber,
    address: quote.address || "",
    garage: `${quote.garageLabel} · ${quote.sqft} sq ft`,
    notes: quote.customerNotes || "",
    quoteUrl,
  };
}

export function testPayload() {
  return {
    event: "webhook.test",
    test: true,
    customerName: "Sample Customer",
    email: "sample.customer@example.com",
    phone: "480-555-0100",
    tier: "Better",
    tierName: "Gecko Signature Full Flake System",
    color: "California Gray",
    hybridStone: false,
    total: 2300,
    timestamp: new Date().toISOString(),
    estimateNumber: "TEST-WEBHOOK",
    address: "Queen Creek, AZ",
    garage: "2-Car Garage · 460 sq ft",
    notes: "This is a test from the Gecko admin dashboard. It is not a real approval.",
    quoteUrl: "",
  };
}

export async function assertWebhookUrl(raw, { allowPrivate = false } = {}) {
  let url;
  try {
    url = new URL(String(raw || "").trim());
  } catch {
    throw new Error("Enter a full webhook URL, starting with https://");
  }
  if (url.username || url.password) {
    throw new Error("Remove the username and password from the webhook URL.");
  }
  if (allowPrivate) {
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new Error("The webhook URL needs to start with http:// or https://");
    }
    return url.toString();
  }
  if (url.protocol !== "https:") {
    throw new Error("Use an https:// webhook URL from HighLevel.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const ips = net.isIP(host) ? [host] : (await lookup(host, { all: true })).map((row) => row.address);
  if (!ips.length) throw new Error("Could not look up that webhook address.");
  if (ips.some(isPrivateIp)) {
    throw new Error("That address points to a private network. Paste the public HighLevel webhook URL.");
  }
  return url.toString();
}

export async function postJsonWebhook(rawUrl, payload, options) {
  const url = await assertWebhookUrl(rawUrl, options);
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/plain, */*",
        "User-Agent": "GeckoGarageFloors-Proposals/1.0",
      },
      body: JSON.stringify(payload),
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
  } catch (error) {
    const message = error?.name === "TimeoutError" ? "The webhook took too long to answer." : "Could not reach the webhook.";
    return { ok: false, status: 0, body: "", error: message };
  }
  if (response.status >= 300 && response.status < 400) {
    return {
      ok: false,
      status: response.status,
      body: "",
      error: "The webhook redirected. Paste the final HighLevel URL.",
    };
  }
  const body = (await response.text()).slice(0, 500);
  return {
    ok: response.ok,
    status: response.status,
    body,
    error: response.ok ? "" : `HighLevel answered with HTTP ${response.status}.`,
  };
}

function isPrivateIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (version === 6) {
    const value = ip.toLowerCase();
    if (value === "::1" || value.startsWith("fe80:") || value.startsWith("fc") || value.startsWith("fd")) return true;
    if (value.startsWith("::ffff:")) return isPrivateIp(value.slice(7));
  }
  return false;
}
