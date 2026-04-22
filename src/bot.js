require('dotenv').config();
const { Bot, session } = require('grammy');
const config = require('./config');
const { testConnection, query, pool } = require('./services/db');
const { buildContext, refreshContext } = require('./services/gemini');
const sheets = require('./services/sheets');
const { sendOrderToStaff, sendStatusUpdate } = require('./services/notify');

const { handleStart, handleAgeConfirm, handleAgeDecline, handleLangSelect } = require('./handlers/start');
const { handleMainMenu } = require('./handlers/menu');
const { handleBrowse, handleCategory, handleProduct, handleAddToCart } = require('./handlers/products');
const { handleCart, handleRemoveItem, handleClearCart } = require('./handlers/cart');
const { handleCheckout, handlePaymentSelect, handleConfirmOrder, handleCancelOrder } = require('./handlers/checkout');
const { handlePromotions, handlePromoDetail } = require('./handlers/promotions');
const { handleFAQ, handleFAQItem, handleFAQAsk, handleContact } = require('./handlers/faq');
const { handleFreeText } = require('./handlers/freetext');

const bot = new Bot(config.bot.token);

// Session middleware
bot.use(session({
  initial: () => ({
    lang: null,
    ageVerified: false,
    cart: [],
    step: null,
    checkoutData: {},
  }),
}));

// Age gate middleware — block unverified users from all actions except start & age buttons
bot.use(async (ctx, next) => {
  const callbackData = ctx.callbackQuery?.data;
  const isAgeAction = callbackData === 'age_confirm' || callbackData === 'age_decline';
  const isStartCommand = ctx.message?.text === '/start';
  const isLangSelect = callbackData === 'lang_en' || callbackData === 'lang_km';

  if (!ctx.session.ageVerified && !isAgeAction && !isStartCommand) {
    if (ctx.callbackQuery) await ctx.answerCallbackQuery('Please complete age verification first.');
    return;
  }
  await next();
});

// Commands
bot.command('start', handleStart);

bot.command('refresh', async (ctx) => {
  const isStaff = String(ctx.chat.id) === String(config.bot.staffGroupId) ||
                  ctx.chat.type === 'private';
  if (!isStaff) return;
  await ctx.reply('🔄 Refreshing data from Google Sheets...');
  await sheets.refreshAll();
  await refreshContext();
  await ctx.reply('✅ Data refreshed from Google Sheets and Gemini context updated.');
});

bot.command('lang', async (ctx) => {
  const { InlineKeyboard } = require('grammy');
  const en = require('./i18n/en.json');
  const keyboard = new InlineKeyboard()
    .text(en.lang_en, 'lang_en')
    .text(en.lang_km, 'lang_km');
  await ctx.reply(en.select_language, { reply_markup: keyboard });
});

// Staff order status commands (used in staff group)
async function handleStatusCommand(ctx, status) {
  const text = ctx.message.text;
  const match = text.match(/_(\d+)$/);
  if (!match) {
    await ctx.reply('Usage: /confirm_<order_id>, /delivering_<order_id>, /delivered_<order_id>');
    return;
  }
  const orderId = parseInt(match[1]);
  const rows = await query('SELECT * FROM orders WHERE id = ?', [orderId]);
  if (!rows.length) {
    await ctx.reply(`Order #${orderId} not found.`);
    return;
  }
  const order = rows[0];
  const dbStatus = status === 'confirm' ? 'confirmed' : status === 'delivering' ? 'out_for_delivery' : 'delivered';
  await pool.execute('UPDATE orders SET status = ? WHERE id = ?', [dbStatus, orderId]);
  await sendStatusUpdate(bot, order.telegram_user_id, orderId, dbStatus);
  await ctx.reply(`✅ Order #${orderId} marked as ${dbStatus}. Customer notified.`);
}

bot.hears(/^\/confirm_\d+/, (ctx) => handleStatusCommand(ctx, 'confirm'));
bot.hears(/^\/delivering_\d+/, (ctx) => handleStatusCommand(ctx, 'delivering'));
bot.hears(/^\/delivered_\d+/, (ctx) => handleStatusCommand(ctx, 'delivered'));

