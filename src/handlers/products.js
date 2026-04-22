const { InlineKeyboard } = require('grammy');
const sheets = require('../services/sheets');
const { t } = require('./start');

async function handleBrowse(ctx) {
  await ctx.answerCallbackQuery();
  const { categories } = await sheets.getProducts();

  const keyboard = new InlineKeyboard();
  for (const cat of categories) {
    keyboard.text(cat.name, `cat_${cat.id}`).row();
  }
  keyboard.text(t(ctx.session, 'btn_main_menu'), 'main_menu');

  await ctx.reply(t(ctx.session, 'categories_title'), {
    parse_mode: 'Markdown',
    reply_markup: keyboard,
  });
}

async function handleCategory(ctx, categoryId) {
  await ctx.answerCallbackQuery();
  const { products, categories } = await sheets.getProducts();
  const catId = parseInt(categoryId);
  const cat = categories.find(c => c.id === catId);
  const catProducts = products.filter(p => p.category_id === catId && p.in_stock);

  if (!catProducts.length) {
    await ctx.reply('No products available in this category.');
    return;
  }

  const keyboard = new InlineKeyboard();
  for (const p of catProducts) {
    keyboard.text(`${p.name} — $${p.price_usd}`, `prod_${p.id}`).row();
  }
  keyboard.text(t(ctx.session, 'btn_back'), 'browse').row();
  keyboard.text(t(ctx.session, 'btn_main_menu'), 'main_menu');

  await ctx.reply(t(ctx.session, 'products_title', { category: cat ? cat.name : '' }), {
    parse_mode: 'Markdown',
    reply_markup: keyboard,
  });
}

async function handleProduct(ctx, productId) {
  await ctx.answerCallbackQuery();
  const { products } = await sheets.getProducts();
  const product = products.find(p => p.id === parseInt(productId));

  if (!product) {
    await ctx.reply(t(ctx.session, 'error'));
    return;
  }

  const text = t(ctx.session, 'product_detail', {
    name: product.name,
    price_usd: product.price_usd,
    description: product.description || '',
  });

  const keyboard = new InlineKeyboard()
    .text(t(ctx.session, 'btn_add_to_cart'), `add_${product.id}`)
    .row()
    .text(t(ctx.session, 'btn_back'), `cat_${product.category_id}`)
    .text(t(ctx.session, 'btn_main_menu'), 'main_menu');

  await ctx.reply(text, { parse_mode: 'Markdown', reply_markup: keyboard });
}

async function handleAddToCart(ctx, productId) {
  await ctx.answerCallbackQuery();
  const { products } = await sheets.getProducts();
  const product = products.find(p => p.id === parseInt(productId));
  if (!product) return;

  if (!ctx.session.cart) ctx.session.cart = [];

  const existing = ctx.session.cart.find(i => i.id === product.id);
  if (existing) {
    existing.qty += 1;
  } else {
    ctx.session.cart.push({
      id: product.id,
      name: product.name,
      price_usd: parseFloat(product.price_usd),
      qty: 1,
    });
  }

  await ctx.reply(t(ctx.session, 'added_to_cart', { name: product.name }), { parse_mode: 'Markdown' });
}

module.exports = { handleBrowse, handleCategory, handleProduct, handleAddToCart };
