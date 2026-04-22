const { InlineKeyboard } = require('grammy');
const { t } = require('./start');
const config = require('../config');

async function showMainMenu(ctx) {
  const keyboard = new InlineKeyboard()
    .text(t(ctx.session, 'btn_browse'), 'browse')
    .row()
    .text(t(ctx.session, 'btn_promotions'), 'promotions')
    .row()
    .text(t(ctx.session, 'btn_cart'), 'cart')
    .row()
    .text(t(ctx.session, 'btn_faq'), 'faq')
    .row()
    .text(t(ctx.session, 'btn_contact'), 'contact');

  if (config.miniAppUrl) {
    keyboard.row().webApp(t(ctx.session, 'btn_open_shop'), config.miniAppUrl);
  }

  await ctx.reply(t(ctx.session, 'main_menu'), {
    parse_mode: 'Markdown',
    reply_markup: keyboard,
  });
}

async function handleMainMenu(ctx) {
  await ctx.answerCallbackQuery();
  await showMainMenu(ctx);
}

module.exports = { showMainMenu, handleMainMenu };
