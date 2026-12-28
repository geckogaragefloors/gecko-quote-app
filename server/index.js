import express from "express";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import { findColor, pricesFromSqft } from "../shared/brand.js";
import {
  addWebhookLog,
  approveQuote,
  createQuote,
  getQuoteBySlug,
  getSetting,
  listQuotes,
  listWebhookLogs,
  nextEstimateNumber,
  openDatabase,
  recordView,
  setSetting,
  toPublicQuote,
} from "./db.js";
import { buildEstimateEmail } from "./email.js";
import { approvalPayload, assertWebhookUrl, postJsonWebhook, testPayload } from "./webhooks.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(root, "dist");

export function createApp(options = {}) {
  const dbPath = options.dbPath || process.env.DB_PATH || path.join(root, "data", "gecko.db");
  const allowPrivate = Boolean(options.allowPrivateWebhooks || process.env.WEBHOOK_ALLOW_PRIVATE === "1");
  const db = openDatabase(dbPath);
  const app = express();
  const streams = new Set();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "100kb" }));
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });

  function originOf(req) {
    const proto = String(req.get("x-forwarded-proto") || req.protocol || "http").split(",")[0].trim();
    const host = String(req.get("x-forwarded-host") || req.get("host") || "localhost").split(",")[0].trim();
    return `${proto}://${host}`;
  }

  function notify(type, quote) {
    const body = `event: ${type}\ndata: ${JSON.stringify({
      type,
      quoteId: quote?.id || null,
      slug: quote?.slug || null,
    })}\n\n`;
    for (const stream of streams) stream.write(body);
  }

  function requireAdmin(req, res, next) {
    const expected = getSetting(db, "admin_code");
    if (!expected) return next();
    const got = req.get("x-admin-code") || "";
    const a = Buffer.from(String(got));
    const b = Buffer.from(String(expected));
    const match = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!match) {
      return res.status(401).json({ error: "Enter the staff access code to open the dashboard." });
    }
    return next();
  }

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/events", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    res.write("event: hello\ndata: {\"type\":\"hello\"}\n\n");
    streams.add(res);
    const timer = setInterval(() => res.write(": ping\n\n"), 25000);
    req.on("close", () => {
      clearInterval(timer);
      streams.delete(res);
    });
  });

  app.get("/api/quotes/:slug", (req, res) => {
    const quote = getQuoteBySlug(db, req.params.slug);
    if (!quote) return res.status(404).json({ error: "We couldn't find that estimate." });
    return res.json(toPublicQuote(quote));
  });

  app.post("/api/quotes/:slug/view", (req, res) => {
    const quote = recordView(db, req.params.slug);
    if (!quote) return res.status(404).json({ error: "We couldn't find that estimate." });
    notify("viewed", quote);
    return res.json(toPublicQuote(quote));
  });

  app.post("/api/quotes/:slug/approve", (req, res) => {
    const body = req.body || {};
    const approverName = String(body.approverName || "").trim();
    const tier = String(body.tier || "");
    const colorId = String(body.colorId || "");
    const customerNotes = String(body.customerNotes || "").trim().slice(0, 2000);
    if (!body.accepted) {
      return res.status(400).json({ error: "Check the box to approve this estimate." });
    }
    if (approverName.length < 2) {
      return res.status(400).json({ error: "Please type your full name." });
    }
    if (!["good", "better", "best"].includes(tier)) {
      return res.status(400).json({ error: "Please choose Good, Better, or Best." });
    }
    if (!findColor(colorId)) {
      return res.status(400).json({ error: "Please choose a color." });
    }
    const result = approveQuote(db, req.params.slug, { approverName, tier, colorId, customerNotes });
    if (result.error === "missing") return res.status(404).json({ error: "We couldn't find that estimate." });
    if (result.error === "already") {
      return res.status(409).json({
        error: "This estimate is already approved.",
        quote: toPublicQuote(result.quote),
      });
    }
    const quote = result.quote;
    notify("approved", quote);
    const webhookUrl = getSetting(db, "webhook_url");
    if (webhookUrl) {
      const payload = approvalPayload(quote, { quoteUrl: `${originOf(req)}/quote/${quote.slug}` });
      postJsonWebhook(webhookUrl, payload, { allowPrivate })
        .then((delivery) => {
          addWebhookLog(db, {
            quoteId: quote.id,
            event: "quote.approved",
            url: webhookUrl,
            ok: delivery.ok,
            httpStatus: delivery.status,
            responseBody: delivery.body,
            error: delivery.error,
            payload,
          });
          notify("webhook", quote);
        })
        .catch((error) => {
          addWebhookLog(db, {
            quoteId: quote.id,
            event: "quote.approved",
            url: webhookUrl,
            ok: false,
            httpStatus: 0,
            responseBody: "",
            error: error.message || "Webhook failed.",
            payload,
          });
          notify("webhook", quote);
        });
    }
    return res.json(toPublicQuote(quote));
  });

  app.get("/api/admin/quotes", requireAdmin, (req, res) => {
    const origin = originOf(req);
    const quotes = listQuotes(db).map((quote) => ({
      ...quote,
      emailDraft: buildEstimateEmail(quote, origin),
    }));
    res.json({ quotes });
  });

  app.post("/api/admin/quotes", requireAdmin, (req, res) => {
    const parsed = parseQuoteInput(req.body || {});
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const quote = createQuote(db, { ...parsed.value, estimateNumber: nextEstimateNumber(db) });
    notify("created", quote);
    const draft = buildEstimateEmail(quote, originOf(req));
    return res.status(201).json({ ...quote, emailDraft: draft });
  });

  app.get("/api/admin/settings", requireAdmin, (_req, res) => {
    res.json({
      webhookUrl: getSetting(db, "webhook_url"),
      hasAdminCode: Boolean(getSetting(db, "admin_code")),
      logs: listWebhookLogs(db),
    });
  });

  app.put("/api/admin/settings", requireAdmin, async (req, res) => {
    const body = req.body || {};
    if (Object.prototype.hasOwnProperty.call(body, "webhookUrl")) {
      const webhookUrl = String(body.webhookUrl ?? "").trim();
      if (webhookUrl) {
        try {
          await assertWebhookUrl(webhookUrl, { allowPrivate });
        } catch (error) {
          return res.status(400).json({ error: error.message });
        }
      }
      setSetting(db, "webhook_url", webhookUrl);
    }
    if (Object.prototype.hasOwnProperty.call(body, "adminCode")) {
      setSetting(db, "admin_code", String(body.adminCode || "").trim());
    }
    return res.json({
      webhookUrl: getSetting(db, "webhook_url"),
      hasAdminCode: Boolean(getSetting(db, "admin_code")),
      logs: listWebhookLogs(db),
    });
  });

  app.post("/api/admin/webhook-test", requireAdmin, async (req, res) => {
    const webhookUrl = String((req.body || {}).webhookUrl || getSetting(db, "webhook_url") || "").trim();
    if (!webhookUrl) return res.status(400).json({ error: "Paste a HighLevel webhook URL first." });
    const payload = testPayload();
    let delivery;
    try {
      delivery = await postJsonWebhook(webhookUrl, payload, { allowPrivate });
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    addWebhookLog(db, {
      quoteId: null,
      event: "webhook.test",
      url: webhookUrl,
      ok: delivery.ok,
      httpStatus: delivery.status,
      responseBody: delivery.body,
      error: delivery.error,
      payload,
    });
    notify("webhook", null);
    return res.json({
      ok: delivery.ok,
      httpStatus: delivery.status,
      error: delivery.error,
      logs: listWebhookLogs(db),
    });
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found." });
  });

  const indexFile = path.join(distDir, "index.html");
  if (existsSync(indexFile)) {
    app.use(express.static(distDir, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
      },
    }));
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(indexFile);
    });
  }

  app.use((error, _req, res, _next) => {
    if (error?.type === "entity.parse.failed") {
      return res.status(400).json({ error: "That request could not be read." });
    }
    console.error(error);
    return res.status(500).json({ error: "Something went wrong on our side. Please call Jacob at 480-208-5719." });
  });

  return { app, db };
}

