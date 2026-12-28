# Gecko Garage Floors — Interactive Proposals

Mobile-first quote and approval app for Gecko Garage Floors in Queen Creek, AZ.

Homeowners open a quote link, pick Good / Better / Best, choose a flake or Hybrid Stone color, and approve with no login. Jacob and Grant use the admin dashboard to create quotes, copy the share link and estimate email, and see who viewed or approved.

## Run

```bash
npm install
npm run build
npm start
```

The app listens on port 3000.

- Sample homeowner quote: `/` or `/quote/sample-customer`
- Admin dashboard: `/admin`

SQLite data is stored in `data/gecko.db` and seeded on first start with a pending sample, a viewed quote, and an approved quote.

## Tests

```bash
npm test
```

## Brand

Green `#50CB12`, black header, ROC #329666, 17601 E San Tan Blvd, Queen Creek, AZ 85142.
