import { useEffect, useMemo, useState } from "react";
import {
  BRAND,
  FLAKE_COLORS,
  HYBRID_COLORS,
  TIERS,
  findColor,
  selectionTotal,
  tierPrice,
} from "../../shared/brand.js";
import { approveQuote, getQuote, recordView } from "./api";
import { Fallback } from "./Chrome";
import { formatDate, formatWhen, money, projectLabel } from "./format";

const STEPS = [
  { n: "1", title: "Diamond Grinding Prep", desc: "Opens the pores of the concrete for maximum adhesion, with a dustless vacuum." },
  { n: "2", title: "Crack & Pit Repair", desc: "Cracks, chips, and gouges are repaired, and debris is scraped out of joints and edges." },
  { n: "3", title: "Base Coat + Full Broadcast Flake", desc: "Pigmented polyaspartic base, then vinyl flake broadcast to full coverage." },
  { n: "4", title: "UV-Stable Polyaspartic Topcoat", desc: "Sealed with 85% solids clear polyaspartic that resists fading, even in direct sun." },
];

const WARRANTY = [
  "Peeling",
  "Delamination",
  "Color fading, including direct UV exposure",
  "Floor failure",
  "Workmanship or product failure under normal circumstances",
  "Hot-tire pickup",
];

function tierItems(quote) {
  const hybrid = money(quote.hybridUpcharge);
  return {
    good: [
      { text: "Diamond grinding & prep" },
      { text: "Pigmented polyaspartic base coat" },
      { text: "Full broadcast vinyl flake" },
      { text: "Clear 85% solids polyaspartic topcoat" },
      { text: "Choice of 9 standard flake colors" },
      { text: "Stem walls not coated (floor only)", excluded: true },
      { text: "Lifetime warranty" },
    ],
    better: [
      { text: "Diamond grinding & prep with dustless vacuum" },
      { text: "Crack, chip & pit repair as needed" },
      { text: "Pigmented polyaspartic base coat" },
      { text: "Full broadcast vinyl flake" },
      { text: "Clear 85% solids polyaspartic topcoat" },
      { text: "Stem walls, control joints & edges coated by hand", strong: true },
      { text: "Choice of 9 standard flake colors" },
      { text: "Slab moisture test; moisture vapor barrier primer at no extra cost if needed" },
      { text: "Lifetime warranty + free 2-year touch-up service" },
    ],
    best: [
      { text: "Everything in Better, including coated stem walls", strong: true },
      { text: "Day 2: we return to sand the floor and apply a second layer of clear polyaspartic topcoat", strong: true },
      { text: "Extra gloss and a smoother finish (helps keep mops from snagging)" },
      { text: "Maximum chemical & abrasion durability" },
      { text: `Upgrade to a Hybrid Stone color for a custom, polished-concrete look (+${hybrid})` },
      { text: "Lifetime warranty + free 2-year touch-up service" },
    ],
  };
}

function priceNote(quote, tier) {
  if (tier === "good") return "Full flake system on the main garage floor. All-inclusive.";
  if (tier === "best") return "Includes Day-2 sanding and a second clear coat. All-inclusive.";
  if (quote.sqft === 460 && /2-car/i.test(quote.garageLabel)) {
    return "Gecko's current standard 2-car garage price. All-inclusive.";
  }
  return "Gecko's standard full flake system. All-inclusive.";
}