function parseQuoteInput(body) {
  const customerName = String(body.customerName || "").trim();
  const email = String(body.email || "").trim();
  const phone = String(body.phone || "").trim();
  const address = String(body.address || "").trim();
  const garageLabel = String(body.garageLabel || "").trim();
  const sqft = Math.round(Number(body.sqft));
  const hybridRate = body.hybridRate == null || body.hybridRate === "" ? 0.25 : Number(body.hybridRate);
  if (customerName.length < 2) return { error: "Enter the customer's name." };
  if (customerName.length > 120) return { error: "That name is too long." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email address does not look complete." };
  if (!garageLabel) return { error: "Enter a garage size, such as 2-Car Garage." };
  if (!Number.isFinite(sqft) || sqft < 40 || sqft > 20000) {
    return { error: "Enter the garage size in square feet." };
  }
  if (!Number.isFinite(hybridRate) || hybridRate < 0 || hybridRate > 50) {
    return { error: "Enter the Hybrid Stone price per square foot." };
  }
  const auto = pricesFromSqft(sqft, hybridRate);
  const priceGood = moneyOr(body.priceGood, auto.priceGood);
  const priceBetter = moneyOr(body.priceBetter, auto.priceBetter);
  const priceBest = moneyOr(body.priceBest, auto.priceBest);
  const hybridUpcharge = moneyOr(body.hybridUpcharge, auto.hybridUpcharge);
  for (const amount of [priceGood, priceBetter, priceBest, hybridUpcharge]) {
    if (amount == null || amount < 0 || amount > 1000000) return { error: "Check the prices. Use whole dollar amounts." };
  }
  return {
    value: {
      customerName,
      email,
      phone: phone.slice(0, 40),
      address: address.slice(0, 200),
      garageLabel: garageLabel.slice(0, 80),
      sqft,
      priceGood,
      priceBetter,
      priceBest,
      hybridRate,
      hybridUpcharge,
      internalNotes: String(body.internalNotes || "").trim().slice(0, 2000),
      customerMessage: String(body.customerMessage || "").trim().slice(0, 1000),
    },
  };
}

function moneyOr(value, fallback) {
  if (value == null || value === "") return fallback;
  const number = Number(String(value).replace(/[$,\s]/g, ""));
  if (!Number.isFinite(number)) return null;
  return Math.round(number);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 3000);
  const { app } = createApp();
  app.listen(port, "0.0.0.0", () => {
    console.log(`Gecko proposals listening on http://0.0.0.0:${port}`);
  });
}
