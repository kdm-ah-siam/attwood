const { t } = require('./start');
const gemini = require('../services/gemini');
const { handleCheckoutText } = require('./checkout');
const { pool } = require('../services/db');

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
    const userId = ctx.from.id;
    const userText = ctx.message.text;
    const response = await gemini.chatWithHistory(userText, userId, ctx.session.lang || 'en');

    await ctx.api.deleteMessage(ctx.chat.id, thinkingMsg.message_id).catch(() => {});
    await ctx.reply(response, { parse_mode: 'Markdown' });

    // Persist both turns to chat_history
    await pool.execute(
      'INSERT INTO chat_history (telegram_user_id, role, content) VALUES (?, ?, ?)',
      [userId, 'user', userText]
    );
    await pool.execute(
      'INSERT INTO chat_history (telegram_user_id, role, content) VALUES (?, ?, ?)',
      [userId, 'model', response]
    );
  } catch (err) {
    console.error('Gemini error:', err.message);
    await ctx.api.deleteMessage(ctx.chat.id, thinkingMsg.message_id).catch(() => {});
    await ctx.reply(t(ctx.session, 'error'));
  }
}

module.exports = { handleFreeText };
