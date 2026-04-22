# AttwoodCambodia_Bot

Telegram bot for Attwood Cambodia premium spirits retailer.
Built with Node.js, grammY, Gemini AI, MySQL, and Memcached.

## Prerequisites

- Node.js 18+
- MySQL 8+
- Memcached
- Telegram Bot Token (from @BotFather)
- Gemini API Key (from Google AI Studio)

## Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
Copy `.env.example` to `.env` and fill in your values:
```bash
cp .env.example .env
```

Required values:
- `BOT_TOKEN` — from @BotFather on Telegram
- `GEMINI_API_KEY` — from https://aistudio.google.com/app/apikey
- `STAFF_GROUP_ID` — Telegram group ID where orders will be sent (negative number, e.g. `-1001234567890`)
- `MYSQL_USER`, `MYSQL_PASS`, `MYSQL_DB` — your MySQL credentials

### 3. Set up MySQL
```bash
# Start MySQL
mysql.server start

# Create database and tables
mysql -u root -p < src/db/schema.sql
```

### 4. Install and start Memcached
```bash
brew install memcached
memcached -d
```

### 5. Seed the database
```bash
npm run seed
```
This imports products, FAQ, and promotions from the Google Sheet.

### 6. Start the bot
```bash
npm start
```

## Usage

### Customer flow
1. `/start` — age verification → language selection → main menu
2. Browse products by category
3. Add items to cart
4. Checkout: name → phone → address → payment → confirm
5. Staff group receives order notification

### Staff commands (in staff group)
```
/confirm_<order_id>    — Mark order as confirmed
/delivering_<order_id> — Mark order as out for delivery
/delivered_<order_id>  — Mark order as delivered
```

### Admin commands
```
/refresh  — Rebuild Gemini AI context from latest DB data
/lang     — Change bot language
```

## Getting the Staff Group ID

1. Add your bot to the staff Telegram group
2. Send any message in the group
3. Visit: `https://api.telegram.org/bot<BOT_TOKEN>/getUpdates`
4. Find the `chat.id` value (will be a negative number like `-1001234567890`)
5. Set that as `STAFF_GROUP_ID` in `.env`

## Project Structure

```
src/
├── bot.js              # Main entry point
├── config.js           # Environment config
├── handlers/           # Telegram update handlers
│   ├── start.js        # /start, age gate, language
│   ├── menu.js         # Main menu
│   ├── products.js     # Product browsing
│   ├── cart.js         # Cart management
│   ├── checkout.js     # Order flow
│   ├── promotions.js   # Promotions display
│   ├── faq.js          # FAQ & help
│   └── freetext.js     # Gemini AI router
├── services/
│   ├── db.js           # MySQL connection pool
│   ├── cache.js        # Memcached client
│   ├── gemini.js       # Gemini AI service
│   └── notify.js       # Staff notifications
├── db/
│   ├── schema.sql      # Database schema
│   └── seed.js         # Data seeder
└── i18n/
    ├── en.json         # English strings
    └── km.json         # Khmer strings
```
