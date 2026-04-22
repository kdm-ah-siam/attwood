const { InlineKeyboard } = require('grammy');
const { t } = require('./start');
const config = require('../config');

function cartTotal(cart) {
  return cart.reduce((sum, item) => sum + item.price_usd * item.qty, 0);
}

function formatCartItems(cart) {
  return cart.map(item => {
    const price = (item.price_usd * item.qty).toFixed(2);
    return `• ${item.name} × ${item.qty}   $${price}`;
  }).join('\n');
}

async function handleCart(ctx) {
  await ctx.answerCallbackQuery();
  const cart = ctx.session.cart || [];

  if (!cart.length) {
    const keyboard = new InlineKeyboard()
      .text(t(ctx.session, 'btn_browse'), 'browse').row()
      .text(t(ctx.session, 'btn_main_menu'), 'main_menu');
    await ctx.reply(t(ctx.session, 'cart_empty'), { parse_mode: 'Markdown', reply_markup: keyboard });
    return;
  }

  const total = cartTotal(cart).toFixed(2);
  const items = formatCartItems(cart);

  const keyboard = new InlineKeyboard();
  for (const item of cart) {
    keyboard.text(`➖ ${item.name}`, `remove_${item.id}`).row();
  }
  keyboard
    .text(t(ctx.session, 'btn_checkout'), 'checkout').row()
    .text(t(ctx.session, 'btn_clear_cart'), 'clear_cart').row()
    .text(t(ctx.session, 'btn_main_menu'), 'main_menu');

  await ctx.reply(t(ctx.session, 'cart_title', { items, total }), {
    parse_mode: 'Markdown',
    reply_markup: keyboard,
  });
}

async function handleRemoveItem(ctx, productId) {
  await ctx.answerCallbackQuery();
  ctx.session.cart = (ctx.session.cart || []).filter(i => i.id !== parseInt(productId));
  await handleCart(ctx);
}

async function handleClearCart(ctx) {
  await ctx.answerCallbackQuery();
  ctx.session.cart = [];
  await ctx.reply(t(ctx.session, 'cart_cleared'), { parse_mode: 'Markdown' });
  const { showMainMenu } = require('./menu');
  await showMainMenu(ctx);
}

module.exports = { handleCart, handleRemoveItem, handleClearCart, cartTotal, formatCartItems };
