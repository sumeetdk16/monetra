// Sample pocket: about 14 months of believable orders, so the map has
// something to draw before any real app is connected. Every store name here is
// made up. Seeded, so the same day always produces the same pocket.

import { makeOrder } from './orders.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STORES = {
  Food: [
    { name: 'Demo Eats', w: 5, menu: [['Paneer Butter Masala', 260], ['Masala Dosa', 140], ['Chicken Biryani', 320], ['Veg Thali', 220], ['Cold Coffee', 150], ['Gulab Jamun', 90]] },
    { name: 'Biryani Junction', w: 3, menu: [['Hyderabadi Chicken Biryani', 349], ['Mutton Biryani', 449], ['Raita', 49], ['Double ka Meetha', 119]] },
    { name: 'Dosa Lane', w: 2, menu: [['Ghee Roast Dosa', 160], ['Idli Vada', 110], ['Filter Coffee', 60], ['Pongal', 120]] },
    { name: 'Roll Republic', w: 2, menu: [['Paneer Tikka Roll', 170], ['Egg Chicken Roll', 190], ['Fries', 110]] },
    { name: 'Bowl Theory', w: 1, menu: [['Burrito Bowl', 299], ['Greek Salad', 249], ['Cold Pressed Juice', 149]] },
    { name: 'Midnight Momos', w: 1, menu: [['Steamed Momos', 139], ['Fried Momos', 159], ['Thukpa', 199]] },
  ],
  Groceries: [
    { name: 'Demo Mart', w: 4, menu: [['Milk 1L', 68], ['Brown Bread', 50], ['Eggs, 12', 96], ['Bananas', 60], ['Curd 400g', 55], ['Tomatoes 1kg', 48], ['Onions 1kg', 42]] },
    { name: 'Ten-Minute Pantry', w: 3, menu: [['Coffee Beans 250g', 450], ['Oats 1kg', 199], ['Peanut Butter', 299], ['Basmati Rice 5kg', 649], ['Atta 5kg', 289]] },
    { name: 'Green Basket', w: 1, menu: [['Detergent 2kg', 399], ['Dishwash Gel', 189], ['Tissue Rolls', 249]] },
  ],
  Shopping: [
    { name: 'Demo Store', w: 3, menu: [['USB-C Cable', 399], ['Wireless Earbuds', 1999], ['Phone Case', 499], ['Power Bank 10000mAh', 1299]] },
    { name: 'Book Nook', w: 2, menu: [['Paperback novel', 349], ['Notebook pack', 249], ['Fountain pen', 599]] },
    { name: 'Home Corner', w: 1, menu: [['Desk Lamp', 1299], ['Bedsheet set', 1499], ['Water bottle', 549]] },
  ],
  Fashion: [
    { name: 'Thread & Co', w: 1, menu: [['Cotton T-shirt', 599], ['Denim Jeans', 1799], ['Running Shoes', 2799], ['Socks, 3 pairs', 299]] },
  ],
};

const PAYMENTS = [['UPI', 34], ['Card', 26], ['Wallet', 24], ['Cash / COD', 16]];

function weighted(r, list, w = (x) => x.w) {
  const total = list.reduce((s, x) => s + w(x), 0);
  let t = r() * total;
  for (const x of list) if ((t -= w(x)) <= 0) return x;
  return list[list.length - 1];
}

export function generateSample(now = Date.now()) {
  const today = new Date(now);
  const r = rng(today.getFullYear() * 1000 + 7);
  const out = [];
  let n = 1;
  const start = new Date(today.getFullYear() - 1, today.getMonth() - 1, 1);

  for (let d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
    const dow = d.getDay();
    const m = d.getMonth();
    const festive = m === 9 || m === 10; // October, November
    const weekend = dow === 0 || dow === 5 || dow === 6;
    const chances = {
      Food: 0.14 + (dow === 4 ? 0.22 : 0) + (weekend ? 0.1 : 0),
      Groceries: 0.09 + (dow === 0 ? 0.08 : 0),
      Shopping: 0.03 + (festive ? 0.07 : 0),
      Fashion: 0.008 + (festive ? 0.03 : 0),
    };
    for (const [cat, p] of Object.entries(chances)) {
      if (r() > p) continue;
      const store = weighted(r, STORES[cat]);
      const lines = 1 + Math.floor(r() * (cat === 'Groceries' ? 5 : cat === 'Food' ? 3 : 1.4));
      const picked = new Map();
      for (let i = 0; i < lines; i++) {
        const [name, price] = store.menu[Math.floor(r() * store.menu.length)];
        const it = picked.get(name) || { name, qty: 0, price };
        it.qty += r() < 0.2 ? 2 : 1;
        picked.set(name, it);
      }
      const items = [...picked.values()];
      const fees = cat === 'Food' ? 25 + Math.round(r() * 40) : cat === 'Groceries' ? (r() < 0.5 ? 0 : 15) : 0;
      const gross = items.reduce((s, i) => s + i.qty * i.price, 0) + fees;
      const hour = cat === 'Food'
        ? (r() < 0.25 ? 12 + Math.floor(r() * 3) : 19 + Math.floor(r() * 4))
        : cat === 'Groceries' ? (r() < 0.5 ? 8 + Math.floor(r() * 3) : 18 + Math.floor(r() * 3))
        : 10 + Math.floor(r() * 12);
      const at = new Date(d.getFullYear(), m, d.getDate(), hour, Math.floor(r() * 60)).getTime();
      if (at > now) continue;
      const roll = r();
      const status = roll < 0.06 ? 'cancelled' : 'completed';
      const refund = status === 'completed' && roll > 0.97 ? Math.round(gross * 0.3) : 0;
      out.push(makeOrder({
        app: 'sample',
        id: `S${String(n++).padStart(5, '0')}`,
        store: store.name,
        category: cat,
        items,
        gross,
        refund,
        status,
        payment: weighted(r, PAYMENTS, (x) => x[1])[0],
        at,
        sample: true,
      }));
    }
  }
  return out;
}
