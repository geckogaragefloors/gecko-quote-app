import { BRAND } from "../../shared/brand.js";

function go(event, navigate, href) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  navigate(href);
}

export function Chrome({ mode, navigate, homeownerPath }) {
  const home = homeownerPath || "/quote/sample-customer";
  return (
    <div className="chrome">
      <header className="site-header">
        <div className="header-inner">
          <img className="logo" src="/assets/gecko-logo.png" alt="Gecko Garage Floors" />
          <div className="header-contact">
            <p className="proposal-kicker">Residential Flooring Proposal</p>
            <p><strong>{BRAND.address}</strong></p>
            <p>
              <a href={`tel:${BRAND.phoneTel}`}>{BRAND.phone}</a>
              <span className="hide-xs"> · {BRAND.email}</span>
            </p>
            <p className="hide-xs">{BRAND.website} · ROC #{BRAND.roc}</p>
            <p className="show-xs">ROC #{BRAND.roc}</p>
          </div>
        </div>
      </header>
      <nav className="switcher" aria-label="Choose a view">
        <a
          href={home}
          aria-current={mode === "homeowner" ? "page" : undefined}
          onClick={(event) => go(event, navigate, home)}
        >
          Homeowner View
        </a>
        <a
          href="/admin"
          aria-current={mode === "admin" ? "page" : undefined}
          onClick={(event) => go(event, navigate, "/admin")}
        >
          Admin View
        </a>
      </nav>
    </div>
  );
}

export function Fallback() {
  return (
    <aside className="fallback">
      <p>
        Prefer to approve by phone or email? Just reply to your email or call/text Jacob directly at{" "}
        <a href={`tel:${BRAND.jacobTel}`}>{BRAND.jacobPhone}</a>.
      </p>
    </aside>
  );
}
