const { t } = require('./start');
const gemini = require('../services/gemini');
const { handleCheckoutText } = require('./checkout');

async function handleFreeText(ctx) {
  // If in checkout flow, route to checkout handler
  if (['checkout_name', 'checkout_phone', 'checkout_address'].includes(ctx.session.step)) {
    return handleCheckoutText(ctx);
  }

  // If in FAQ ask mode
  if (ctx.session.step === 'faq_ask') {
    ctx.session.step = null;
  }

  // Route to Gemini
  const thinkingMsg = await ctx.reply(t(ctx.session, 'thinking'));

  try {
    const response = await gemini.chat(ctx.message.text, ctx.session.lang || 'en');
    await ctx.api.deleteMessage(ctx.chat.id, thinkingMsg.message_id).catch(() => {});
    await ctx.reply(response, { parse_mode: 'Markdown' });
  } catch (err) {
    console.error('Gemini error:', err.message);
    await ctx.api.deleteMessage(ctx.chat.id, thinkingMsg.message_id).catch(() => {});
    await ctx.reply(t(ctx.session, 'error'));
  }
}

module.exports = { handleFreeText };
