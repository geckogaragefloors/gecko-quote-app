import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pricesFromSqft } from "../shared/brand.js";
import { createApp } from "./index.js";

const prices = pricesFromSqft(460, 0.25);
assert.deepEqual(prices, { priceGood: 2150, priceBetter: 2300, priceBest: 2600, hybridUpcharge: 115 });

const dir = mkdtempSync(path.join(tmpdir(), "gecko-"));
const { app, db } = createApp({ dbPath: path.join(dir, "gecko.db"), allowPrivateWebhooks: true });
const server = http.createServer(app);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

const hookHits = [];
const hook = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => {
    raw += chunk;
  });
  req.on("end", () => {
    hookHits.push(JSON.parse(raw || "{}"));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end('{"ok":true}');
  });
});
await new Promise((resolve) => hook.listen(0, "127.0.0.1", resolve));
const hookUrl = `http://127.0.0.1:${hook.address().port}/hook`;

async function api(pathname, options = {}) {
  const response = await fetch(base + pathname, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, body };
}

const health = await api("/api/health");
assert.equal(health.status, 200);

const sample = await api("/api/quotes/sample-customer");
assert.equal(sample.status, 200);
assert.equal(sample.body.customerName, "Sample Customer");
assert.equal(sample.body.priceBetter, 2300);
assert.equal(sample.body.status, "pending");
assert.equal(sample.body.internalNotes, undefined);

const viewed = await api("/api/quotes/sample-customer/view", { method: "POST", body: "{}" });
assert.equal(viewed.body.viewCount, 1);
assert.equal(viewed.body.status, "viewed");

const missingColor = await api("/api/quotes/sample-customer/approve", {
  method: "POST",
  body: JSON.stringify({ accepted: true, approverName: "Sample Customer", tier: "better", colorId: "nope" }),
});
assert.equal(missingColor.status, 400);

const approved = await api("/api/quotes/keller-residence/approve", {
  method: "POST",
  body: JSON.stringify({
    accepted: true,
    approverName: "Someone Else",
    tier: "best",
    colorId: "carbon",
    customerNotes: "Should not replace",
  }),
});
assert.equal(approved.status, 409);
assert.equal(approved.body.quote.colorName, "Sandstone");
assert.equal(approved.body.quote.approvedTotal, 2520);

const fresh = await api("/api/admin/quotes", {
  method: "POST",
  body: JSON.stringify({
    customerName: "Helen Brooks",
    email: "helen.brooks@example.com",
    phone: "480-555-0199",
    address: "88 E Ocotillo Rd, Queen Creek, AZ 85142",
    garageLabel: "2-Car Garage",
    sqft: 460,
    internalNotes: "Side door sticks.",
  }),
});
assert.equal(fresh.status, 201);
assert.equal(fresh.body.priceGood, 2150);
assert.equal(fresh.body.estimateNumber, "GF-1043");
assert.match(fresh.body.emailDraft.body, /Thank you for taking the time to meet with me today/);
assert.match(fresh.body.emailDraft.body, /I look forward to hopefully doing business with you!/);
assert.match(fresh.body.emailDraft.subject, /88 E Ocotillo Rd/);
assert.match(fresh.body.emailDraft.body, new RegExp(`/quote/${fresh.body.slug}`));

const yes = await api(`/api/quotes/${fresh.body.slug}/approve`, {
  method: "POST",
  body: JSON.stringify({
    accepted: true,
    approverName: "Helen Brooks",
    tier: "best",
    colorId: "sandstone",
    customerNotes: "Thursday morning",
  }),
});
assert.equal(yes.status, 200);
assert.equal(yes.body.status, "approved");
assert.equal(yes.body.hybridSelected, true);
assert.equal(yes.body.approvedTotal, 2600 + 115);
assert.equal(yes.body.colorName, "Sandstone");
assert.equal(yes.body.approvedTier, "best");

const again = await api(`/api/quotes/${fresh.body.slug}/approve`, {
  method: "POST",
  body: JSON.stringify({
    accepted: true,
    approverName: "Helen Brooks",
    tier: "good",
    colorId: "raven",
  }),
});
assert.equal(again.status, 409);

const list = await api("/api/admin/quotes");
const helen = list.body.quotes.find((quote) => quote.slug === fresh.body.slug);
assert.equal(helen.internalNotes, "Side door sticks.");
assert.equal(helen.customerNotes, "Thursday morning");
const keller = list.body.quotes.find((quote) => quote.slug === "keller-residence");
assert.equal(keller.hybridSelected, true);
assert.equal(keller.status, "approved");

const saved = await api("/api/admin/settings", {
  method: "PUT",
  body: JSON.stringify({ webhookUrl: hookUrl, adminCode: "" }),
});
assert.equal(saved.status, 200);

const tested = await api("/api/admin/webhook-test", {
  method: "POST",
  body: JSON.stringify({ webhookUrl: hookUrl }),
});
assert.equal(tested.status, 200, JSON.stringify(tested.body));
assert.equal(tested.body.ok, true);
assert.equal(hookHits.at(-1).test, true);
assert.equal(hookHits.at(-1).customerName, "Sample Customer");

const badHook = await api("/api/admin/settings", {
  method: "PUT",
  body: JSON.stringify({ webhookUrl: "notaurl", adminCode: "" }),
});
assert.equal(badHook.status, 400);

await new Promise((resolve) => hook.close(resolve));
await new Promise((resolve) => server.close(resolve));
db.close();
console.log("API tests passed");
