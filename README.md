# Gold Tracker

A small installable web app (PWA). The **Buy** tab is a fast scrap-gold payout calculator (weight in g/dwt/ozt → one-tap karat → pay % chips/slider → live payout and estimated profit → editable ticket). The **Prices** tab shows gold and silver prices per troy ounce and per gram, with an interactive chart back to the 1960s (gold to 1833), a private holdings calculator, and an AI Q&A box.

**Install on iPhone:** open the site in Safari → Share → Add to Home Screen.

## Data (all real, no API keys)
1. World Bank Commodity Price Data (Pink Sheet): monthly average gold and silver, 1960 to the latest month.
2. [datasets/gold-prices](https://github.com/datasets/gold-prices): monthly gold before 1960.
3. Yahoo Finance COMEX front-month futures (GC=F, SI=F): daily closes since Aug 2000, plus the prior close.
4. [Coinbase](https://api.coinbase.com/v2/prices/XAU-USD/spot) (XAU-USD and XAG-USD spot): live gold and silver, fetched in the browser every 45 seconds while the app is open, paused when it is in the background, and refreshed immediately when you come back. If Coinbase is unreachable, the app falls back to [gold-api.com](https://gold-api.com). Spot markets typically close Friday around 5:00 p.m. New York time and reopen Sunday evening, so the price may not move over the weekend.

The Buy tab unit toggle (g / dwt / ozt) only changes how ticket weights are shown. The amount you typed is stored as-is and is converted for display (1 dwt = 1.55517 g, 1 ozt = 31.1035 g), so toggling back and forth does not drift.

`scripts/update_data.py` rebuilds `data/prices.json`. The GitHub Action in `.github/workflows/update-data.yml` runs it several times a day and publishes the site to the `gh-pages` branch, which GitHub Pages serves.

## AI
By default the app uses the free, keyless Pollinations endpoint. To use your own model, deploy `worker/ai-proxy.js` as a Cloudflare Worker with your key stored as a secret, then paste the Worker URL into the app's AI settings (gear icon). Never put a key in the app's code.

Holdings stay in the phone's localStorage. AI answers are not financial advice.

## Updates
Bump `VERSION` in `sw.js` and `APP_VERSION`/`BUILD_DATE` in `app.js` on every deploy. Installed copies check for a new service worker on launch, when brought to the foreground, and every 15 minutes, then show "Update available · tap to refresh".
