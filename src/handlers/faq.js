const { InlineKeyboard } = require('grammy');
const sheets = require('../services/sheets');
const { t } = require('./start');

async function handleFAQ(ctx) {
  await ctx.answerCallbackQuery();

  const keyboard = new InlineKeyboard()
    .text(t(ctx.session, 'btn_faq_hours'), 'faq_hours').row()
    .text(t(ctx.session, 'btn_faq_delivery'), 'faq_delivery').row()
    .text(t(ctx.session, 'btn_faq_payment'), 'faq_payment').row()
    .text(t(ctx.session, 'btn_faq_returns'), 'faq_returns').row()
    .text(t(ctx.session, 'btn_faq_location'), 'faq_location').row()
    .text(t(ctx.session, 'btn_faq_ask'), 'faq_ask').row()
    .text(t(ctx.session, 'btn_main_menu'), 'main_menu');

  await ctx.reply(t(ctx.session, 'faq_title'), {
    parse_mode: 'Markdown',
    reply_markup: keyboard,
  });
}

async function handleFAQItem(ctx, key) {
  await ctx.answerCallbackQuery();
  const faqs = await sheets.getFAQ();

  const keywordMap = {
    faq_hours: ['hours', 'open', 'schedule', 'time'],
    faq_delivery: ['delivery', 'deliver', 'shipping', 'ship'],
    faq_payment: ['payment', 'pay', 'aba', 'cod', 'cash'],
    faq_returns: ['return', 'refund', 'damaged', 'wrong'],
    faq_location: ['location', 'where', 'address', 'showroom'],
  };

  const keywords = keywordMap[key] || [];
  const matched = faqs.filter(f =>
    keywords.some(kw =>
      (f.keywords || '').toLowerCase().includes(kw) ||
      f.question_en.toLowerCase().includes(kw)
    )
  );

  const keyboard = new InlineKeyboard()
    .text(t(ctx.session, 'btn_back'), 'faq')
    .text(t(ctx.session, 'btn_main_menu'), 'main_menu');

  if (!matched.length) {
    await ctx.reply(t(ctx.session, 'error'), { reply_markup: keyboard });
    return;
  }

  for (const row of matched) {
    const question = ctx.session.lang === 'km' ? (row.question_km || row.question_en) : row.question_en;
    const answer = ctx.session.lang === 'km' ? (row.answer_km || row.answer_en) : row.answer_en;
    await ctx.reply(`❓ *${question}*\n\n${answer}`, {
      parse_mode: 'Markdown',
      reply_markup: keyboard,
    });
  }
}

async function handleFAQAsk(ctx) {
  await ctx.answerCallbackQuery();
  ctx.session.step = 'faq_ask';
  await ctx.reply(t(ctx.session, 'faq_ask_prompt'), { parse_mode: 'Markdown' });
}

async function handleContact(ctx) {
  await ctx.answerCallbackQuery();
  const keyboard = new InlineKeyboard().text(t(ctx.session, 'btn_main_menu'), 'main_menu');
  await ctx.reply(t(ctx.session, 'contact_info'), {
    parse_mode: 'Markdown',
    reply_markup: keyboard,
  });
}

module.exports = { handleFAQ, handleFAQItem, handleFAQAsk, handleContact };
