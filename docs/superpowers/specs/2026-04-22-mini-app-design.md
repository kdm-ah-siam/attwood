# Attwood Cambodia Telegram Mini App — Design Spec

**Date:** 2026-04-22  
**Status:** Approved

---

## Context

The existing AttwoodCambodia_Bot is a button-driven Telegram bot for a premium spirits retailer in Phnom Penh. While functional, the inline-button UX is limited — no product images, no real-time cart feedback, and a linear checkout flow that can feel clunky. A Telegram Mini App (Web App) adds a rich, mobile-native storefront without replacing the bot. The bot remains the primary interaction layer; the mini app is an optional enhanced experience launched via a "Shop Now" button.

---

## Goal

Build a bilingual (EN/KH) Telegram Mini App that gives customers a polished product browsing, cart, and checkout experience — using the same data sources the bot already uses, with no new API server required.

---

## Architecture

### Frontend
- **Single file:** `app/index.html` — all HTML, CSS, and JS embedded in one file
- **No build step** — vanilla HTML/CSS/JS, deployable anywhere static files are hosted
- **Telegram Mini App SDK** — loads `telegram-web-app.js` from Telegram CDN
- **Local dev serving:** `serve.js` — minimal Express static server for the `app/` directory

### Data Sources (read-only, fetched client-side)
- Products, FAQ, Promotions fetched directly from Google Sheets CSV export URLs
- Same Sheet ID already used by the bot: `1PwTDuVsfvSPtp69L0qaPMfz1sLErpunYYmF2Lz6b9b0`
- GIDs: products=`225666453`, FAQ=`1245277038`, promotions=`282532107`
- No caching layer needed in the mini app (Sheets serves CSV fast enough for page load)

### Order Submission (bot bridge)
- On checkout confirm: `Telegram.WebApp.sendData(JSON.stringify(orderPayload))`
- Payload: `{ items: [{name, qty, price_usd}], customer: {name, phone, address, payment}, total_usd }`
- Bot receives via `message:web_app_data` handler → saves to MySQL → notifies staff group → replies to customer with confirmation

### Language
- Reads `Telegram.WebApp.initDataUnsafe.user.language_code` on load
- `km` → Khmer UI strings; anything else → English
- Falls back to English when opened outside Telegram (browser testing)
- All UI strings defined in a single `STRINGS` object at the top of `app/index.html`

---

## Views

All views live in the single `app/index.html`. Only one view is visible at a time — toggled by JS `showView(name)`.

| View | Description |
|------|-------------|
| **home** | Promo banner · horizontal category chips · 2-column product grid |
| **product** | Product name, description, price, quantity selector, Add to Cart button |
| **cart** | Item list with +/− quantity controls · subtotal · free delivery notice · Checkout button |
| **checkout** | Name · phone · address · payment method (ABA Pay / COD) · Confirm button |
| **success** | Order confirmation screen · summary · Close mini app button |
| **promotions** | Active promo cards with title, description, terms |
| **faq** | Accordion FAQ list · business hours · delivery info · contact |
| **orders** | Latest order status timeline (pending → confirmed → out_for_delivery → delivered) |

### Bottom Navigation
Fixed bottom bar with 4 tabs: Shop · Promos · Help · Orders. Active tab highlighted in gold.

### Header
Logo + brand name on left. Language toggle (EN / ខ្មែរ) + cart badge on right.

---

## Visual Design

- **Background:** `#0f0f1a` (deep navy-black)
- **Surface:** `#1e1e2e` (card backgrounds)
- **Accent / CTA:** `#f0a500` (gold — buttons, prices, active states)
- **Promo banner:** `linear-gradient(135deg, #8b1a1a, #c0392b)` (dark red)
- **Text:** `#ffffff` primary · `#aaaaaa` secondary
- **Border radius:** 10px for cards, 20px for chips/pills
- **Font:** System sans-serif (no external font dependency)

---

## Cart State

- Stored in `localStorage` under key `attwood_cart`
- Structure: `[{ id, name_en, name_km, price_usd, qty }]`
- Persists across page reloads within the same Mini App session
- Cleared on successful order submission

---

## Order Status Tracking

- On successful checkout, the order payload (including a client-generated order reference) is stored in `localStorage` under `attwood_last_order`
- The Orders view displays the last order's items, total, and the status that the bot sends back to the user as a plain Telegram message (e.g. "✅ Your order #42 is confirmed!")
- The mini app shows a static status read from `localStorage` key `attwood_last_order_status`, which is set to `pending` at checkout and can only be updated if the user reopens the mini app after the bot has sent them a status update — the update flow is: bot message → user taps → mini app opens fresh → status shown as `pending` (live status requires the optional Express endpoint described below)
- **Simplified scope:** The Orders view shows the last submitted order summary + a "pending" status. Real-time status updates remain in the bot's Telegram messages to the user. This keeps the mini app fully static with no backend dependency.

---

## Files Created / Modified

### New Files
```
app/
  index.html       ← entire mini app (HTML + embedded CSS + JS)
serve.js           ← tiny Express static server (dev + production self-hosting option)
```

### Modified Files
```
src/bot.js         ← add web_app_data handler; add WebApp button to /start menu
src/handlers/menu.js ← add "🛒 Open Shop" WebApp button
package.json       ← add express dependency (for serve.js)
```

---

## Bot Changes Detail

### `src/handlers/menu.js`
Add an `InlineKeyboard` button of type `web_app` pointing to the mini app URL (read from `config.MINI_APP_URL`).

### `src/bot.js`
Add handler:
```js
bot.on('message:web_app_data', async (ctx) => {
  const order = JSON.parse(ctx.message.web_app_data.data);
  // save to MySQL via db.js (same pattern as checkout.js)
  // notify staff via notify.js
  // reply to customer with confirmation
});
```

### `src/config.js`
Add `MINI_APP_URL` from `.env` — the HTTPS URL where `app/index.html` is hosted.

---

## Deployment

- **Development:** run `node serve.js` → serves `app/` on port 3000 → ngrok tunnel provides HTTPS URL → set as `MINI_APP_URL` in `.env`
- **Production:** deploy `app/index.html` to GitHub Pages or Netlify (free, automatic HTTPS), set the URL as `MINI_APP_URL`

---

## Out of Scope

- Admin/staff dashboard (bot commands handle this already)
- Payment gateway integration (ABA Pay QR / COD remain as-is)
- Product images (Google Sheets has no image column — emoji placeholders used)
- AI chat in the mini app (stays in the bot's free-text handler)
