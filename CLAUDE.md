# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

AttwoodCambodia_Bot is a Telegram e-commerce bot for Attwood Cambodia (premium spirits retailer in Phnom Penh). Built with Node.js using the grammY framework, it supports bilingual (English/Khmer) product browsing, cart management, checkout, AI customer support via Google Gemini, and real-time staff order notifications.

## Commands

```bash
# Install dependencies
npm install

# Start the bot (main entry point: src/bot.js)
npm start

# Seed MySQL from Google Sheets (products, FAQs, promotions)
npm run seed
```

**External service dependencies required before starting:**
```bash
mysql.server start
mysql -u root -p < src/db/schema.sql   # first-time only
memcached -d
```

No test suite is implemented (`npm test` is a placeholder).

## Architecture

**Data flow:** Google Sheets (source of truth) → CSV export → `sheets.js` (cached in Memcached, 30min TTL) → Gemini context + bot UI rendering → MySQL (order persistence)

**Key layers:**

- `src/bot.js` — Entry point. Registers all middleware, command handlers, callback routers, and regex handlers for staff status commands. The callback query router dispatches on prefixes: `cat_*`, `prod_*`, `add_*`, `remove_*`, `pay_*`, `lang_*`, `age_*`, `faq_*`.

- `src/handlers/` — One file per user flow (start → menu → products → cart → checkout → promotions → faq → freetext). `start.js` also exports the `t(session, key, vars)` i18n helper used across all handlers.

- `src/services/` — Stateless service modules: `db.js` (MySQL pool), `gemini.js` (Gemini AI context + chat), `cache.js` (Memcached wrapper), `sheets.js` (CSV fetcher with caching), `notify.js` (staff + customer order notifications).

- `src/i18n/en.json` + `km.json` — All user-facing strings. Session stores language preference; always use `t(ctx.session, key)` rather than hardcoding strings.

- `src/db/schema.sql` — Two tables: `orders` and `order_items`. Orders have status lifecycle: `pending → confirmed → out_for_delivery → delivered`.

**Session state** (grammY session middleware) tracks: `language`, `ageVerified`, `cart` (array), `checkoutStep`, and transient checkout fields (name, phone, address).

**Age gate middleware** in `bot.js` blocks all interactions except `/start` and age verification buttons until `session.ageVerified` is true.

## Configuration

All config is centralized in `src/config.js` (loads `.env` via dotenv). Copy `.env.example` to `.env` and populate:

- `BOT_TOKEN` — Telegram Bot API token
- `STAFF_GROUP_ID` — Negative group chat ID for order notifications (e.g., `-1001234567890`)
- `GEMINI_API_KEY` — Google Generative AI key
- `MYSQL_HOST/PORT/USER/PASSWORD/DATABASE` — MySQL credentials
- `MEMCACHED_URL` — Default: `localhost:11211`

Business constants (hours, location, min order, payment methods) are hardcoded in `config.js`.

## Google Sheets Integration

Sheet ID: `1PwTDuVsfvSPtp69L0qaPMfz1sLErpunYYmF2Lz6b9b0`

Three tabs exported as CSV (GIDs: products=225666453, FAQ=1245277038, promotions=282532107). The `sheets.js` service uses flexible column name matching (case-insensitive, whitespace-normalized) to handle header variations.

## Staff & Admin Commands (in-bot)

- `/confirm_<id>`, `/delivering_<id>`, `/delivered_<id>` — Update order status (staff group only)
- `/refresh` — Rebuild Gemini context and reload Sheets data
- `/lang` — Switch bot language
