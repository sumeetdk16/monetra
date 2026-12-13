# Monetra

**Your Money. Your Mantra.** · *Track Smart. Spend Wise.*

Monetra is a browser extension that brings your spending from food, grocery and shopping apps into one dashboard: Swiggy, Swiggy Instamart, Zomato, Amazon, Flipkart, Blinkit, Zepto, JioMart, Myntra and Meesho.

It reads your order history the way you would, from the apps you are already signed in to, and keeps everything in this browser. There is no account, no server and no analytics.

Website: **https://monetra-jet.vercel.app**

> **Status.** The dashboard, storage, analytics, sync pipeline, website and site bridge work end to end. The app readers have not yet been verified against live accounts (see [App support](#app-support)). Compare your first sync with the app itself.

---

## Download and install

Monetra is not on the Chrome Web Store yet, so you install it as an unpacked extension. It takes about a minute and works in Chrome, Brave, Edge, Arc and other Chromium browsers (version 117 or later).

1. **Download.** Open [monetra-jet.vercel.app](https://monetra-jet.vercel.app) and press **Download for Chrome**. You get `monetra.zip`.
2. **Unzip** it, and move the `monetra` folder somewhere it can stay, for example `Documents/monetra`.
   The browser runs the extension from this folder, so do not delete or move it later.
3. **Open the extensions page:**
   - Chrome: `chrome://extensions`
   - Brave: `brave://extensions`
   - Edge: `edge://extensions`
4. Turn on **Developer mode** (top right).
5. Press **Load unpacked** and choose the `monetra` folder (the one that has `manifest.json` in it).
6. **Pin it:** click the puzzle-piece icon in the toolbar and pin Monetra, so its popup is one click away.

Monetra opens on **Connections** the first time.

### Updating

1. Download the new `monetra.zip` from the website.
2. Unzip it and **copy its files over the old ones in the same folder**.
3. On the extensions page, press the reload button (↻) on the Monetra card.

Keep the same folder. The browser gives an unpacked extension its ID from the folder's location, and your orders are stored under that ID. If you load it from a new folder, it starts empty. To move anyway, first use **Settings → Export everything**, then **Restore a backup** in the new copy.

### Uninstalling

Press **Remove** on the Monetra card on the extensions page. This deletes all of Monetra's data from the browser. Then delete the folder.

---

## How to use it

### 1. Connect an app
On **Connections**, press **Connect** on an app's card. The browser asks once whether Monetra may read that one site. Monetra cannot see any site until you say yes.

### 2. Sign in if asked
If you are signed out of that app, Monetra brings its tab to the front. Sign in as usual. Monetra notices and reads your orders by itself. You can also press **I've signed in**.

### 3. Look around
| Page | What it shows |
| --- | --- |
| **Money Overview** | Your total for the period, refunds, orders and apps. A route map runs from all spending to each kind of spending to each store. **Insights** adds a year calendar of the days you spent, payment methods, refunds, categories, a month-by-month recap, a trend line and your favourite items. |
| **Transactions** | Every order from every app. Search, filter by app, store, year, status, payment or date, sort, and export CSV or JSON. |
| **Connections** | Each app wired to the Monetra hub. Connect, sync or disconnect an app on its card. The hub shows how many are connected, one segment per app. |
| **App page** | Click an app for its own timeline, favourites, top stores and orders. |
| **Settings** | Light or dark theme, refresh when you visit an app, how many years back to read (1–5), whether the website may show your spending, export and restore a backup, and "Disconnect all and delete". |
| **Feedback** | Ask for an app or report a problem. Saved in this browser. |

### 4. Use the popup
Click the toolbar icon for this month so far (compared with last month to the same date), a 30-day strip, each app's state, **Sync all** and **Open Monetra**.

### Try it without connecting anything
On **Connections**, press **Load sample** for about a year of made-up orders, so you can see every chart. **Remove** takes it away again.

### Staying up to date
After the first full read, opening a connected app in a tab refreshes it, at most every 30 minutes. Later syncs stop at the first order Monetra already has. You can turn this off in Settings, and sync any app by hand from its card or with **Sync all**.

---

## Privacy

- **Reads:** order date and time, items, amounts, payment method, status, refunds and cancellations. Only from apps you connect, and only while you are signed in to them.
- **Never touches:** passwords, OTPs, card, UPI or bank details, other websites or your browsing history. It cannot place, change or cancel an order.
- **Stores:** everything in the browser's extension storage on this device. **Disconnect** on an app deletes its orders. Uninstalling deletes everything.
- **The website** has no copy of your orders. With the extension installed, the site asks it, inside your browser, for your orders and draws them locally. Turn this off in **Settings → Show my spending on the Monetra website**.

Monetra is not affiliated with any of the apps it reads.

---

## App support

| App | Status | How it reads |
| --- | --- | --- |
| Swiggy (food) | Written, not yet verified | `GET /dapi/order/all?order_id=<last>` (JSON, paged), food orders only |
| Swiggy Instamart | Beta, not yet verified | Same route as Swiggy, grocery (DASH / Instamart) orders only; shares the swiggy.com permission |
| Zomato | Written, not yet verified | `GET /webroutes/user/orders?page=N` (JSON) |
| Amazon.in | Written, not yet verified | `/your-orders/orders?timeFilter=year-YYYY&startIndex=N` (HTML, read by visible text) |
| Flipkart (incl. Minutes) | Beta, not yet verified | Orders page, read by the page reader |
| Blinkit | Beta, not yet verified | Orders page, read by the page reader |
| Zepto | Beta, not yet verified | Orders page, read by the page reader |
| JioMart | Beta, not yet verified | Orders page, read by the page reader |
| Myntra | Beta, not yet verified | Orders page, read by the page reader |
| Meesho | Beta, not yet verified | Orders page (`/my-orders`), read by the page reader |

None of these are public APIs. Field names come from shapes the sites have returned before, and they are read defensively. To check an app, sign in, open DevTools → Network on its orders page, and compare the response with its adapter in `src/adapters/`.

The **page reader** (`src/adapters/page-reader.js`) handles apps that draw their order history in the browser. It finds the largest run of look-alike cards that each show a date and a ₹ amount, then reads the date, total (skipping struck-out MRPs), refund, status, payment and items from each card. It scrolls or presses "Load more" until it meets a known order or the year limit.

---

## For developers

### Project layout

```
manifest.json          extension manifest (MV3)
src/                   the extension
  background/          service worker: permissions, tabs, sync, auto-refresh
  adapters/            one reader per app, the page reader, and the registry
  app/                 the dashboard: router (app.js), views/, SVG charts, shared UI
  popup/               toolbar popup
  bridge/              content script that lets the website draw your data
  shared/              app list, order shape, analytics, formatting, storage,
                       sample data, icons, mat background, stylesheets
icons/                 extension icons and app logos (logos/)
fonts/                 DM Sans, Bricolage Grotesque, Plus Jakarta Sans, Inter Tight
                       (variable, latin, OFL), bundled so no font request leaves the browser
site/                  the website: index.html, privacy.html, its scripts and styles
  img/                 photos and textures (food/ for the sample order cards)
  vendor/              three.js, for the crumpled-paper effect
scripts/               build-web.js (site build), zip-extension.js, make_icons.py
test/                  node --test unit tests, fixtures, page-reader.html (browser test)
```

`web/` is the build output for the website and is not committed.

### Commands

```sh
npm test          # unit tests: analytics, formatting, normalisers (no dependencies)
npm run preview   # serve the repo at http://localhost:8765
npm run build     # assemble web/ (site + shared modules + monetra.zip)
npm run zip       # just build monetra.zip in the repo root
npm run icons     # regenerate icons (Python, stdlib only)
```

With `npm run preview` running:
- **Dashboard without the extension:** `http://localhost:8765/src/app/app.html?demo#/overview`. Storage falls back to localStorage and sample data loads. Add `&theme=dark` to start in dark mode.
- **Website:** `http://localhost:8765/site/`. It shows sample data, or your real spending when the extension is loaded.
- **Page reader test:** `http://localhost:8765/test/page-reader.html` should say PASS.

To work on the extension itself, load the repo folder unpacked (see [Download and install](#download-and-install)) and press reload on its card after each change.

### Deploying the website

The site is on Vercel. **Pushing to `main` deploys it:** Vercel runs `scripts/build-web.js` (see `vercel.json`), which builds `web/` and packs a fresh `monetra.zip` from `manifest.json`, `src/`, `icons/` and `fonts/`. The download on the site is therefore always the extension as it is on `main`. To deploy by hand, run `npm run deploy` from the repo root.

When the Chrome Web Store listing is live, set `STORE_URL` in `site/site.js` and the download buttons point there instead.

### Adding an app

1. Write `src/adapters/<id>.js` with `inPage()` (self-contained, because it is serialised into the tab) and `normalize()`. For a site that draws its orders in the page, `pageReader({ app, store, category })` builds both.
2. Register it in `src/adapters/index.js`.
3. Add the app to `src/shared/apps.js` with `ready: true`, its origins and its orders URL, and add those origins to `optional_host_permissions` in `manifest.json`.
4. Put its logo in `icons/logos/<id>.png`.

### How a sync works

1. **Connect** calls `chrome.permissions.request` for that one site. All host access is in `optional_host_permissions`, so a fresh install can read nothing.
2. The service worker finds a loaded tab of that site, or opens one in the background, and injects the adapter's `inPage()` with `chrome.scripting.executeScript`. It calls the site's own order-history route, or reads its orders page, with your existing session. It never writes.
3. `normalize()` turns each raw row into the common order shape (`src/shared/orders.js`), and the orders are merged into `chrome.storage.local`.
4. If the site says you are signed out, the worker marks the app `needsLogin`, shows its tab when you asked for the sync, and retries once you are signed in.
5. **Disconnect** removes the site permission and deletes that app's orders.
