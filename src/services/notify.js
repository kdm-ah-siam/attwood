const config = require('../config');

async function sendOrderToStaff(ctx, orderId, details, cart, total) {
  const { name, phone, address, payment } = details;

  const items = cart.map(item =>
    `• ${item.name_en} × ${item.qty}   $${(item.price_usd * item.qty).toFixed(2)}`
  ).join('\n');

  const now = new Date().toLocaleString('en-US', {
    timeZone: 'Asia/Phnom_Penh',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  });

  const telegramUser = ctx.from.username ? `@${ctx.from.username}` : `ID: ${ctx.from.id}`;

  const message =
    `🛒 *NEW ORDER #${orderId}*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `👤 ${name}   |   📞 ${phone}\n` +
    `📍 ${address}\n` +
    `💳 ${payment}\n` +
    `👾 Telegram: ${telegramUser}\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `*ITEMS:*\n${items}\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `💰 *TOTAL: $${total.toFixed(2)} USD*\n` +
    `⏰ ${now}\n\n` +
    `_Reply with /confirm_${orderId}, /delivering_${orderId}, or /delivered_${orderId}_`;

  await ctx.api.sendMessage(config.bot.staffGroupId, message, { parse_mode: 'Markdown' });
}

async function sendStatusUpdate(bot, telegramUserId, orderId, status) {
  const messages = {
    confirmed: `✅ Your order *#${orderId}* has been confirmed! We're preparing your items.`,
    out_for_delivery: `🚚 Your order *#${orderId}* is on the way! Our delivery team is heading to you.`,
    delivered: `🎉 Your order *#${orderId}* has been delivered! Thank you for shopping with Attwood. 🙏`,
    cancelled: `❌ Your order *#${orderId}* has been cancelled. Please contact us if you have questions.`,
  };

  const msg = messages[status];
  if (msg) {
    await bot.api.sendMessage(telegramUserId, msg, { parse_mode: 'Markdown' });
  }
}

module.exports = { sendOrderToStaff, sendStatusUpdate };
