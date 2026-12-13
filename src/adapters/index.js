// Adapter registry. An adapter is two functions:
//
//   inPage(options)  injected into a signed-in tab of the shop with
//                    chrome.scripting.executeScript. It is serialised, so it
//                    must be fully self-contained (no imports, no closures).
//                    Resolves { ok: true, orders: raw[] } or
//                    { ok: false, error: 'signin' | 'http' | 'network' | 'format', detail }.
//   normalize(raw)   runs in the service worker; turns one raw row into an
//                    order via makeOrder.
//
// To add an app: write src/adapters/<id>.js (or build one with pageReader),
// register it here, and flip `ready: true` for it in src/shared/apps.js.

import * as swiggy from './swiggy.js';
import * as instamart from './instamart.js';
import * as zomato from './zomato.js';
import * as amazon from './amazon.js';
import * as flipkart from './flipkart.js';
import * as blinkit from './blinkit.js';
import * as zepto from './zepto.js';
import * as jiomart from './jiomart.js';
import * as myntra from './myntra.js';
import * as meesho from './meesho.js';

// Swiggy, Instamart, Zomato and Amazon call the order-history route each site uses.
// The rest read the site's own orders page through page-reader.js
// (`pageOnly`), so the worker opens that exact page before injecting.
export const ADAPTERS = { swiggy, instamart, zomato, amazon, flipkart, blinkit, zepto, jiomart, myntra, meesho };
