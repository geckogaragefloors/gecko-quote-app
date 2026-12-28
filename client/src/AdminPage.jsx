import { useEffect, useRef, useState } from "react";
import { pricesFromSqft, TIERS } from "../../shared/brand.js";
import {
  createQuote,
  getAdminCode,
  getSettings,
  listQuotes,
  saveSettings,
  setAdminCode,
  testWebhook,
} from "./api";
import { formatWhen, money, projectLabel } from "./format";

const EMPTY_FORM = {
  customerName: "",
  email: "",
  phone: "",
  address: "",
  garageLabel: "2-Car Garage",
  sqft: "",
  priceGood: "",
  priceBetter: "",
  priceBest: "",
  hybridRate: "0.25",
  hybridUpcharge: "",
  customerMessage: "",
  internalNotes: "",
  pricesLocked: false,
  hybridLocked: false,
};

export function AdminPage({ navigate }) {
  const [locked, setLocked] = useState(false);
  const [codeInput, setCodeInput] = useState("");
  const [codeError, setCodeError] = useState("");
  const [quotes, setQuotes] = useState([]);
  const [settings, setSettings] = useState({ webhookUrl: "", hasAdminCode: false, logs: [] });
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookMessage, setWebhookMessage] = useState("");
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [codeMessage, setCodeMessage] = useState("");
  const loadRef = useRef(async () => {});
  const webhookHydrated = useRef(false);

  async function load() {
    try {
      const [quoteData, settingsData] = await Promise.all([listQuotes(), getSettings()]);
      setQuotes(quoteData.quotes);
      setSettings(settingsData);
      if (!webhookHydrated.current) {
        setWebhookUrl(settingsData.webhookUrl || "");
        webhookHydrated.current = true;
      }
      setLocked(false);
      setLoadError("");
    } catch (error) {
      if (error.status === 401) {
        setLocked(true);
        setLoadError("");
      } else {
        setLoadError("The dashboard could not load. Refresh the page, or call Jacob at 480-208-5719.");
      }
    }
  }
  loadRef.current = load;

  useEffect(() => {
    document.title = "Admin · Gecko Garage Floors";
    loadRef.current();
    const source = new EventSource("/api/events");
    const refresh = () => loadRef.current();
    source.addEventListener("viewed", refresh);
    source.addEventListener("approved", refresh);
    source.addEventListener("created", refresh);
    source.addEventListener("webhook", refresh);
    const poll = window.setInterval(() => {
      if (!document.hidden) loadRef.current();
    }, 4000);
    const onFocus = () => loadRef.current();
    window.addEventListener("focus", onFocus);
    return () => {
      source.close();
      window.clearInterval(poll);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  async function copy(id, text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(id);
    window.setTimeout(() => setCopied((current) => (current === id ? "" : current)), 2500);
  }

  function updateField(field, value) {
    setForm((current) => {
      const next = { ...current, [field]: value };
      if (field === "priceGood" || field === "priceBetter" || field === "priceBest") next.pricesLocked = true;
      if (field === "hybridUpcharge") next.hybridLocked = true;
      const sqft = Number(field === "sqft" ? value : next.sqft);
      const rate = Number(field === "hybridRate" ? value : next.hybridRate);
      if (Number.isFinite(sqft) && sqft > 0 && Number.isFinite(rate)) {
        const prices = pricesFromSqft(sqft, rate);
        if (!next.pricesLocked) {
          next.priceGood = String(prices.priceGood);
          next.priceBetter = String(prices.priceBetter);
          next.priceBest = String(prices.priceBest);
        }
        if (!next.hybridLocked || field === "hybridRate" || field === "sqft") {
          if (field === "hybridRate") next.hybridLocked = false;
          if (!next.hybridLocked || field === "sqft" || field === "hybridRate") {
            next.hybridUpcharge = String(prices.hybridUpcharge);
            if (field === "sqft" || field === "hybridRate") next.hybridLocked = false;
          }
        }
      }
      return next;
    });
  }

  async function onCreate(event) {
    event.preventDefault();
    setFormError("");
    setSaving(true);
    try {
      const quote = await createQuote({
        customerName: form.customerName,
        email: form.email,
        phone: form.phone,
        address: form.address,
        garageLabel: form.garageLabel,
        sqft: form.sqft,
        priceGood: form.priceGood,
        priceBetter: form.priceBetter,
        priceBest: form.priceBest,
        hybridRate: form.hybridRate,
        hybridUpcharge: form.hybridUpcharge,
        customerMessage: form.customerMessage,
        internalNotes: form.internalNotes,
      });
      setCreated(quote);
      setForm(EMPTY_FORM);
      await load();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function onSaveWebhook(event) {
    event.preventDefault();
    setWebhookBusy(true);
    setWebhookMessage("");
    try {
      const saved = await saveSettings({ webhookUrl: webhookUrl.trim() });
      setSettings(saved);
      setWebhookMessage(webhookUrl.trim() ? "Webhook saved. New approvals will be sent to HighLevel." : "Webhook cleared. Approvals will still save here.");
    } catch (error) {
      setWebhookMessage(error.message);
    } finally {
      setWebhookBusy(false);
    }
  }

  async function onTestWebhook() {
    setWebhookBusy(true);
    setWebhookMessage("");
    try {
      if (webhookUrl.trim() !== (settings.webhookUrl || "")) {
        await saveSettings({ webhookUrl: webhookUrl.trim() });
      }
      const result = await testWebhook(webhookUrl.trim());
      setSettings((current) => ({ ...current, logs: result.logs }));
      setWebhookMessage(result.ok ? "Test delivered. HighLevel accepted the sample payload." : result.error || "The test did not go through.");
    } catch (error) {
      setWebhookMessage(error.message);
    } finally {
      setWebhookBusy(false);
    }
  }

  async function onSaveCode(event) {
    event.preventDefault();
    setCodeMessage("");
    try {
      const saved = await saveSettings({ adminCode: newCode.trim() });
      setSettings(saved);
      setAdminCode(newCode.trim());
      setNewCode("");
      setCodeMessage(newCode.trim() ? "Access code saved. You will need it the next time you open this dashboard on a new device." : "Access code removed.");
    } catch (error) {
      setCodeMessage(error.message);
    }
  }

  async function onRemoveCode() {
    setCodeMessage("");
    try {
      const saved = await saveSettings({ adminCode: "" });
      setSettings(saved);
      setAdminCode("");
      setCodeMessage("Access code removed. The dashboard is open again.");
    } catch (error) {
      setCodeMessage(error.message);
    }
  }

  async function onUnlock(event) {
    event.preventDefault();
    setCodeError("");
    setAdminCode(codeInput.trim());
    try {
      await listQuotes();
      setLocked(false);
      await load();
    } catch (error) {
      setAdminCode("");
      setCodeError(error.status === 401 ? "That access code didn't match." : error.message);
    }
  }

  const counts = {
    pending: quotes.filter((quote) => quote.status === "pending").length,
    viewed: quotes.filter((quote) => quote.status === "viewed").length,
    approved: quotes.filter((quote) => quote.status === "approved").length,
  };

  const visible = quotes.filter((quote) => {
    if (filter !== "all" && quote.status !== filter) return false;
    const haystack = `${quote.customerName} ${quote.address} ${quote.estimateNumber} ${quote.email}`.toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  });

  if (locked) {
    return (
      <main className="page narrow">
        <h1>Staff sign-in</h1>
        <p className="lede">This dashboard is for Jacob and Grant. Enter the access code to continue.</p>
        <form className="stack" onSubmit={onUnlock}>
          <label className="field">
            <span>Access code</span>
            <input
              type="password"
              value={codeInput}
              onChange={(event) => setCodeInput(event.target.value)}
              autoComplete="current-password"
            />
          </label>
          {codeError && <p className="form-error" role="alert">{codeError}</p>}
          <button type="submit" className="btn primary wide">Open dashboard</button>
        </form>
      </main>
    );
  }

  return (
    <main className="page admin-page">
      <div className="title-row">
        <div>
          <p className="eyebrow">Jacob &amp; Grant</p>
          <h1>Quotes &amp; approvals</h1>
        </div>
        <p className="live-pill">Live updates</p>
      </div>
      <p className="lede">Create a quote, send the link, and see who has opened or approved it. A homeowner never needs to sign in.</p>

      {loadError && <p className="form-error" role="alert">{loadError}</p>}

      {created && (
        <section className="success-panel" aria-live="polite">
          <h2>Quote ready for {created.customerName}</h2>
          <p>Estimate {created.estimateNumber} · {projectLabel(created)}</p>
          <label className="field">
            <span>Shareable link</span>
            <input readOnly value={created.emailDraft.url} onFocus={(event) => event.target.select()} />
          </label>
          <div className="actions">
            <button type="button" className="btn primary" onClick={() => copy("new-link", created.emailDraft.url)}>
              {copied === "new-link" ? "Link copied" : "Copy Quote Link"}
            </button>
            <button type="button" className="btn dark" onClick={() => copy("new-email", created.emailDraft.text)}>
              {copied === "new-email" ? "Email copied" : "Copy Ready-to-Send Email"}
            </button>
            <a
              className="btn ghost"
              href={`/quote/${created.slug}`}
              onClick={(event) => {
                event.preventDefault();
                navigate(`/quote/${created.slug}`);
              }}
            >
              Open homeowner view
            </a>
          </div>
          <label className="field">
            <span>Jacob's estimate email, ready to paste</span>
            <textarea readOnly rows={12} value={created.emailDraft.text} onFocus={(event) => event.target.select()} />
          </label>
        </section>
      )}

      <div className="stats" role="group" aria-label="Filter quotes">
        {[
          ["all", quotes.length, "All quotes"],
          ["pending", counts.pending, "Pending"],
          ["viewed", counts.viewed, "Viewed"],
          ["approved", counts.approved, "Approved"],
        ].map(([key, count, label]) => (
          <button
            key={key}
            type="button"
            className={`stat ${filter === key ? "on" : ""}`}
            onClick={() => setFilter(key)}
          >
            <b>{count}</b>
            <span>{label}</span>
          </button>
        ))}
      </div>

      <label className="field">
        <span>Search by name, address, or estimate number</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>

      <section className="panel" id="new-quote">
        <h2>Create a new quote</h2>
        <p className="lede">Better starts at $5 per square foot. Good is $150 less. Best is $300 more. Hybrid Stone is $0.25 per square foot. You can change any price.</p>
        <form onSubmit={onCreate}>
          <div className="form-grid">
            <label className="field">
              <span>Customer name (required)</span>
              <input value={form.customerName} onChange={(event) => updateField("customerName", event.target.value)} autoComplete="name" />
            </label>
            <label className="field">
              <span>Email</span>
              <input value={form.email} onChange={(event) => updateField("email", event.target.value)} inputMode="email" autoComplete="email" />
            </label>
            <label className="field">
              <span>Phone</span>
              <input value={form.phone} onChange={(event) => updateField("phone", event.target.value)} inputMode="tel" autoComplete="tel" />
            </label>
            <label className="field">
              <span>Job address</span>
              <input value={form.address} onChange={(event) => updateField("address", event.target.value)} autoComplete="street-address" />
            </label>
            <label className="field">
              <span>Garage size (required)</span>
              <input value={form.garageLabel} onChange={(event) => updateField("garageLabel", event.target.value)} placeholder="2-Car Garage" />
            </label>
            <label className="field">
              <span>Square feet (required)</span>
              <input value={form.sqft} onChange={(event) => updateField("sqft", event.target.value)} inputMode="numeric" placeholder="460" />
            </label>
            <label className="field">
              <span>Good price</span>
              <input value={form.priceGood} onChange={(event) => updateField("priceGood", event.target.value)} inputMode="numeric" />
            </label>
            <label className="field">
              <span>Better price</span>
              <input value={form.priceBetter} onChange={(event) => updateField("priceBetter", event.target.value)} inputMode="numeric" />
            </label>
            <label className="field">
              <span>Best price</span>
              <input value={form.priceBest} onChange={(event) => updateField("priceBest", event.target.value)} inputMode="numeric" />
            </label>
            <label className="field">
              <span>Hybrid Stone upcharge</span>
              <input value={form.hybridUpcharge} onChange={(event) => updateField("hybridUpcharge", event.target.value)} inputMode="numeric" />
            </label>
            <label className="field">
              <span>Hybrid Stone rate ($ per sq ft)</span>
              <input value={form.hybridRate} onChange={(event) => updateField("hybridRate", event.target.value)} inputMode="decimal" />
            </label>
            <label className="field span-2">
              <span>Note to the customer (optional, shown on their quote)</span>
              <textarea rows={3} value={form.customerMessage} onChange={(event) => updateField("customerMessage", event.target.value)} />
            </label>
            <label className="field span-2">
              <span>Internal note (only you and Grant see this)</span>
              <textarea rows={3} value={form.internalNotes} onChange={(event) => updateField("internalNotes", event.target.value)} />
            </label>
          </div>
          <label className="approve-check compact">
            <input
              type="checkbox"
              checked={form.pricesLocked}
              onChange={(event) => setForm((current) => ({ ...current, pricesLocked: event.target.checked }))}
            />
            <span>Keep these prices if I change the square footage</span>
          </label>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <button type="submit" className="btn primary wide" disabled={saving}>
            {saving ? "Saving quote…" : "Create Quote & Get Link"}
          </button>
        </form>
      </section>

      <section className="panel">
        <h2>Tracker</h2>
        {visible.length === 0 && <p className="lede">No quotes match that filter.</p>}
        <div className="quote-list">
          {visible.map((quote) => (
            <QuoteCard
              key={quote.id}
              quote={quote}
              copied={copied}
              copy={copy}
              navigate={navigate}
            />
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>HighLevel webhook</h2>
        <p className="lede">
          Paste a HighLevel webhook URL. When a customer approves, Gecko sends their name, email, phone, tier, color, total, and timestamp so you can move the deal to Won and stop follow-ups.
        </p>
        <form onSubmit={onSaveWebhook}>
          <label className="field">
            <span>Webhook URL</span>
            <input
              value={webhookUrl}
              onChange={(event) => setWebhookUrl(event.target.value)}
              placeholder="https://"
              inputMode="url"
              autoComplete="off"
            />
          </label>
          <div className="actions">
            <button type="submit" className="btn dark" disabled={webhookBusy}>Save webhook</button>
            <button type="button" className="btn primary" onClick={onTestWebhook} disabled={webhookBusy}>
              {webhookBusy ? "Working…" : "Test Webhook"}
            </button>
          </div>
        </form>
        {webhookMessage && <p className="status-line" role="status">{webhookMessage}</p>}
        <h3>Recent deliveries</h3>
        {settings.logs.length === 0 && <p className="fine">No deliveries yet. Approvals and tests will be listed here.</p>}
        <ul className="log-list">
          {settings.logs.map((log) => (
            <li key={log.id} className={log.ok ? "ok" : "bad"}>
              <strong>{log.ok ? "Delivered" : "Failed"}</strong>
              <span>{log.event === "webhook.test" ? "Test" : "Approval"}</span>
              <span>{log.httpStatus ? `HTTP ${log.httpStatus}` : "No response"}</span>
              <span>{formatWhen(log.createdAt)}</span>
              {!log.ok && log.error && <span>{log.error}</span>}
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2>Dashboard access code</h2>
        <p className="lede">
          {settings.hasAdminCode
            ? "An access code is on. Homeowners still open their own quote with no login."
            : "No access code yet. Leave it blank while you are testing. Set one before you share the site, so a guessed admin link cannot show every quote."}
        </p>
        <form onSubmit={onSaveCode}>
          <label className="field">
            <span>New access code</span>
            <input
              type="password"
              value={newCode}
              onChange={(event) => setNewCode(event.target.value)}
              autoComplete="new-password"
            />
          </label>
          <div className="actions">
            <button type="submit" className="btn dark">Save access code</button>
            {settings.hasAdminCode && (
              <button type="button" className="btn ghost" onClick={onRemoveCode}>Remove access code</button>
            )}
          </div>
        </form>
        {codeMessage && <p className="status-line" role="status">{codeMessage}</p>}
        {getAdminCode() ? <p className="fine">This browser is signed in for this session.</p> : null}
      </section>
    </main>
  );
}

function QuoteCard({ quote, copied, copy, navigate }) {
  const link = quote.emailDraft?.url || `${window.location.origin}/quote/${quote.slug}`;
  const statusLabel = quote.status === "approved" ? "Approved" : quote.status === "viewed" ? "Viewed" : "Pending";
  return (
    <article className="quote-card">
      <header className="quote-card-head">
        <div>
          <h3>{quote.customerName}</h3>
          <p>{projectLabel(quote)}</p>
          <p className="sub">{quote.estimateNumber} · {quote.address || "No address"}</p>
        </div>
        <span className={`badge ${quote.status}`}>{statusLabel}</span>
      </header>

      <p className="price-line">
        Good {money(quote.priceGood)} · Better {money(quote.priceBetter)} · Best {money(quote.priceBest)} · Hybrid +{money(quote.hybridUpcharge)}
      </p>

      {quote.status === "pending" && <p>Not opened yet.</p>}
      {quote.status === "viewed" && (
        <p>
          Opened {quote.viewCount} {quote.viewCount === 1 ? "time" : "times"}.
          {quote.lastViewedAt ? ` Last opened ${formatWhen(quote.lastViewedAt)} (Arizona time).` : ""}
        </p>
      )}
      {quote.status === "approved" && (
        <dl className="approval-details">
          <div><dt>Chosen tier</dt><dd>{TIERS[quote.approvedTier]?.level} — {TIERS[quote.approvedTier]?.name}</dd></div>
          <div><dt>Chosen color</dt><dd>{quote.colorName}</dd></div>
          <div><dt>Hybrid Stone</dt><dd>{quote.hybridSelected ? `Yes (+${money(quote.hybridUpcharge)})` : "No"}</dd></div>
          <div><dt>Final total</dt><dd>{money(quote.approvedTotal)}</dd></div>
          <div><dt>Approved by</dt><dd>{quote.approverName}</dd></div>
          <div><dt>Approved</dt><dd>{formatWhen(quote.approvedAt)} (Arizona time)</dd></div>
          <div><dt>Customer notes</dt><dd>{quote.customerNotes || "None"}</dd></div>
          <div><dt>Views</dt><dd>{quote.viewCount}</dd></div>
        </dl>
      )}

      {(quote.email || quote.phone) && (
        <p className="sub">{[quote.email, quote.phone].filter(Boolean).join(" · ")}</p>
      )}
      {quote.internalNotes && <p className="staff-note">Staff note: {quote.internalNotes}</p>}

      <label className="field">
        <span>Quote link</span>
        <input readOnly value={link} onFocus={(event) => event.target.select()} />
      </label>
      <div className="actions">
        <button type="button" className="btn primary" onClick={() => copy(`${quote.slug}-link`, link)}>
          {copied === `${quote.slug}-link` ? "Link copied" : "Copy Quote Link"}
        </button>
        <button type="button" className="btn dark" onClick={() => copy(`${quote.slug}-email`, quote.emailDraft?.text || "")}>
          {copied === `${quote.slug}-email` ? "Email copied" : "Copy Ready-to-Send Email"}
        </button>
        <a
          className="btn ghost"
          href={`/quote/${quote.slug}`}
          onClick={(event) => {
            event.preventDefault();
            navigate(`/quote/${quote.slug}`);
          }}
        >
          Open homeowner view
        </a>
      </div>
      <details className="email-preview">
        <summary>Preview the email</summary>
        <textarea readOnly rows={12} value={quote.emailDraft?.text || ""} onFocus={(event) => event.target.select()} />
      </details>
    </article>
  );
}
