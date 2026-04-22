const { InlineKeyboard } = require('grammy');
const { t } = require('./start');
const { cartTotal, formatCartItems } = require('./cart');
const { pool } = require('../services/db');
const notify = require('../services/notify');
const config = require('../config');

async function handleCheckout(ctx) {
  await ctx.answerCallbackQuery();
  const cart = ctx.session.cart || [];

  if (!cart.length) {
    await ctx.reply(t(ctx.session, 'cart_empty'), { parse_mode: 'Markdown' });
    return;
  }

  const total = cartTotal(cart);
  if (total < config.business.minOrder) {
    await ctx.reply(t(ctx.session, 'min_order', { total: total.toFixed(2) }), { parse_mode: 'Markdown' });
    return;
  }

  ctx.session.step = 'checkout_name';
  ctx.session.checkoutData = {};
  await ctx.reply(t(ctx.session, 'checkout_name'), { parse_mode: 'Markdown' });
}

async function handleCheckoutText(ctx) {
  const step = ctx.session.step;
  const text = ctx.message.text.trim();

  if (step === 'checkout_name') {
    ctx.session.checkoutData.name = text;
    ctx.session.step = 'checkout_phone';
    await ctx.reply(t(ctx.session, 'checkout_phone'), { parse_mode: 'Markdown' });

  } else if (step === 'checkout_phone') {
    ctx.session.checkoutData.phone = text;
    ctx.session.step = 'checkout_address';
    await ctx.reply(t(ctx.session, 'checkout_address'), { parse_mode: 'Markdown' });

  } else if (step === 'checkout_address') {
    ctx.session.checkoutData.address = text;
    ctx.session.step = 'checkout_payment';

    const keyboard = new InlineKeyboard()
      .text(t(ctx.session, 'btn_aba'), 'pay_aba').row()
      .text(t(ctx.session, 'btn_cod'), 'pay_cod');

    await ctx.reply(t(ctx.session, 'checkout_payment'), { parse_mode: 'Markdown', reply_markup: keyboard });
  }
}

async function handlePaymentSelect(ctx, method) {
  await ctx.answerCallbackQuery();
  ctx.session.checkoutData.payment = method === 'pay_aba' ? 'ABA Pay' : 'COD';
  ctx.session.step = 'checkout_confirm';

  const cart = ctx.session.cart;
  const total = cartTotal(cart).toFixed(2);
  const items = formatCartItems(cart);
  const { name, phone, address, payment } = ctx.session.checkoutData;

  const keyboard = new InlineKeyboard()
    .text(t(ctx.session, 'btn_confirm_order'), 'confirm_order').row()
    .text(t(ctx.session, 'btn_cancel_order'), 'cancel_order');

  await ctx.reply(
    t(ctx.session, 'checkout_confirm', { name, phone, address, payment, items, total }),
    { parse_mode: 'Markdown', reply_markup: keyboard }
  );
}

async function handleConfirmOrder(ctx) {
  await ctx.answerCallbackQuery();
  const cart = ctx.session.cart || [];
  const total = cartTotal(cart);
  const { name, phone, address, payment } = ctx.session.checkoutData;
  const userId = ctx.from.id;
  const username = ctx.from.username || '';

  const [orderResult] = await pool.execute(
    `INSERT INTO orders (telegram_user_id, telegram_username, customer_name, phone, address, payment_method, currency, total_usd)
     VALUES (?, ?, ?, ?, ?, ?, 'USD', ?)`,
    [userId, username, name, phone, address, payment, total.toFixed(2)]
  );
  const orderId = orderResult.insertId;

  for (const item of cart) {
    await pool.execute(
      'INSERT INTO order_items (order_id, product_name, quantity, unit_price_usd) VALUES (?, ?, ?, ?)',
      [orderId, item.name, item.qty, item.price_usd]
    );
  }

  await notify.sendOrderToStaff(ctx, orderId, { name, phone, address, payment }, cart, total);

  ctx.session.cart = [];
  ctx.session.step = null;
  ctx.session.checkoutData = {};

  await ctx.reply(t(ctx.session, 'order_placed', { order_id: orderId }), { parse_mode: 'Markdown' });
  const { showMainMenu } = require('./menu');
  await showMainMenu(ctx);
}

async function handleCancelOrder(ctx) {
  await ctx.answerCallbackQuery();
  ctx.session.cart = [];
  ctx.session.step = null;
  ctx.session.checkoutData = {};
  await ctx.reply(t(ctx.session, 'order_cancelled'), { parse_mode: 'Markdown' });
  const { showMainMenu } = require('./menu');
  await showMainMenu(ctx);
}

module.exports = { handleCheckout, handleCheckoutText, handlePaymentSelect, handleConfirmOrder, handleCancelOrder };
