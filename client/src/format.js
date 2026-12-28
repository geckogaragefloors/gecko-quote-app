const DATE = { timeZone: "America/Phoenix", month: "long", day: "numeric", year: "numeric" };
const TIME = { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" };

export function money(amount) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);
}

export function formatDate(iso) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-US", DATE).format(new Date(iso));
}

export function formatWhen(iso) {
  if (!iso) return "";
  const date = formatDate(iso);
  const time = new Intl.DateTimeFormat("en-US", TIME).format(new Date(iso));
  return `${date} at ${time}`;
}

export function projectLabel(quote) {
  return `${quote.garageLabel} · ${Number(quote.sqft).toLocaleString("en-US")} sq ft`;
}
