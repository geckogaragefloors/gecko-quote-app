import { useEffect, useState } from "react";
import { Chrome } from "./Chrome";
import { QuotePage } from "./QuotePage";
import { AdminPage } from "./AdminPage";
import { BRAND } from "../../shared/brand.js";

function useRoute() {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function navigate(to) {
    const url = new URL(to, window.location.origin);
    if (url.pathname === window.location.pathname && url.search === window.location.search) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    window.history.pushState({}, "", url.pathname + url.search);
    setPath(url.pathname);
    window.scrollTo(0, 0);
  }

  return { path, navigate };
}

function quoteSlug(path) {
  if (path === "/" || path === "/quote" || path === "/quote/") return "sample-customer";
  const match = path.match(/^\/quote\/([a-z0-9-]+)\/?$/);
  return match ? match[1] : null;
}

export default function App() {
  const { path, navigate } = useRoute();
  const slug = quoteSlug(path);
  const mode = path === "/admin" ? "admin" : slug ? "homeowner" : "homeowner";
  const remembered = typeof sessionStorage !== "undefined" ? sessionStorage.getItem("gecko-last-quote") : null;
  const homeownerPath = slug ? `/quote/${slug}` : remembered || "/quote/sample-customer";

  let page = <NotFound navigate={navigate} />;
  if (path === "/admin") page = <AdminPage navigate={navigate} />;
  else if (slug) page = <QuotePage key={slug} slug={slug} />;

  return (
    <div className="sheet">
      <Chrome mode={path === "/admin" ? "admin" : mode} navigate={navigate} homeownerPath={homeownerPath} />
      {page}
    </div>
  );
}

function NotFound({ navigate }) {
  return (
    <main className="page narrow">
      <h1>We couldn't find that page.</h1>
      <p className="lede">The link may be missing a few letters. Call Jacob and he will send a fresh one.</p>
      <p><a className="btn primary" href={`tel:${BRAND.jacobTel}`}>Call {BRAND.jacobPhone}</a></p>
      <p><button type="button" className="btn ghost" onClick={() => navigate("/quote/sample-customer")}>View the sample estimate</button></p>
    </main>
  );
}
