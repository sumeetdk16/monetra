# Monetra

**Your Money. Your Mantra.** · *Track Smart. Spend Wise.*

Monetra is your personal expense intelligence platform. Connect your favourite shopping, food delivery and payment apps to bring all your spending into one unified dashboard.

Stop switching between apps to understand your spending. Monetra brings your transaction history together, tracks expenses, monitors refunds, analyses payment methods and shows your spending habits, all in one place. It is a Chrome extension (Manifest V3), and everything stays in this browser. There are no accounts, no servers and no analytics.

## Brand

| Element | Choice |
| --- | --- |
| Brand | MONETRA |
| Tagline | Your Money. Your Mantra. |
| Category | Expense Intelligence |
| Primary colour | Mint green: `#5ee3b0` on dark, `#34d399` fill and `#047857` ink on light |
| Logo | Minimal M + Flow: one continuous stroke, deep to bright mint (`scripts/make_icons.py`) |
| Personality | Smart, minimal, trustworthy |
| Product motto | Track Smart. Spend Wise. |

The look is soft and friendly: a warm paper ground (or a deep green-black in dark mode), white cards with large radii, a floating pill bar, Plus Jakarta Sans for text and Inter Tight for display. Mint is the only action colour. Other hues appear only for identity, so each kind of spending is a line on the map. Light, dark, or follow the device.

