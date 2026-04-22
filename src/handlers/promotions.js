const { InlineKeyboard } = require('grammy');
const sheets = require('../services/sheets');
const { t } = require('./start');

async function handlePromotions(ctx) {
  await ctx.answerCallbackQuery();
  const promotions = await sheets.getPromotions();

  if (!promotions.length) {
    const keyboard = new InlineKeyboard().text(t(ctx.session, 'btn_main_menu'), 'main_menu');
    await ctx.reply(t(ctx.session, 'no_promotions'), { parse_mode: 'Markdown', reply_markup: keyboard });
    return;
  }

  const keyboard = new InlineKeyboard();
  for (const promo of promotions) {
    const title = ctx.session.lang === 'km' ? (promo.title_km || promo.title_en) : promo.title_en;
    keyboard.text(title, `promo_${promo.id}`).row();
  }
  keyboard.text(t(ctx.session, 'btn_main_menu'), 'main_menu');

  await ctx.reply(t(ctx.session, 'promotions_title'), {
    parse_mode: 'Markdown',
    reply_markup: keyboard,
  });
}

async function handlePromoDetail(ctx, promoId) {
  await ctx.answerCallbackQuery();
  const promotions = await sheets.getPromotions();
  const promo = promotions.find(p => p.id === parseInt(promoId));

  if (!promo) {
    await ctx.reply(t(ctx.session, 'error'));
    return;
  }

  const title = ctx.session.lang === 'km' ? (promo.title_km || promo.title_en) : promo.title_en;
  const desc = ctx.session.lang === 'km' ? (promo.description_km || promo.description_en) : promo.description_en;
  const terms = promo.terms ? `\n\n📌 _${promo.terms}_` : '';

  const keyboard = new InlineKeyboard()
    .text(t(ctx.session, 'btn_back'), 'promotions')
    .text(t(ctx.session, 'btn_main_menu'), 'main_menu');

  await ctx.reply(`🎁 *${title}*\n\n${desc}${terms}`, {
    parse_mode: 'Markdown',
    reply_markup: keyboard,
  });
}

module.exports = { handlePromotions, handlePromoDetail };
