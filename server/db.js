import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { findColor } from "../shared/brand.js";

const QUOTE_COLUMNS = `
  id INTEGER PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  estimate_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  garage_label TEXT NOT NULL,
  sqft INTEGER NOT NULL,
  price_good INTEGER NOT NULL,
  price_better INTEGER NOT NULL,
  price_best INTEGER NOT NULL,
  hybrid_rate REAL NOT NULL DEFAULT 0.25,
  hybrid_upcharge INTEGER NOT NULL,
  internal_notes TEXT NOT NULL DEFAULT '',
  customer_message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  view_count INTEGER NOT NULL DEFAULT 0,
  first_viewed_at TEXT,
  last_viewed_at TEXT,
  created_at TEXT NOT NULL,
  approved_at TEXT,
  approver_name TEXT,
  approved_tier TEXT,
  color_id TEXT,
  color_name TEXT,
  color_type TEXT,
  hybrid_selected INTEGER NOT NULL DEFAULT 0,
  approved_total INTEGER,
  customer_notes TEXT
`;

export function openDatabase(dbPath) {
  if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec(`CREATE TABLE IF NOT EXISTS quotes (${QUOTE_COLUMNS})`);
  db.exec(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
  db.exec(`
    CREATE TABLE IF NOT EXISTS webhook_logs (
      id INTEGER PRIMARY KEY,
      quote_id INTEGER,
      event TEXT NOT NULL,
      url TEXT NOT NULL,
      ok INTEGER NOT NULL,
      http_status INTEGER,
      response_body TEXT,
      error TEXT,
      payload TEXT,
      created_at TEXT NOT NULL
    )
  `);
  const count = db.prepare("SELECT COUNT(*) AS n FROM quotes").get().n;
  if (Number(count) === 0) seed(db);
  return db;
}

export function mapQuote(row) {
  if (!row) return null;
  const quote = {
    id: Number(row.id),
    slug: row.slug,
    estimateNumber: row.estimate_number,
    customerName: row.customer_name,
    email: row.email || "",
    phone: row.phone || "",
    address: row.address || "",
    garageLabel: row.garage_label,
    sqft: Number(row.sqft),
    priceGood: Number(row.price_good),
    priceBetter: Number(row.price_better),
    priceBest: Number(row.price_best),
    hybridRate: Number(row.hybrid_rate),
    hybridUpcharge: Number(row.hybrid_upcharge),
    internalNotes: row.internal_notes || "",
    customerMessage: row.customer_message || "",
    status: row.approved_at ? "approved" : Number(row.view_count) > 0 ? "viewed" : "pending",
    viewCount: Number(row.view_count) || 0,
    firstViewedAt: row.first_viewed_at || null,
    lastViewedAt: row.last_viewed_at || null,
    createdAt: row.created_at,
    approvedAt: row.approved_at || null,
    approverName: row.approver_name || "",
    approvedTier: row.approved_tier || "",
    colorId: row.color_id || "",
    colorName: row.color_name || "",
    colorType: row.color_type || "",
    hybridSelected: Boolean(row.hybrid_selected),
    approvedTotal: row.approved_total == null ? null : Number(row.approved_total),
    customerNotes: row.customer_notes || "",
  };
  return quote;
}

export function toPublicQuote(quote) {
  if (!quote) return null;
  const { internalNotes, ...rest } = quote;
  return rest;
}

export function listQuotes(db) {
  return db
    .prepare("SELECT * FROM quotes ORDER BY created_at DESC, id DESC")
    .all()
    .map(mapQuote);
}

export function getQuoteBySlug(db, slug) {
  return mapQuote(db.prepare("SELECT * FROM quotes WHERE slug = ?").get(slug));
}

export function recordView(db, slug, now = new Date().toISOString()) {
  const existing = getQuoteBySlug(db, slug);
  if (!existing) return null;
  db.prepare(`
    UPDATE quotes
    SET view_count = view_count + 1,
        first_viewed_at = COALESCE(first_viewed_at, ?),
        last_viewed_at = ?,
        status = CASE WHEN approved_at IS NULL THEN 'viewed' ELSE 'approved' END
    WHERE slug = ?
  `).run(now, now, slug);
  return getQuoteBySlug(db, slug);
}

export function nextEstimateNumber(db) {
  const rows = db.prepare("SELECT estimate_number FROM quotes").all();
  let max = 1042;
  for (const row of rows) {
    const match = /^GF-(\d+)$/.exec(row.estimate_number || "");
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `GF-${max + 1}`;
}

export function createQuote(db, input) {
  const slug = uniqueSlug(db, input.customerName);
  const now = new Date().toISOString();
  const result = db.prepare(`
    INSERT INTO quotes (
      slug, estimate_number, customer_name, email, phone, address, garage_label, sqft,
      price_good, price_better, price_best, hybrid_rate, hybrid_upcharge,
      internal_notes, customer_message, status, view_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?)
  `).run(
    slug,
    input.estimateNumber,
    input.customerName,
    input.email,
    input.phone,
    input.address,
    input.garageLabel,
    input.sqft,
    input.priceGood,
    input.priceBetter,
    input.priceBest,
    input.hybridRate,
    input.hybridUpcharge,
    input.internalNotes,
    input.customerMessage,
    now,
  );
  return getQuoteBySlug(db, slug) || getById(db, Number(result.lastInsertRowid));
}

export function approveQuote(db, slug, input) {
  const existing = getQuoteBySlug(db, slug);
  if (!existing) return { error: "missing" };
  if (existing.approvedAt) return { error: "already", quote: existing };
  const color = findColor(input.colorId);
  if (!color) return { error: "color" };
  const tier = input.tier;
  const base = tier === "good" ? existing.priceGood : tier === "best" ? existing.priceBest : existing.priceBetter;
  const hybridSelected = color.type === "hybrid";
  const total = base + (hybridSelected ? existing.hybridUpcharge : 0);
  const now = new Date().toISOString();
  const result = db.prepare(`
    UPDATE quotes
    SET status = 'approved',
        approved_at = ?,
        approver_name = ?,
        approved_tier = ?,
        color_id = ?,
        color_name = ?,
        color_type = ?,
        hybrid_selected = ?,
        approved_total = ?,
        customer_notes = ?
    WHERE slug = ? AND approved_at IS NULL
  `).run(
    now,
    input.approverName,
    tier,
    color.id,
    color.name,
    color.type,
    hybridSelected ? 1 : 0,
    total,
    input.customerNotes,
    slug,
  );
  if (Number(result.changes) === 0) {
    const current = getQuoteBySlug(db, slug);
    return current?.approvedAt ? { error: "already", quote: current } : { error: "missing" };
  }
  return { quote: getQuoteBySlug(db, slug) };
}

export function getSetting(db, key) {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
  return row ? row.value : "";
}

export function setSetting(db, key, value) {
  db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, value);
}

export function addWebhookLog(db, entry) {
  db.prepare(`
    INSERT INTO webhook_logs (
      quote_id, event, url, ok, http_status, response_body, error, payload, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    entry.quoteId || null,
    entry.event,
    entry.url,
    entry.ok ? 1 : 0,
    entry.httpStatus || 0,
    entry.responseBody || "",
    entry.error || "",
    JSON.stringify(entry.payload || {}),
    new Date().toISOString(),
  );
}

export function listWebhookLogs(db) {
  return db
    .prepare("SELECT * FROM webhook_logs ORDER BY id DESC LIMIT 25")
    .all()
    .map((row) => ({
      id: Number(row.id),
      quoteId: row.quote_id == null ? null : Number(row.quote_id),
      event: row.event,
      url: row.url,
      ok: Boolean(row.ok),
      httpStatus: Number(row.http_status) || 0,
      responseBody: row.response_body || "",
      error: row.error || "",
      createdAt: row.created_at,
    }));
}

function getById(db, id) {
  return mapQuote(db.prepare("SELECT * FROM quotes WHERE id = ?").get(id));
}

function uniqueSlug(db, name) {
  const base = String(name || "quote")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42) || "quote";
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const suffix = Math.random().toString(36).slice(2, 6);
    const slug = `${base}-${suffix}`;
    if (!getQuoteBySlug(db, slug)) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

function seed(db) {
  const insert = db.prepare(`
    INSERT INTO quotes (
      slug, estimate_number, customer_name, email, phone, address, garage_label, sqft,
      price_good, price_better, price_best, hybrid_rate, hybrid_upcharge,
      internal_notes, customer_message, status, view_count, first_viewed_at, last_viewed_at,
      created_at, approved_at, approver_name, approved_tier, color_id, color_name, color_type,
      hybrid_selected, approved_total, customer_notes
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?
    )
  `);

  insert.run(
    "sample-customer",
    "SAMPLE-001",
    "Sample Customer",
    "sample.customer@example.com",
    "480-555-0142",
    "4520 E Sequoia Trail, Queen Creek, AZ 85142",
    "2-Car Garage",
    460,
    2150,
    2300,
    2600,
    0.25,
    115,
    "Sample quote for walkthroughs. Prices match the current 2-car proposal.",
    "",
    "pending",
    0,
    null,
    null,
    "2026-12-21T15:00:00.000Z",
    null,
    null,
    null,
    null,
    null,
    null,
    0,
    null,
    null,
  );

  insert.run(
    "patricia-nguyen",
    "GF-1042",
    "Patricia Nguyen",
    "patricia.nguyen@example.com",
    "480-555-0148",
    "21044 E Stonecrest Dr, Queen Creek, AZ 85142",
    "3-Car Garage",
    680,
    3250,
    3400,
    3700,
    0.25,
    170,
    "Met on site Thursday. Refrigerator stays on the left wall. Control joint along the west wall.",
    "",
    "viewed",
    3,
    "2026-12-19T15:10:00.000Z",
    "2026-12-21T17:25:00.000Z",
    "2026-12-18T18:30:00.000Z",
    null,
    null,
    null,
    null,
    null,
    null,
    0,
    null,
    null,
  );

  insert.run(
    "keller-residence",
    "GF-1038",
    "Robert & Diane Keller",
    "diane.keller@example.com",
    "480-555-0172",
    "26751 S Greencastle Dr, Queen Creek, AZ 85142",
    "2-Car Garage",
    480,
    2250,
    2400,
    2700,
    0.25,
    120,
    "Approved after they opened the link. Gate code is in the text thread.",
    "",
    "approved",
    2,
    "2026-12-15T19:05:00.000Z",
    "2026-12-16T16:12:00.000Z",
    "2026-12-14T17:00:00.000Z",
    "2026-12-16T16:40:00.000Z",
    "Diane Keller",
    "better",
    "sandstone",
    "Sandstone",
    "hybrid",
    1,
    2520,
    "Weekday mornings are best. Please text when you are on the way.",
  );
}
