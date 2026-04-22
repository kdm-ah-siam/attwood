const { InlineKeyboard } = require('grammy');
const en = require('../i18n/en.json');
const km = require('../i18n/km.json');

function t(session, key, vars = {}) {
  const strings = session.lang === 'km' ? km : en;
  let str = strings[key] || en[key] || key;
  for (const [k, v] of Object.entries(vars)) {
    str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), v);
  }
  return str;
}

async function handleStart(ctx) {
  // Reset session for fresh start
  ctx.session.ageVerified = false;
  ctx.session.lang = null;
  ctx.session.cart = [];
  ctx.session.step = null;
  ctx.session.checkoutData = {};

  const keyboard = new InlineKeyboard()
    .text(en.age_confirm, 'age_confirm')
    .row()
    .text(en.age_decline, 'age_decline');

  await ctx.reply(en.welcome, { parse_mode: 'Markdown' });
  await ctx.reply(en.age_gate, {
    parse_mode: 'Markdown',
    reply_markup: keyboard,
  });
}

async function handleAgeConfirm(ctx) {
  ctx.session.ageVerified = true;
  await ctx.answerCallbackQuery();
  await ctx.editMessageReplyMarkup({ reply_markup: new InlineKeyboard() });

  const keyboard = new InlineKeyboard()
    .text(en.lang_en, 'lang_en')
    .text(en.lang_km, 'lang_km');

  await ctx.reply(en.select_language, { reply_markup: keyboard });
}

async function handleAgeDecline(ctx) {
  await ctx.answerCallbackQuery();
  await ctx.editMessageReplyMarkup({ reply_markup: new InlineKeyboard() });
  await ctx.reply(en.age_declined);
}

async function handleLangSelect(ctx, lang) {
  ctx.session.lang = lang;
  await ctx.answerCallbackQuery();
  await ctx.editMessageReplyMarkup({ reply_markup: new InlineKeyboard() });

  // Show main menu
  const { showMainMenu } = require('./menu');
  await showMainMenu(ctx);
}

module.exports = { handleStart, handleAgeConfirm, handleAgeDecline, handleLangSelect, t };
