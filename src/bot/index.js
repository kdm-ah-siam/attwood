const TelegramBot = require('node-telegram-bot-api');
const { CUSTOMER_BOT_TOKEN, ADMIN_CHAT_ID } = require('../config');
const { handleCommands, handleStart, handleMessage, handleRatings } = require('../customer-bot/handlers');
const registerAdminHandlers = require('./admin-handlers');
const { scheduleDailyReport } = require('./admin-handlers');
const { getVersionedMiniAppUrl } = require('../miniapp-url');

if (!CUSTOMER_BOT_TOKEN) {
  console.error('CUSTOMER_BOT_TOKEN is not set in .env');
  process.exit(1);
}

const bot = new TelegramBot(CUSTOMER_BOT_TOKEN, {
  polling: {
    params: {
      allowed_updates: ['message', 'callback_query', 'edited_message'],
    },
  },
});

// Load additional admins from DB
registerAdminHandlers.loadAdmins().catch(console.error);

// Admins in customer preview mode
const previewAdmins = new Set();

function isRealAdmin(msg) {
  const id = String(msg.from?.id);
  return id === String(ADMIN_CHAT_ID) || registerAdminHandlers.adminIds.has(id);
}

function isAdmin(msg) {
  const id = String(msg.from?.id);
  if (previewAdmins.has(id)) return false;
  return isRealAdmin(msg);
}

// /preview — toggle customer experience for admins
bot.onText(/\/preview/, (msg) => {
  if (!isRealAdmin(msg)) return;
  const id = String(msg.from?.id);
  if (previewAdmins.has(id)) {
    previewAdmins.delete(id);
    bot.sendMessage(msg.chat.id, '🔧 *Admin mode restored.*', { parse_mode: 'Markdown' });
  } else {
    previewAdmins.add(id);
    bot.sendMessage(msg.chat.id, '👤 *Customer preview mode ON.* Send /start to experience it.', { parse_mode: 'Markdown' });
  }
});

// Block customer handlers when admin is mid-flow
const isAdminBusy = (msg) => isAdmin(msg) && registerAdminHandlers.adminState.has(msg.from?.id);

// Admin handlers first
registerAdminHandlers(bot, isAdmin);

// Customer handlers
handleCommands(bot, isAdmin);
handleStart(bot, isAdmin);
handleMessage(bot, isAdminBusy);
handleRatings(bot);

// /shop — open Mini App
bot.onText(/\/shop/, (msg) => {
  if (isAdmin(msg)) return;
  const url = getVersionedMiniAppUrl();
  if (!url) return bot.sendMessage(msg.chat.id, '🛒 Shop is temporarily unavailable. Please try again later.');
  bot.sendMessage(msg.chat.id, '🥃 *Attwood Cambodia Shop*\n\nBrowse and order premium spirits:', {
    parse_mode: 'Markdown',
    reply_markup: { inline_keyboard: [[{ text: '🛒 Open Shop', web_app: { url } }]] },
  });
});

// Customer commands list
bot.setMyCommands([
  { command: 'start', description: '👋 Welcome' },
  { command: 'shop', description: '🛒 Open the shop' },
  { command: 'menu', description: '🥃 Browse products' },
  { command: 'contact', description: '📞 Contact us' },
  { command: 'language', description: '🌐 Change language' },
  { command: 'myorders', description: '📦 My orders' },
  { command: 'status', description: '🔄 Track active order' },
]).catch((err) => console.error('setMyCommands error:', err.message));

bot.on('polling_error', (err) => console.error('[polling error]', err.message));

// Start daily report at 9 PM
scheduleDailyReport(bot);

console.log('Bot is running...');

module.exports = bot;