export function QuotePage({ slug }) {
  const [quote, setQuote] = useState(null);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [tier, setTier] = useState("better");
  const [colorId, setColorId] = useState("california-gray");
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [approveInView, setApproveInView] = useState(false);
  const [pastIntro, setPastIntro] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setQuote(null);
    setMissing(false);
    setLoadError("");
    setConfirmed(false);
    setShowDetails(false);
    setAccepted(false);
    setFormError("");
    setTier("better");
    setColorId("california-gray");
    getQuote(slug)
      .then((data) => {
        if (cancelled) return;
        setQuote(data);
        setName(data.approverName || data.customerName);
        sessionStorage.setItem("gecko-last-quote", `/quote/${data.slug}`);
        if (data.approvedAt) {
          setTier(data.approvedTier || "better");
          setColorId(data.colorId || "california-gray");
          setNotes(data.customerNotes || "");
          setConfirmed(true);
        }
      })
      .catch((error) => {
        if (cancelled) return;
        if (error.status === 404) setMissing(true);
        else setLoadError("We couldn't load this estimate. Please try again, or call Jacob at 480-208-5719.");
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (!quote) return undefined;
    document.title = `${quote.customerName} · Gecko Garage Floors Estimate`;
    const preview = new URLSearchParams(window.location.search).get("preview") === "1";
    if (preview) return undefined;
    const key = `gecko-viewed:${quote.slug}`;
    if (sessionStorage.getItem(key)) return undefined;
    sessionStorage.setItem(key, "1");
    recordView(quote.slug).catch(() => sessionStorage.removeItem(key));
    return undefined;
  }, [quote]);

  useEffect(() => {
    const onScroll = () => setPastIntro(window.scrollY > 220);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [slug]);

  useEffect(() => {
    if (!quote || confirmed) {
      setApproveInView(false);
      return undefined;
    }
    const el = document.getElementById("approve");
    if (!el) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setApproveInView(entry.isIntersecting),
      { threshold: 0.08, rootMargin: "0px 0px -72px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [quote, confirmed]);

  const color = findColor(colorId) || findColor("california-gray");
  const totals = quote ? selectionTotal(quote, tier, color) : { base: 0, hybrid: 0, total: 0 };
  const items = useMemo(() => (quote ? tierItems(quote) : null), [quote]);
  const locked = confirmed;

  async function onApprove(event) {
    event.preventDefault();
    setFormError("");
    if (name.trim().length < 2) {
      setFormError("Please type your full name.");
      return;
    }
    if (!accepted) {
      setFormError("Check the box that says you approve this estimate.");
      return;
    }
    setSubmitting(true);
    try {
      const updated = await approveQuote(quote.slug, {
        accepted: true,
        approverName: name.trim(),
        tier,
        colorId: color.id,
        customerNotes: notes.trim(),
      });
      setQuote(updated);
      setTier(updated.approvedTier);
      setColorId(updated.colorId);
      setConfirmed(true);
      window.scrollTo(0, 0);
    } catch (error) {
      if (error.status === 409 && error.body?.quote) {
        const updated = error.body.quote;
        setQuote(updated);
        setTier(updated.approvedTier || tier);
        setColorId(updated.colorId || colorId);
        setName(updated.approverName || name);
        setNotes(updated.customerNotes || notes);
        setConfirmed(true);
      } else {
        setFormError("We couldn't send your approval. Nothing was lost on this page. Please try again, or call or text Jacob at 480-208-5719.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (missing) {
    return (
      <main className="page narrow">
        <h1>We couldn't find that estimate.</h1>
        <p className="lede">Call or text Jacob and he will send the right link.</p>
        <p><a className="btn primary" href={`tel:${BRAND.jacobTel}`}>Call {BRAND.jacobPhone}</a></p>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="page narrow">
        <h1>This estimate didn't load.</h1>
        <p className="lede">{loadError}</p>
      </main>
    );
  }

  if (!quote) {
    return (
      <main className="page narrow">
        <p className="lede">Loading your estimate…</p>
      </main>
    );
  }

  const sample = quote.estimateNumber.startsWith("SAMPLE");

  return (
    <>
      <main className="page quote-page">
        {confirmed && (
          <section className="thanks" aria-live="polite">
            <div className="thanks-badge" aria-hidden="true">✓</div>
            <h1>Thank you!</h1>
            <p className="thanks-lead">Jacob has been notified and will reach out to lock in your install date.</p>
            <SelectionSummary
              quote={quote}
              tier={tier}
              color={color}
              totals={totals}
              confirmed
              approverName={quote.approverName || name}
              notes={quote.customerNotes || notes}
              approvedAt={quote.approvedAt}
            />
            <button type="button" className="btn primary wide" onClick={() => window.print()}>
              Print / Save PDF
            </button>
            <Fallback />
            <button type="button" className="btn ghost wide" onClick={() => setShowDetails((value) => !value)}>
              {showDetails ? "Hide the proposal" : "Review the proposal"}
            </button>
          </section>
        )}

        {(!confirmed || showDetails) && (
          <>
            <div className="title-row">
              <div>
                <p className="eyebrow">Choose the floor that's right for your garage</p>
                {confirmed ? <h2 className="page-title">Your Garage Floor Options</h2> : <h1>Your Garage Floor Options</h1>}
              </div>
              {sample && <p className="sample-pill">Sample proposal</p>}
            </div>

            <dl className="meta">
              <div><dt>Prepared for</dt><dd>{quote.customerName}</dd></div>
              <div><dt>Address</dt><dd>{quote.address || "Address on file"}</dd></div>
              <div><dt>Project</dt><dd>{projectLabel(quote)}</dd></div>
              <div><dt>Proposal #</dt><dd>{quote.estimateNumber}</dd></div>
              <div><dt>Date</dt><dd>{formatDate(quote.createdAt)}</dd></div>
            </dl>

            <p className="intro">
              Thank you for having us out! Below are three ways we can finish your garage. Every option is installed by the Gecko crew with dustless diamond grinding, and every option is backed by our <strong>lifetime warranty</strong>. Pick the one that fits best. We'll lock in your color and install date from there.
            </p>

            {quote.customerMessage && (
              <aside className="note-from">
                <strong>A note from Jacob</strong>
                <p>{quote.customerMessage}</p>
              </aside>
            )}

            <div className="tiers" role="radiogroup" aria-label="Choose a floor option">
              {["good", "better", "best"].map((key) => {
                const info = TIERS[key];
                const selected = tier === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`tier ${key === "better" ? "popular" : ""} ${selected ? "selected" : ""}`}
                    onClick={() => !locked && setTier(key)}
                    disabled={locked}
                  >
                    {key === "better" && <span className="ribbon">★ Most popular</span>}
                    <span className="tier-top">
                      <span className="lvl">{info.level}</span>
                      <span className="tier-name">{info.name}</span>
                      <span className="tier-summary">{info.summary}</span>
                    </span>
                    <span className="tier-list">
                      {items[key].map((item) => (
                        <span key={item.text} className={`tier-item ${item.excluded ? "excluded" : ""} ${item.strong ? "strong" : ""}`}>
                          <span className="mark" aria-hidden="true">{item.excluded ? "–" : "✓"}</span>
                          <span>{item.text}</span>
                        </span>
                      ))}
                    </span>
                    <span className="tier-foot">
                      <span className="amt">{money(tierPrice(quote, key))}</span>
                      <span className="price-note">{priceNote(quote, key)}</span>
                      <span className="choose">{selected ? "Selected" : `Select ${info.level}`}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="all-in">
              All prices are all-inclusive: prep, materials, labor, cleanup and tax. No hidden fees. No deposit required. Payment is due when the job is complete.
            </p>

            <SectionHeading>What's included in every Gecko floor</SectionHeading>
            <ol className="steps">
              {STEPS.map((step) => (
                <li key={step.n}>
                  <span className="n">{step.n}</span>
                  <span>
                    <strong>{step.title}</strong>
                    <span className="step-desc">{step.desc}</span>
                  </span>
                </li>
              ))}
            </ol>

            <SectionHeading>Choose your color</SectionHeading>
            <p className="lede">
              California Gray is selected to start, because it's our most popular. Tap any swatch to change it.
            </p>

            <ColorGroup
              title="Flake Color Collection"
              meta="9 blends · included"
              colors={FLAKE_COLORS}
              colorId={colorId}
              locked={locked}
              onPick={setColorId}
            />
            <ColorGroup
              title="Hybrid Stone Collection"
              meta={`Stone look · +${money(quote.hybridUpcharge)} (${quote.hybridRate.toFixed(2)}/sq ft)`}
              colors={HYBRID_COLORS}
              colorId={colorId}
              locked={locked}
              onPick={setColorId}
            />
            {color.type === "hybrid" && (
              <p className="upgrade-banner" role="status">
                Hybrid Stone upgrade added: {money(quote.hybridUpcharge)}. Your total is now {money(totals.total)}.
              </p>
            )}
            <p className="fine">
              California Gray is our most popular color. Swatches are for reference. Ask your Gecko rep to see a physical sample before you choose.
            </p>

            <SectionHeading>Our guarantee &amp; next steps</SectionHeading>
            <div className="split">
              <article className="card warranty">
                <p className="badge-outline">Lifetime warranty</p>
                <h3>Our Guarantee</h3>
                <p>We give a lifetime warranty on all of our work. This warranty covers:</p>
                <ul>
                  {WARRANTY.map((item) => <li key={item}>{item}</li>)}
                </ul>
                <p>
                  We also provide a <strong>free 2-year touch-up service</strong> if you drop a heavy or sharp tool or chip your floor. Our manufacturer backs their product with a warranty too.
                </p>
              </article>
              <article className="card">
                <h3>Ready to get on the schedule?</h3>
                <ol className="next-steps">
                  <li>Pick your option: Good, Better, or Best.</li>
                  <li>Choose your flake color.</li>
                  <li>Approve below, and we'll lock in your install date.</li>
                </ol>
                <p>We typically arrive between 7 and 8am. Current lead time is about a week. No deposit is required, and payment is due once the job is complete.</p>
                <p>
                  Questions? Call or text <a href={`tel:${BRAND.phoneTel}`}>{BRAND.phone}</a> or email{" "}
                  <a href={`mailto:${BRAND.email}`}>{BRAND.email}</a>.
                </p>
              </article>
            </div>

            {!confirmed && (
              <section id="approve" className="approve">
                <div className="approve-head">
                  <h2>Approve your estimate</h2>
                  <p>{quote.customerName} · {projectLabel(quote)}</p>
                </div>
                <form className="approve-body" onSubmit={onApprove} noValidate>
                  <SelectionSummary quote={quote} tier={tier} color={color} totals={totals} />
                  <label className="field">
                    <span>Full name</span>
                    <input
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      autoComplete="name"
                      name="name"
                      required
                    />
                  </label>
                  <label className="field">
                    <span>Preferred install window or notes (optional)</span>
                    <textarea
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                      placeholder="For example: weekday mornings, or a gate code"
                      rows={3}
                    />
                  </label>
                  <label className="approve-check">
                    <input
                      type="checkbox"
                      checked={accepted}
                      onChange={(event) => setAccepted(event.target.checked)}
                    />
                    <span>I approve this estimate</span>
                  </label>
                  {formError && <p className="form-error" role="alert">{formError}</p>}
                  <button type="submit" className="btn primary wide approve-btn" disabled={submitting}>
                    {submitting ? "Sending your approval…" : "Approve My Estimate"}
                  </button>
                  <p className="fine center">
                    You can pay by card, check, cash, Venmo, or PayPal when the job is finished. Financing is available through your QuickBooks invoice.
                  </p>
                </form>
              </section>
            )}

            {!confirmed && <Fallback />}
          </>
        )}
      </main>

      {!confirmed && !approveInView && pastIntro && (
        <div className="sticky-bar">
          <div>
            <strong>{TIERS[tier].level} · {money(totals.total)}</strong>
            <span>{color.name}{color.type === "hybrid" ? " · Hybrid Stone" : ""}</span>
          </div>
          <button
            type="button"
            onClick={() => document.getElementById("approve")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            Review &amp; approve
          </button>
        </div>
      )}

      <PrintSheet
        quote={quote}
        tier={tier}
        color={color}
        totals={totals}
        confirmed={confirmed}
        name={quote.approverName || name}
        notes={quote.customerNotes || notes}
      />

      <footer className="site-footer">
        <p>{BRAND.legal} · Co-owned by {BRAND.owners}</p>
        <p>{BRAND.address} · {BRAND.phone} · {BRAND.website} · Licensed ROC #{BRAND.roc}</p>
      </footer>
    </>
  );
}

function SectionHeading({ children }) {
  return (
    <div className="sec-h">
      <h2>{children}</h2>
      <span className="rule" />
    </div>
  );
}

function ColorGroup({ title, meta, colors, colorId, locked, onPick }) {
  return (
    <section className="color-group">
      <div className="color-head">
        <h3>{title}</h3>
        <p>{meta}</p>
      </div>
      <div className="swatch-grid" role="radiogroup" aria-label={title}>
        {colors.map((color) => {
          const selected = colorId === color.id;
          return (
            <button
              key={color.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`swatch ${selected ? "selected" : ""}`}
              onClick={() => !locked && onPick(color.id)}
              disabled={locked}
            >
              <img src={`/assets/${color.file}`} alt="" />
              <span className="swatch-name">{color.name}</span>
              {color.popular && <span className="swatch-tag">Most popular</span>}
              {selected && <span className="swatch-selected">Selected</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function SelectionSummary({ quote, tier, color, totals, confirmed, approverName, notes, approvedAt }) {
  return (
    <div className="summary" aria-live="polite">
      <h3>Your selection</h3>
      <dl>
        <div>
          <dt>Selected tier</dt>
          <dd>{TIERS[tier].level} — {TIERS[tier].name}</dd>
        </div>
        <div>
          <dt>Selected color</dt>
          <dd>{color.name}{color.type === "hybrid" ? " (Hybrid Stone)" : ""}</dd>
        </div>
        <div>
          <dt>Floor price</dt>
          <dd>{money(totals.base)}</dd>
        </div>
        <div>
          <dt>Hybrid Stone</dt>
          <dd>{totals.hybrid ? `Yes, upgrade added ${money(totals.hybrid)}` : "No"}</dd>
        </div>
        <div className="total-row">
          <dt>Total</dt>
          <dd>{money(totals.total)}</dd>
        </div>
      </dl>
      <p className="deposit">No deposit required — payment due upon completion.</p>
      {confirmed && (
        <div className="approved-meta">
          <p>Approved by <strong>{approverName}</strong>{approvedAt ? ` on ${formatWhen(approvedAt)}` : ""}.</p>
          {notes ? <p>Notes: {notes}</p> : null}
          <p>{quote.customerName} · {projectLabel(quote)} · Estimate {quote.estimateNumber}</p>
        </div>
      )}
    </div>
  );
}

function PrintSheet({ quote, tier, color, totals, confirmed, name, notes }) {
  return (
    <section className="print-sheet">
      <div className="print-logo-wrap">
        <img src="/assets/gecko-logo.png" alt="Gecko Garage Floors" />
      </div>
      <h1>{confirmed ? "Approved garage floor estimate" : "Garage floor estimate"}</h1>
      <p><strong>{quote.customerName}</strong></p>
      <p>{quote.address}</p>
      <p>{projectLabel(quote)}</p>
      <p>Estimate {quote.estimateNumber} · {formatDate(quote.createdAt)}</p>
      <h2>Selection</h2>
      <p>{TIERS[tier].level} — {TIERS[tier].name}</p>
      <p>Color: {color.name}{color.type === "hybrid" ? " (Hybrid Stone)" : ""}</p>
      <p>Floor price: {money(totals.base)}</p>
      <p>Hybrid Stone: {totals.hybrid ? `Yes, ${money(totals.hybrid)}` : "No"}</p>
      <p className="print-total">Total: {money(totals.total)}</p>
      <p>No deposit required. Payment is due when the job is complete.</p>
      {confirmed && <p>Approved by {name}{quote.approvedAt ? ` on ${formatWhen(quote.approvedAt)}` : ""}.</p>}
      {notes ? <p>Notes: {notes}</p> : null}
      <p>Lifetime warranty on our work.</p>
      {tier !== "good" && <p>Includes free 2-year touch-up service.</p>}
      <p>{BRAND.legal} · {BRAND.owners}</p>
      <p>{BRAND.address}</p>
      <p>{BRAND.phone} · Jacob {BRAND.jacobPhone} · ROC #{BRAND.roc}</p>
      <p>{BRAND.website} · {BRAND.email}</p>
    </section>
  );
}