> **Status.** The UI, storage, analytics, sync pipeline, website and site bridge work end to end. **No app reader has been verified against a live account yet** (see [Adapter status](#adapter-status)); do that before publishing.

## Install (load unpacked)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder (the one with `manifest.json`).
3. Monetra opens on **Connections**. Press **Load sample** to see every chart right away, or **Connect** an app you are signed in to.

## What's in it

| Page | What it does |
| --- | --- |
| **Money Overview → Route map** | The total for the period, refunds, orders and apps. A transit-style map runs All spending → kind of spending → store, with line weight set by share of spend. A side panel lists your lines and top stores. |
| **Money Overview → Insights** | **SpendMap** (year calendar: days you spent, longest streak, biggest day), total orders and average, a payment-method split, **Refund Radar**, **Where It Goes** (category donut), **Money Recap** (month by month), **SpendFlow** (trend line with a plain-language habit insight), and your favourite items. |
| **Transactions** | Every order from every app. Search items, stores or ids. Filter by app, store, year, status, payment or date range. Sort by date or amount. Export CSV or JSON. |
| **Connections** | Each app is a line into the hub. Connect, sync or disconnect it on its own card. Below the hub is the sample data and the privacy promises. |
| **App page** (`#/app/<id>`) | One app's timeline, favourites, top stores and every order. |
| **Settings** | Auto, light or dark theme, auto-refresh on visit, whether the website may show your spending, how many years back to read, export, restore a backup, and "Disconnect all and delete". |
| **Popup** | This month so far against last month to the same date, a 30-day strip, each connected line's state, Sync all, and Open Monetra. |

## How syncing works

1. **Connect** calls `chrome.permissions.request` for that one site (for example `https://www.swiggy.com/*`). Chrome asks once. All host access is in `optional_host_permissions`, so a fresh install can read nothing.
2. The service worker finds a loaded tab of that site, or opens one in the background (page readers always use the app's own orders page). It then injects the adapter's `inPage()` with `chrome.scripting.executeScript`. That function calls the same order-history endpoint the site itself uses, or reads its orders page, with your existing session. It reads and never writes.
3. The raw rows come back to the worker. `normalize()` turns each one into a common order shape (`src/shared/orders.js`), and the orders are merged into `chrome.storage.local`.
4. After the first full read, later syncs stop at the first order already stored.
5. **Auto-refresh:** when you open a connected site, it syncs again, at most every 30 minutes. You can turn this off in Settings.
6. **Disconnect** removes the site permission and deletes that app's orders.

## Adapter status

| App | Status | Source |
| --- | --- | --- |
| Swiggy (food and Instamart) | Written, not yet verified | `GET /dapi/order/all?order_id=<last>` (JSON, paged by last id) |
| Zomato | Written, not yet verified | `GET /webroutes/user/orders?page=N` (JSON) |
| Amazon.in | Written, not yet verified | `/your-orders/orders?timeFilter=year-YYYY&startIndex=N` (HTML, parsed by visible text) |
| Flipkart (incl. Minutes) | Beta, not yet verified | Orders page `/account/orders`, read by `page-reader.js` |
| Blinkit | Beta, not yet verified | Orders page `/account/orders`, read by `page-reader.js` |
| Zepto | Beta, not yet verified | Orders page `/account/orders`, read by `page-reader.js` |
| JioMart | Beta, not yet verified | Orders page `/customer/orderhistory`, read by `page-reader.js` |
| Myntra | Beta, not yet verified | Orders page `/my/orders`, read by `page-reader.js` |

**Page reader.** Blinkit, Zepto, Flipkart, Myntra and JioMart draw their order history in the browser and have no documented route, so `src/adapters/page-reader.js` reads the page the way a person would. It finds the largest run of look-alike cards that each show a date and a ₹ amount, and from each card takes the date and time, total (skipping struck-out MRPs), refund, status, payment and item lines. It scrolls or presses "Load more" until it reaches a known order or the year limit. `test/page-reader.html` checks it against a made-up fixture page. Each app's orders URL in `src/shared/apps.js` must be confirmed on a signed-in account, and the first sync should be compared with the site by eye.

None of these are public APIs. Their field names come from the shapes they have returned in the past, and they are read defensively. Before shipping, sign in to each site and open DevTools → Network on its orders page. Compare the response with the adapter, and fix any field names that differ.

To add an app, write `src/adapters/<id>.js` with `inPage()` (self-contained, since it is serialised into the tab) and `normalize()`, or build one in a line with `pageReader({ app, store, category })`. Register it in `src/adapters/index.js` and set `ready: true` in `src/shared/apps.js`.

## Project layout

```
manifest.json
fonts/            Plus Jakarta Sans + Inter Tight (variable, latin, OFL), bundled so no font request leaves the browser
icons/            generated by scripts/make_icons.py (stdlib only)
src/background/   service worker: permissions, tab handling, sync, auto-refresh
src/adapters/     one reader per app, plus the registry
src/shared/       app registry, order shape, analytics, formatting, storage, sample data, icons, ui.css
src/app/          the main page: router, views, SVG charts
src/popup/        toolbar popup
src/bridge/       site-bridge.js: content script that lets the website draw your data
site/             the Monetra website: index.html, privacy.html, site.js, site.css
test/             node --test: analytics, formatting, normalisers; page-reader.html (browser test)
```

## Develop

```sh
npm test                 # 15 unit tests, no dependencies
npm run icons            # regenerate icons
npm run preview          # python3 -m http.server 8765
```

With the preview server running, open `http://localhost:8765/src/app/app.html?demo#/overview`. Outside the extension, `chrome.storage` is swapped for localStorage and the sample data loads automatically. Add `&theme=dark` or `&mode=dash` to jump straight to those views.

- **Website:** `http://localhost:8765/site/` shows sample data. With the extension loaded unpacked, it draws your real spending.
- **Page reader test:** `http://localhost:8765/test/page-reader.html` should say PASS.

## The website

`site/` is the public Monetra site: hero, the apps it works with, your spending, features, how it works, privacy, FAQ and a privacy policy. It reuses the extension's own stylesheets and chart code, so it is static and has no build step. Serve the project root and open `/site/`.

The site has no server copy of anyone's orders. When the extension is installed, `src/bridge/site-bridge.js` runs on the site's origin and, if **Settings → Show my spending on the Monetra website** is on (the default), answers the page's `postMessage` request with your orders from `chrome.storage.local`. The page draws them locally, and a sync that finishes while it is open redraws it. Otherwise the site shows labelled sample data.

**Before launch:**
- Add the production origin (for example `https://your-domain/*`) to `content_scripts[0].matches` in `manifest.json`. Today it lists only `localhost:8765/site/*` for development.
- Set `STORE_URL` in `site/site.js` once the Chrome Web Store listing is live.
- Deploy the project root as static files (the site imports `../src/...`), or copy `site/`, `src/shared`, `src/app/charts.js`, `src/app/ui.js`, `src/app/app.css`, `fonts/` and `icons/` keeping their relative paths.

## Privacy

- **Reads:** order date and time, items, amounts, payment method, status, refunds and cancellations. It reads only from apps you connect, and only while you are signed in to them.
- **Never touches:** passwords, OTPs, card, UPI or bank details, other websites, or your browsing history. It never places, changes or cancels an order.
- **Stores:** everything in `chrome.storage.local` on this device. Uninstalling deletes it all.

Monetra is not affiliated with any of the apps it reads.
