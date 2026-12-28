import { firstName, garagePhrase } from "../shared/brand.js";

/**
 * Jacob's sent estimate wording, from his Dec 21, 2026 email
 * "Gecko Garage Floors Estimate - Sample 2-Car Garage".
 * The customer's first name, garage, and quote link are filled in.
 */
export function buildEstimateEmail(quote, origin) {
  const name = firstName(quote.customerName);
  const garage = garagePhrase(quote.garageLabel);
  const url = `${origin}/quote/${quote.slug}`;
  const subject =
    quote.slug === "sample-customer"
      ? "Gecko Garage Floors Estimate - Sample 2-Car Garage"
      : `Gecko Garage Floors Estimate - ${emailSubjectLabel(quote)}`;

  const body = `Hi ${name},

Thank you for taking the time to meet with me today! As we discussed, I've put together a proposal based on your ${garage} with three options to choose from, along with our flake color options, process, and lifetime warranty all in one place:

${url}

Please let me know what you think or if you have any questions.

I look forward to hopefully doing business with you!

Jacob Porter
Co-Owner | Gecko Garage Floors LLC
480-208-5719 | geckogaragefloors@gmail.com
www.geckogaragefloors.com`;

  const to = quote.email || "";
  const text = `To: ${to}\nSubject: ${subject}\n\n${body}`;
  return { to, subject, body, text, url };
}

function emailSubjectLabel(quote) {
  const street = String(quote.address || "").split(",")[0].trim();
  return street || quote.customerName;
}
