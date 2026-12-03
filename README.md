# Gold Tracker

A small installable web app (PWA). The **Buy** tab is a fast scrap-gold payout calculator (weight in g/dwt/ozt → one-tap karat → pay % chips/slider → live payout and estimated profit → editable ticket). The **Prices** tab shows gold and silver prices per troy ounce and per gram, with an interactive chart back to the 1960s (gold to 1833) and a private holdings calculator. The **Ask** tab is the AI Q&A. The **Reviews** tab is where testers can rate the app.

**Install on iPhone:** open the site in Safari → Share → Add to Home Screen.

## Data (all real, no API keys)
1. World Bank Commodity Price Data (Pink Sheet): monthly average gold and silver, 1960 to the latest month.
2. [datasets/gold-prices](https://github.com/datasets/gold-prices): monthly gold before 1960.
3. Yahoo Finance COMEX front-month futures (GC=F, SI=F): daily closes since Aug 2000, plus the prior close.
4. [Coinbase](https://api.coinbase.com/v2/prices/XAU-USD/spot) (XAU and XAG in USD and CAD, plus USD/CAD): live gold and silver, fetched in the browser every 45 seconds while the app is open, paused when it is in the background, and refreshed immediately when you come back. If Coinbase is unreachable, the app falls back to [gold-api.com](https://gold-api.com) prices and a Bank of Canada USD/CAD rate. Spot markets typically close Friday around 5:00 p.m. New York time and reopen Sunday evening, so the price may not move over the weekend.
5. Historical CAD: World Bank official exchange rate [PA.NUS.FCRF](https://data.worldbank.org/indicator/PA.NUS.FCRF) (annual, 1960–2016) and [Bank of Canada FXUSDCAD](https://www.bankofcanada.ca/valet/docs) (daily from 2017), stored as CAD per 1 USD. The daily data job also tries [FRED DEXCAUS](https://fred.stlouisfed.org/series/DEXCAUS) when it is reachable. Chart points before 1960 use the first available rate and are labeled.
6. World currencies: [Open ExchangeRate-API](https://open.er-api.com/v6/latest/USD) mid-market rates from USD, with a [currency-api](https://github.com/fawazahmed0/exchange-api) fallback. Rates are cached in localStorage and refreshed about every 30 minutes while the app is open. A stale label appears if the last successful fetch is more than six hours old. Historical chart points in currencies other than USD or CAD use today’s rate and are labeled approximate.

A searchable currency menu in the header lists ISO 4217 world currencies (code, name, and symbol), with USD and CAD pinned at the top. The choice is remembered in localStorage and is used for live spot, Buy-tab math, payouts, profit, ticket totals, holdings, the chart, and AI answers. Ticket items remember the currency and locked spot they were priced in; older items without a currency field are treated as USD. Tapping “Use current spot” updates both the locked price and the item’s currency. Amounts are formatted with `Intl.NumberFormat`.

Gold karat chips on the Buy tab (and in ticket edit and holdings) are 8, 9, 10, 12, 14, 15, 16, 18, 20, 21, 22, 23 and 24k. New karats use purity k/24; 14k stays 58.5% and 24k stays .999 so existing tickets do not change. On a phone the chips wrap to two rows, with the most common (8, 9, 10, 14, 18, 22, 24k) on the first row and the rest shifted one column right so 23k lines up under 24k.

The Buy tab unit toggle (g / dwt / ozt) only changes how ticket weights are shown. The amount you typed is stored as-is and is converted for display (1 dwt = 1.55517 g, 1 ozt = 31.1035 g), so toggling back and forth does not drift.

`scripts/update_data.py` rebuilds `data/prices.json`. The GitHub Action in `.github/workflows/update-data.yml` runs it several times a day and publishes the site to the `gh-pages` branch, which GitHub Pages serves.

## AI
The “Ask about gold” box tries several free, keyless Pollinations endpoints (OpenAI-compatible POST, then GET), with a 12-second timeout and a retry before moving on. Answers are grounded in the current spot (in the selected currency), holdings, and recent history, and the last answer for a question is cached for a few minutes. If every service fails, the app answers common questions from its own price data; otherwise it shows “AI is busy, try again” with a retry button. Never put an API key in the app’s code (`WORKER_URL` in `app.js` is left blank). To use your own model, deploy `worker/ai-proxy.js` as a Cloudflare Worker with your key stored as a secret, then paste the Worker URL into the app's AI settings (gear icon).

Holdings stay in the phone's localStorage. AI answers are not financial advice.

The app uses a floating frosted pill-shaped bottom navigation (Buy, Prices, Ask, and Reviews) with a serif wordmark, airy rounded cards, and a muted teal / sand / dusty-blue palette in light and dark mode. The bar is pinned to the bottom of the screen (`position: fixed`, `bottom: env(safe-area-inset-bottom)`, no transform on the fixed container) and hides with a short fade and slide while the on-screen keyboard is open, then returns when the keyboard closes.

## Usage and feedback
A first-visit notice links to `privacy.html` and lets you opt out. If analytics are allowed, anonymous usage (app opens, daily active, currency changes, ticket items, AI questions, and reviews) is sent to the Veleven AI PostHog project. There are no names, emails, or IP addresses, and session recording and autocapture are off. Reviews submitted from the Reviews tab, or from the optional weekly prompt, appear as `app_feedback` events in that project (`source` is `reviews_tab` or `popup`). The prompt is not shown on the first open, at most once per week per device, and can be dismissed or turned off with “Don’t ask again.” The app stays free during beta; there is no subscription or paywall.

A “Used by N people” line in the footer counts unique devices, once per device, through the keyless [Abacus](https://abacus.jasoncameron.dev) counter API. The number starts when this feature shipped; existing testers are counted the next time they open the app. If the counter cannot be reached, the line is hidden.

## Updates
Bump `VERSION` in `sw.js` and `APP_VERSION`/`BUILD_DATE` in `app.js` on every deploy. Installed copies check for a new service worker on launch, when brought to the foreground, and every 15 minutes, then show "Update available · tap to refresh".
