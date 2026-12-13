// The registry: every app Monetra can read, and every kind of spending.
// Shared by the service worker, the Monetra page and the popup, so a name,
// colour or origin is only ever written down once.
//
// Each app shows its real logo (icons/logos); the brand hue backs the map lines
// and is the fallback monogram tile.

export const CATEGORIES = {
  Food:      { label: 'Food',      color: '#da704d', glyph: 'bowl' },
  Groceries: { label: 'Groceries', color: '#d9b23a', glyph: 'basket' },
  Shopping:  { label: 'Shopping',  color: '#4285f4', glyph: 'bag' },
  Fashion:   { label: 'Fashion',   color: '#a78bfa', glyph: 'tag' },
  Other:     { label: 'Other',     color: '#9aa3af', glyph: 'dot' },
};

// site: the shop's home page; clicking its logo or name opens it.
// ready: an adapter exists in src/adapters. Apps without one are listed so the
// map is honest about what is coming, and cannot be connected yet.
// beta: read from the site's own orders page (page-reader.js) and not yet
// checked against a live account; the card says so.
export const APPS = [
  {
    id: 'swiggy', logo: 'swiggy', name: 'Swiggy', mono: 'S', color: '#fc8019', category: 'Food',
    note: 'Food delivery',
    origins: ['https://www.swiggy.com/*'],
    syncUrl: 'https://www.swiggy.com/my-account/orders',
    site: 'https://www.swiggy.com/',
    ready: true,
  },
  {
    // Shares swiggy.com with Swiggy: one sign-in and one site permission
    // serve both cards.
    id: 'instamart', logo: 'instamart', name: 'Instamart', mono: 'I', color: '#5ac85a', category: 'Groceries',
    note: 'Swiggy groceries in minutes',
    origins: ['https://www.swiggy.com/*'],
    syncUrl: 'https://www.swiggy.com/my-account/orders',
    site: 'https://www.swiggy.com/instamart',
    ready: true, beta: true,
  },
  {
    id: 'zomato', logo: 'zomato', name: 'Zomato', mono: 'Z', color: '#e23744', category: 'Food',
    note: 'Delivery orders',
    origins: ['https://www.zomato.com/*'],
    syncUrl: 'https://www.zomato.com/',
    site: 'https://www.zomato.com/',
    ready: true,
  },
  {
    id: 'amazon', logo: 'amazon', name: 'Amazon', mono: 'a', color: '#ff9900', category: 'Shopping',
    note: 'amazon.in, including Amazon Now',
    origins: ['https://www.amazon.in/*'],
    syncUrl: 'https://www.amazon.in/your-orders/orders',
    site: 'https://www.amazon.in/',
    ready: true,
  },
  {
    id: 'flipkart', logo: 'flipkart', name: 'Flipkart', mono: 'F', color: '#2874f0', category: 'Shopping',
    note: 'Including Minutes',
    origins: ['https://www.flipkart.com/*'],
    syncUrl: 'https://www.flipkart.com/account/orders',
    site: 'https://www.flipkart.com/',
    ready: true, beta: true,
  },
  {
    id: 'blinkit', logo: 'blinkit', name: 'Blinkit', mono: 'b', color: '#f8cb46', category: 'Groceries',
    note: 'Groceries in minutes',
    origins: ['https://blinkit.com/*'],
    syncUrl: 'https://blinkit.com/account/orders',
    site: 'https://blinkit.com/',
    ready: true, beta: true,
  },
  {
    id: 'zepto', logo: 'zepto', name: 'Zepto', mono: 'z', color: '#7b2ff7', category: 'Groceries',
    note: 'Groceries in minutes',
    origins: ['https://www.zeptonow.com/*', 'https://www.zepto.com/*'], // zeptonow.com now redirects to zepto.com
    syncUrl: 'https://www.zepto.com/account', // orders are listed on the account page
    site: 'https://www.zepto.com/',
    ready: true, beta: true,
  },
  {
    id: 'jiomart', logo: 'jiomart', name: 'JioMart', mono: 'J', color: '#0a7dc2', category: 'Groceries',
    note: 'Groceries and more',
    origins: ['https://www.jiomart.com/*'],
    syncUrl: 'https://www.jiomart.com/profile/orders', // moved from /customer/orderhistory (now a 404) in Dec 2026
    site: 'https://www.jiomart.com/',
    ready: true, beta: true,
  },
  {
    id: 'myntra', logo: 'myntra', name: 'Myntra', mono: 'M', color: '#ff3f6c', category: 'Fashion',
    note: 'Fashion orders',
    origins: ['https://www.myntra.com/*'],
    syncUrl: 'https://www.myntra.com/my/orders',
    site: 'https://www.myntra.com/',
    ready: true, beta: true,
  },
  {
    id: 'meesho', name: 'Meesho', mono: 'm', color: '#9f2089', category: 'Shopping',
    note: 'Shopping orders',
    origins: ['https://www.meesho.com/*'],
    syncUrl: 'https://www.meesho.com/my-orders',
    site: 'https://www.meesho.com/',
    ready: true, beta: true,
  },
];

// Sample data is its own "app" so it can be shown, labelled and removed
// without ever mixing with what you actually bought.
export const SAMPLE_APP = {
  id: 'sample', name: 'Sample data', mono: '·', color: '#5ee3b0', category: null,
  note: 'Test data', origins: [], ready: true, sample: true,
};

export const ALL_APPS = [...APPS, SAMPLE_APP];

export function appById(id) {
  return ALL_APPS.find((a) => a.id === id) || null;
}

export function categoryOf(name) {
  return CATEGORIES[name] || CATEGORIES.Other;
}

const hostOf = (origin) => new URL(origin.replace('/*', '/')).host;

/**
 * Every registered app on this URL's site. Usually one; Swiggy and Instamart
 * share swiggy.com.
 */
export function appsForUrl(url) {
  if (!url) return [];
  let host;
  try { host = new URL(url).host; } catch { return []; }
  return APPS.filter((a) => a.origins.some((o) => hostOf(o) === host));
}

/** The first registered app on this URL's site, if any. */
export function appForUrl(url) {
  return appsForUrl(url)[0] || null;
}

/** Other apps that need the same site permission as this one. */
export function sharesOrigin(app) {
  return APPS.filter((a) => a.id !== app.id && a.origins.some((o) => app.origins.includes(o)));
}