// Callback query router
bot.on('callback_query:data', async (ctx) => {
  const data = ctx.callbackQuery.data;

  if (data === 'age_confirm') return handleAgeConfirm(ctx);
  if (data === 'age_decline') return handleAgeDecline(ctx);
  if (data === 'lang_en') return handleLangSelect(ctx, 'en');
  if (data === 'lang_km') return handleLangSelect(ctx, 'km');
  if (data === 'main_menu') return handleMainMenu(ctx);
  if (data === 'browse') return handleBrowse(ctx);
  if (data === 'promotions') return handlePromotions(ctx);
  if (data === 'cart') return handleCart(ctx);
  if (data === 'faq') return handleFAQ(ctx);
  if (data === 'contact') return handleContact(ctx);
  if (data === 'checkout') return handleCheckout(ctx);
  if (data === 'clear_cart') return handleClearCart(ctx);
  if (data === 'confirm_order') return handleConfirmOrder(ctx);
  if (data === 'cancel_order') return handleCancelOrder(ctx);
  if (data === 'faq_ask') return handleFAQAsk(ctx);
  if (['faq_hours', 'faq_delivery', 'faq_payment', 'faq_returns', 'faq_location'].includes(data))
    return handleFAQItem(ctx, data);
  if (data.startsWith('cat_')) return handleCategory(ctx, data.replace('cat_', ''));
  if (data.startsWith('prod_')) return handleProduct(ctx, data.replace('prod_', ''));
  if (data.startsWith('add_')) return handleAddToCart(ctx, data.replace('add_', ''));
  if (data.startsWith('remove_')) return handleRemoveItem(ctx, data.replace('remove_', ''));
  if (data.startsWith('promo_')) return handlePromoDetail(ctx, data.replace('promo_', ''));
  if (data.startsWith('pay_')) return handlePaymentSelect(ctx, data);

  await ctx.answerCallbackQuery();
});

// Free text handler
bot.on('message:text', handleFreeText);

// Mini app order handler
bot.on('message:web_app_data', async (ctx) => {
  let order;
  try {
    order = JSON.parse(ctx.message.web_app_data.data);
  } catch (e) {
    await ctx.reply('Failed to process your order. Please try again.');
    return;
  }

  const { items, customer, total_usd } = order;
  const { name, phone, address, payment } = customer;
  const userId = ctx.from.id;
  const username = ctx.from.username || '';

  try {
    const [orderResult] = await pool.execute(
      `INSERT INTO orders (telegram_user_id, telegram_username, customer_name, phone, address, payment_method, currency, total_usd)
       VALUES (?, ?, ?, ?, ?, ?, 'USD', ?)`,
      [userId, username, name, phone, address, payment, parseFloat(total_usd).toFixed(2)]
    );
    const orderId = orderResult.insertId;

    for (const item of items) {
      await pool.execute(
        'INSERT INTO order_items (order_id, product_name, quantity, unit_price_usd) VALUES (?, ?, ?, ?)',
        [orderId, item.name, item.qty, item.price_usd]
      );
    }

    const cartForNotify = items.map(i => ({ name_en: i.name, qty: i.qty, price_usd: i.price_usd }));
    await sendOrderToStaff(ctx, orderId, { name, phone, address, payment }, cartForNotify, parseFloat(total_usd));

    await ctx.reply(
      `🎉 *Order Confirmed!*\n\nYour order *#${orderId}* has been placed.\n\nOur team will contact you shortly.\n\n📞 Free same-day delivery in Phnom Penh\n⏰ 8AM – 5PM\n\nThank you for choosing Attwood! 🙏`,
      { parse_mode: 'Markdown' }
    );
  } catch (err) {
    console.error('web_app_data order error:', err.message);
    await ctx.reply('Failed to save your order. Please contact us directly.');
  }
});

// Error handler
bot.catch((err) => {
  console.error('Bot error:', err.message);
});

// Start bot
async function start() {
  try {
    await testConnection();
    await buildContext();
    console.log('Starting @AttwoodCambodia_Bot...');
    bot.start();
    console.log('Bot is running!');
  } catch (err) {
    console.error('Failed to start:', err.message);
    process.exit(1);
  }
}

start();
