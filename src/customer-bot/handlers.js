const { distance } = require('fastest-levenshtein');
const pool = require('../db/index');
const { getProducts, getPromotions } = require('../sheets/index');
const {
  askGemini, transcribeVoice, analyzeImageForMenuItem,
  getPersonalizedRecommendation, getCrossSellSuggestion, clearGeminiSession,
} = require('../gemini');
const { notifyAdmin } = require('../notify');
const { t } = require('../translations');
const { detectIntent } = require('../intent');
const { CUSTOMER_BOT_TOKEN, ADMIN_CHAT_ID } = require('../config');
const https = require('https');

// ── Per-user state machine ────────────────────────────────────────────────────
// Each entry: { step, lang, cart, checkoutData, pendingItem }
const userState = new Map();

const MIN_ORDER_USD = 30;

function getState(telegramId) {
  if (!userState.has(telegramId)) {
    userState.set(telegramId, { step: null, lang: 'en', cart: [], checkoutData: {} });
  }
  return userState.get(telegramId);
}

function resetCart(telegramId) {
  const s = getState(telegramId);
  s.step = null;
  s.cart = [];
  s.checkoutData = {};
  s.pendingItem = null;
  clearGeminiSession(telegramId);
}

// ── Helpers ───────────────────────────────────────────────────────────────────
const QTY_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  មួយ: 1, ពីរ: 2, បី: 3, បួន: 4, ប្រាំ: 5,
};

function normalizeQty(text) {
  const lower = text.toLowerCase().trim();
  for (const [word, num] of Object.entries(QTY_WORDS)) {
    if (lower.includes(word)) return num;
  }
  const n = parseInt(lower.replace(/[^\d]/g, ''), 10);
  return isNaN(n) ? null : n;
}

function cartTotal(cart) {
  return cart.reduce((s, i) => s + i.price_usd * i.qty, 0);
}

function formatCart(cart) {
  return cart.map(i => `• ${i.qty}x ${i.name} — $${(i.price_usd * i.qty).toFixed(2)}`).join('\n');
}

function findProduct(query, products) {
  const q = query.toLowerCase().trim();
  // Exact match
  let found = products.find(p => p.name.toLowerCase() === q);
  if (found) return found;
  // Contains
  found = products.find(p => p.name.toLowerCase().includes(q) || q.includes(p.name.toLowerCase()));
  if (found) return found;
  // Fuzzy
  let best = null, bestD = Infinity;
  for (const p of products) {
    const d = distance(q, p.name.toLowerCase());
    const maxAllowed = p.name.length <= 10 ? 2 : p.name.length <= 20 ? 3 : 4;
    if (d <= maxAllowed && d < bestD) { bestD = d; best = p; }
  }
  return best;
}

// Parse "2 Glenfiddich 12" or "Glenfiddich 12 x2" → { qty, productQuery }
function parseOrderText(text) {
  const lower = text.trim();
  // Leading qty
  const leadMatch = lower.match(/^(\d+)\s+(.+)/);
  if (leadMatch) return { qty: parseInt(leadMatch[1]), productQuery: leadMatch[2].trim() };
  // Trailing qty
  const trailMatch = lower.match(/^(.+?)\s+x?\s*(\d+)$/);
  if (trailMatch && !/^\d+$/.test(trailMatch[1].trim())) {
    return { qty: parseInt(trailMatch[2]), productQuery: trailMatch[1].trim() };
  }
  // Word qty
  for (const [word, num] of Object.entries(QTY_WORDS)) {
    const re = new RegExp(`\\b${word}\\b`, 'i');
    if (re.test(lower)) {
      return { qty: num, productQuery: lower.replace(re, '').trim() };
    }
  }
  return { qty: 1, productQuery: lower };
}

// Download Telegram file as base64
function downloadFileAsBase64(fileId) {
  return new Promise((resolve, reject) => {
    https.get(`https://api.telegram.org/bot${CUSTOMER_BOT_TOKEN}/getFile?file_id=${fileId}`, (res) => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (!json.ok) return reject(new Error('getFile failed'));
          const filePath = json.result.file_path;
          https.get(`https://api.telegram.org/file/bot${CUSTOMER_BOT_TOKEN}/${filePath}`, (fileRes) => {
            const chunks = [];
            fileRes.on('data', c => chunks.push(c));
            fileRes.on('end', () => resolve(Buffer.concat(chunks).toString('base64')));
            fileRes.on('error', reject);
          }).on('error', reject);
        } catch (e) { reject(e); }
      });
      res.on('error', reject);
    }).on('error', reject);
  });
}

// ── DB helpers ────────────────────────────────────────────────────────────────
async function getOrCreateUser(telegramId, username) {
  const res = await pool.query(`SELECT * FROM users WHERE telegram_id = ?`, [telegramId]);
  if (res.rows.length) return res.rows[0];
  await pool.query(
    `INSERT IGNORE INTO users (telegram_id, username) VALUES (?, ?)`,
    [telegramId, username || '']
  );
  const res2 = await pool.query(`SELECT * FROM users WHERE telegram_id = ?`, [telegramId]);
  return res2.rows[0];
}

async function getOrderHistory(telegramId) {
  const res = await pool.query(
    `SELECT items, total_price FROM orders WHERE telegram_id = ? ORDER BY created_at DESC LIMIT 5`,
    [telegramId]
  );
  return res.rows;
}

// ── Place order ───────────────────────────────────────────────────────────────
async function placeOrder(bot, chatId, telegramId, username, lang, state) {
  const { cart, checkoutData } = state;
  const total = cartTotal(cart);
  const items = cart.map(i => `${i.qty}x ${i.name}`).join(', ');

  // Use raw mysql2 pool.execute to get insertId
  const mysql = require('mysql2/promise');
  const rawPool = mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '8889'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'root',
    database: process.env.DB_NAME || 'attwood_bot',
  });

  const [[insertResult]] = await rawPool.execute(
    `INSERT INTO orders (telegram_id, username, items, total_price, original_price, delivery_address, payment_method)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [telegramId, username || '', items, total.toFixed(2), total.toFixed(2),
     checkoutData.address || '', checkoutData.payment || 'COD']
  );
  await rawPool.end();

  const orderId = insertResult?.insertId || Date.now();

  await notifyAdmin({
    id: orderId,
    telegram_id: telegramId,
    username,
    items,
    total_price: total,
    original_price: total,
    delivery_address: checkoutData.address,
    payment_method: checkoutData.payment || 'COD',
    created_at: new Date(),
  });

  bot.sendMessage(chatId, t(lang, 'orderPlaced', orderId), { parse_mode: 'Markdown' });
  resetCart(telegramId);

  // Cross-sell suggestion
  const products = await getProducts().catch(() => []);
  const suggestion = await getCrossSellSuggestion(items, products).catch(() => null);
  if (suggestion) bot.sendMessage(chatId, suggestion).catch(() => {});
}

// ── Show products ─────────────────────────────────────────────────────────────
async function sendMenu(bot, chatId, lang) {
  const products = await getProducts();
  if (!products.length) {
    return bot.sendMessage(chatId, 'No products available right now.');
  }
  const byCategory = {};
  for (const p of products) {
    const cat = p.category || 'Spirits';
    if (!byCategory[cat]) byCategory[cat] = [];
    byCategory[cat].push(p);
  }
  let text = '🥃 *Attwood Cambodia — Products*\n\n';
  for (const [cat, items] of Object.entries(byCategory)) {
    text += `*${cat}*\n`;
    text += items.map(p => `• ${p.name} — $${p.price_usd}`).join('\n');
    text += '\n\n';
  }
  text += '_Type the product name and quantity to order, e.g. "2 Glenfiddich 12"_';
  await bot.sendMessage(chatId, text.trim(), { parse_mode: 'Markdown' });
}

// ── Handle incoming message text ──────────────────────────────────────────────
async function handleMessage(bot, isAdminBusy) {
  bot.on('message', async (msg) => {
    if (!msg.from) return;
    const chatId = msg.chat.id;
    const telegramId = msg.from.id;
    const username = msg.from.username || '';

    if (isAdminBusy(msg)) return;

    // Ensure user exists in DB
    const user = await getOrCreateUser(telegramId, username).catch(() => null);
    const state = getState(telegramId);
    const lang = user?.language || state.lang || 'en';

    // ── Voice message ─────────────────────────────────────────────────────────
    if (msg.voice) {
      try {
        bot.sendChatAction(chatId, 'typing');
        const audioBase64 = await downloadFileAsBase64(msg.voice.file_id);
        const transcript = await transcribeVoice(audioBase64, 'audio/ogg');
        if (!transcript) {
          return bot.sendMessage(chatId, "Sorry, I couldn't make that out. Could you type it instead?");
        }
        // Process transcript as if it were a text message
        msg.text = transcript;
        // Fall through to text handling below
      } catch (err) {
        console.error('[voice] error:', err.message);
        return bot.sendMessage(chatId, t(lang, 'error'));
      }
    }

    // ── Photo message ─────────────────────────────────────────────────────────
    if (msg.photo && !state.step) {
      try {
        bot.sendChatAction(chatId, 'typing');
        const photos = msg.photo;
        const imageBase64 = await downloadFileAsBase64(photos[photos.length - 1].file_id);
        const products = await getProducts();
        const result = await analyzeImageForMenuItem(imageBase64, 'image/jpeg', products);
        const prompt = result.matched && result.items[0]
          ? `The customer sent a photo — it looks like "${result.items[0].name}". They might want to order it or ask about it.`
          : `The customer sent a photo showing: ${result.description || 'something unclear'}.`;
        const reply = await askGemini(telegramId, prompt);
        return bot.sendMessage(chatId, reply, { parse_mode: 'Markdown' });
      } catch (err) {
        console.error('[photo] error:', err.message);
        return bot.sendMessage(chatId, t(lang, 'error'));
      }
    }

    // ── Payment screenshot (awaiting_payment step) ────────────────────────────
    if (msg.photo && state.step === 'awaiting_payment') {
      // Auto-place order on screenshot receipt (admin can verify manually)
      bot.sendMessage(chatId, t(lang, 'paymentReceived'));
      state.checkoutData.payment = 'ABA Pay';
      await placeOrder(bot, chatId, telegramId, username, lang, state);
      return;
    }

    const text = msg.text;
    if (!text) return;

    const intent = detectIntent(text);

    // ── Cancel ────────────────────────────────────────────────────────────────
    if (intent === 'cancel' || /^(cancel|បោះបង់)$/i.test(text.trim())) {
      resetCart(telegramId);
      return bot.sendMessage(chatId, t(lang, 'orderCancelled'), { parse_mode: 'Markdown' });
    }

    // ── Confirm order ─────────────────────────────────────────────────────────
    if (/^confirm$/i.test(text.trim()) && state.step === 'confirming') {
      if (state.checkoutData.payment === 'ABA Pay') {
        const total = cartTotal(state.cart);
        state.step = 'awaiting_payment';
        // TODO: send QR code from sheets if available
        return bot.sendMessage(chatId, t(lang, 'paymentPrompt', total.toFixed(2)), { parse_mode: 'Markdown' });
      }
      await placeOrder(bot, chatId, telegramId, username, lang, state);
      return;
    }

    // ── State machine ─────────────────────────────────────────────────────────
    if (state.step === 'awaiting_qty') {
      const qty = normalizeQty(text);
      if (!qty || qty < 1) {
        return bot.sendMessage(chatId, t(lang, 'invalidQuantity'));
      }
      const item = state.pendingItem;
      state.cart.push({ name: item.name, price_usd: item.price_usd, qty });
      state.pendingItem = null;
      state.step = 'awaiting_more';

      const keyboard = {
        keyboard: [
          [{ text: '✅ Checkout' }, { text: '➕ Add more' }],
          [{ text: '❌ Cancel' }],
        ],
        resize_keyboard: true,
        one_time_keyboard: true,
      };
      return bot.sendMessage(
        chatId,
        `Added ${qty}x ${item.name} to your order.\n\n${t(lang, 'askMore')}`,
        { parse_mode: 'Markdown', reply_markup: keyboard }
      );
    }

    if (state.step === 'awaiting_more') {
      if (/checkout|✅/i.test(text)) {
        state.step = 'awaiting_delivery';
        const keyboard = {
          keyboard: [[{ text: t(lang, 'pickupBtn') }, { text: t(lang, 'deliveryBtn') }]],
          resize_keyboard: true,
          one_time_keyboard: true,
        };
        return bot.sendMessage(chatId, t(lang, 'askDelivery'), { reply_markup: keyboard });
      }
      if (/add|➕/i.test(text)) {
        state.step = null;
        return bot.sendMessage(chatId, t(lang, 'selectItem'), { parse_mode: 'Markdown' });
      }
      // Try to parse as new item
      state.step = null;
    }

    if (state.step === 'awaiting_delivery') {
      if (/pickup|🏪/i.test(text) || /យក/i.test(text)) {
        state.checkoutData.delivery = 'pickup';
        state.step = 'awaiting_time';
        return bot.sendMessage(chatId, t(lang, 'askTime'), { reply_markup: { remove_keyboard: true } });
      }
      if (/delivery|🚚|ដឹក/i.test(text)) {
        state.checkoutData.delivery = 'delivery';
        state.step = 'awaiting_phone';
        const keyboard = {
          keyboard: [[{ text: t(lang, 'sharePhoneBtn'), request_contact: true }]],
          resize_keyboard: true,
          one_time_keyboard: true,
        };
        return bot.sendMessage(chatId, t(lang, 'askPhone'), { reply_markup: keyboard });
      }
      return bot.sendMessage(chatId, t(lang, 'askDelivery'));
    }

    if (state.step === 'awaiting_time') {
      state.checkoutData.time = text;
      if (state.checkoutData.delivery === 'delivery') {
        state.step = 'awaiting_address';
        return bot.sendMessage(chatId, t(lang, 'askLocation'), { reply_markup: { remove_keyboard: true } });
      }
      state.step = 'awaiting_payment_method';
      return sendPaymentChoice(bot, chatId, lang);
    }

    if (state.step === 'awaiting_phone') {
      const phone = msg.contact?.phone_number || text;
      if (!/\d{6,}/.test(phone.replace(/\D/g, ''))) {
        return bot.sendMessage(chatId, t(lang, 'invalidPhone'));
      }
      state.checkoutData.phone = phone;
      await pool.query(`UPDATE users SET phone_number = ? WHERE telegram_id = ?`, [phone, telegramId]).catch(() => {});
      state.step = 'awaiting_time';
      return bot.sendMessage(chatId, t(lang, 'askTime'), { reply_markup: { remove_keyboard: true } });
    }

    if (state.step === 'awaiting_address') {
      state.checkoutData.address = text;
      state.step = 'awaiting_payment_method';
      return sendPaymentChoice(bot, chatId, lang);
    }

    if (state.step === 'awaiting_payment_method') {
      if (/aba|qr|transfer/i.test(text)) {
        state.checkoutData.payment = 'ABA Pay';
      } else {
        state.checkoutData.payment = 'COD';
      }
      return sendOrderSummary(bot, chatId, telegramId, lang, state);
    }

    if (state.step === 'confirming') {
      // Already handled confirm above; anything else → Kai
      const reply = await askGemini(telegramId, text).catch(() => t(lang, 'error'));
      return bot.sendMessage(chatId, reply, { parse_mode: 'Markdown' });
    }

    // ── Top-level intents ─────────────────────────────────────────────────────
    if (intent === 'menu' || intent === 'promotions') {
      return sendMenu(bot, chatId, lang);
    }
    if (intent === 'contact') {
      return bot.sendMessage(chatId, t(lang, 'contact'), { parse_mode: 'Markdown' });
    }

    // ── Try to parse as an order ──────────────────────────────────────────────
    const products = await getProducts();
    if (products.length) {
      const { qty, productQuery } = parseOrderText(text);
      const found = findProduct(productQuery, products);
      if (found) {
        if (qty && qty >= 1) {
          state.cart.push({ name: found.name, price_usd: found.price_usd, qty });
          state.step = 'awaiting_more';
          const keyboard = {
            keyboard: [
              [{ text: '✅ Checkout' }, { text: '➕ Add more' }],
              [{ text: '❌ Cancel' }],
            ],
            resize_keyboard: true,
            one_time_keyboard: true,
          };
          return bot.sendMessage(
            chatId,
            `Added ${qty}x ${found.name} ($${found.price_usd}) to your order.\n\n${t(lang, 'askMore')}`,
            { parse_mode: 'Markdown', reply_markup: keyboard }
          );
        }
        // Qty not given — ask
        state.pendingItem = found;
        state.step = 'awaiting_qty';
        return bot.sendMessage(chatId, t(lang, 'askQuantity', found.name), {
          parse_mode: 'Markdown',
          reply_markup: { remove_keyboard: true },
        });
      }
    }

    // ── Fallback: Kai AI ──────────────────────────────────────────────────────
    try {
      bot.sendChatAction(chatId, 'typing');
      const orderHistory = await getOrderHistory(telegramId).catch(() => []);
      const reply = await askGemini(telegramId, text, { orderHistory });
      bot.sendMessage(chatId, reply, { parse_mode: 'Markdown' });
    } catch (err) {
      console.error('[gemini] error:', err.message);
      bot.sendMessage(chatId, t(lang, 'error'));
    }
  });

  // Contact sharing
  bot.on('contact', async (msg) => {
    const chatId = msg.chat.id;
    const telegramId = msg.from.id;
    const state = getState(telegramId);
    const lang = state.lang || 'en';
    const phone = msg.contact.phone_number;
    state.checkoutData.phone = phone;
    await pool.query(`UPDATE users SET phone_number = ? WHERE telegram_id = ?`, [phone, telegramId]).catch(() => {});
    bot.sendMessage(chatId, t(lang, 'phoneSaved'), { reply_markup: { remove_keyboard: true } });
    if (state.step === 'awaiting_phone') {
      state.step = 'awaiting_time';
      bot.sendMessage(chatId, t(lang, 'askTime'));
    }
  });
}

async function sendPaymentChoice(bot, chatId, lang) {
  const keyboard = {
    keyboard: [
      [{ text: '💳 ABA Pay (QR)' }, { text: '💵 Cash on Delivery' }],
    ],
    resize_keyboard: true,
    one_time_keyboard: true,
  };
  bot.sendMessage(chatId, 'How would you like to pay?', { reply_markup: keyboard });
}

async function sendOrderSummary(bot, chatId, telegramId, lang, state) {
  const { cart, checkoutData } = state;
  const total = cartTotal(cart);

  if (total < MIN_ORDER_USD) {
    state.step = null;
    return bot.sendMessage(chatId, t(lang, 'minOrder', MIN_ORDER_USD), { parse_mode: 'Markdown' });
  }

  const cartText = formatCart(cart);
  const deliveryLine = checkoutData.delivery === 'pickup' ? '🏪 Pickup' : `🚚 Delivery to: ${checkoutData.address || 'TBD'}`;
  const timeLine = checkoutData.time ? `⏰ Time: ${checkoutData.time}` : '';
  const phoneLine = checkoutData.phone ? `📱 Phone: ${checkoutData.phone}` : '';
  const payLine = `💳 Payment: ${checkoutData.payment || 'COD'}`;

  const summary = [cartText, '', deliveryLine, timeLine, phoneLine, payLine]
    .filter(Boolean).join('\n');

  state.step = 'confirming';
  bot.sendMessage(
    chatId,
    t(lang, 'confirmOrder', summary, total.toFixed(2)),
    { parse_mode: 'Markdown', reply_markup: { remove_keyboard: true } }
  );
}

// ── Send welcome after age verified ──────────────────────────────────────────
async function sendWelcome(bot, chatId, telegramId, lang, user) {
  const { getVersionedMiniAppUrl } = require('../miniapp-url');
  let welcomeMsg = t(lang, 'welcome');
  if (user?.is_member) welcomeMsg += t(lang, 'memberWelcome');

  const url = getVersionedMiniAppUrl();
  const replyMarkup = url
    ? { inline_keyboard: [[{ text: '🛒 Open Shop', web_app: { url } }]] }
    : undefined;

  await bot.sendMessage(chatId, welcomeMsg, { parse_mode: 'Markdown', reply_markup: replyMarkup });

  // Personalized recommendation for returning customers
  const orderHistory = await getOrderHistory(telegramId).catch(() => []);
  if (orderHistory.length >= 2) {
    const products = await getProducts().catch(() => []);
    const rec = await getPersonalizedRecommendation(orderHistory, products).catch(() => null);
    if (rec) bot.sendMessage(chatId, rec).catch(() => {});
  }
}

// ── /start command ────────────────────────────────────────────────────────────
function handleStart(bot, isAdmin) {
  bot.onText(/\/start(?:\s+(.+))?/, async (msg) => {
    if (isAdmin(msg)) return;
    const chatId = msg.chat.id;
    const telegramId = msg.from.id;
    const username = msg.from.username || '';
    const user = await getOrCreateUser(telegramId, username);
    const state = getState(telegramId);
    const lang = user?.language || 'en';
    state.lang = lang;
    resetCart(telegramId);

    // Already verified — go straight to welcome
    if (user?.age_verified) {
      return sendWelcome(bot, chatId, telegramId, lang, user);
    }

    // First time — ask age verification
    await bot.sendMessage(chatId, t(lang, 'ageGate'), {
      reply_markup: {
        inline_keyboard: [[
          { text: '✅ Yes, I am 18+', callback_data: 'age_yes' },
          { text: '❌ No', callback_data: 'age_no' },
        ]],
      },
    });
  });

  // Age verification callbacks
  bot.on('callback_query', async (query) => {
    const data = query.data;
    if (data !== 'age_yes' && data !== 'age_no') return;

    const chatId = query.message.chat.id;
    const telegramId = query.from.id;
    const username = query.from.username || '';

    bot.answerCallbackQuery(query.id).catch(() => {});
    bot.deleteMessage(chatId, query.message.message_id).catch(() => {});

    if (data === 'age_no') {
      const lang = getState(telegramId).lang || 'en';
      return bot.sendMessage(chatId, t(lang, 'ageDecline'));
    }

    // Mark verified in DB
    await pool.query(`UPDATE users SET age_verified = 1 WHERE telegram_id = ?`, [telegramId]).catch(() => {});
    const user = await getOrCreateUser(telegramId, username);
    const lang = user?.language || 'en';
    getState(telegramId).lang = lang;

    bot.sendMessage(chatId, t(lang, 'ageConfirm'));
    sendWelcome(bot, chatId, telegramId, lang, user);
  });
}

// ── Other commands ────────────────────────────────────────────────────────────
function handleCommands(bot, isAdmin) {
  bot.onText(/\/menu/, async (msg) => {
    if (isAdmin(msg)) return;
    await sendMenu(bot, msg.chat.id, getState(msg.from.id).lang || 'en');
  });

  bot.onText(/\/contact/, (msg) => {
    if (isAdmin(msg)) return;
    const lang = getState(msg.from.id).lang || 'en';
    bot.sendMessage(msg.chat.id, t(lang, 'contact'), { parse_mode: 'Markdown' });
  });

  bot.onText(/\/language|\/lang/, async (msg) => {
    if (isAdmin(msg)) return;
    const keyboard = {
      inline_keyboard: [[
        { text: '🇬🇧 English', callback_data: 'lang_en' },
        { text: '🇰🇭 ខ្មែរ', callback_data: 'lang_km' },
      ]],
    };
    bot.sendMessage(msg.chat.id, 'Choose your language / ជ្រើសរើសភាសា:', { reply_markup: keyboard });
  });

  bot.onText(/\/myorders/, async (msg) => {
    if (isAdmin(msg)) return;
    const telegramId = msg.from.id;
    const lang = getState(telegramId).lang || 'en';
    const res = await pool.query(
      `SELECT id, items, total_price, status, created_at FROM orders WHERE telegram_id = ? ORDER BY created_at DESC LIMIT 5`,
      [telegramId]
    );
    if (!res.rows.length) return bot.sendMessage(msg.chat.id, t(lang, 'noOrders'));
    const list = res.rows.map(o =>
      `#${o.id} — ${o.items.substring(0, 40)} — $${parseFloat(o.total_price || 0).toFixed(2)} [${o.status}]`
    ).join('\n');
    bot.sendMessage(msg.chat.id, t(lang, 'myOrders', list), { parse_mode: 'Markdown' });
  });

  bot.onText(/\/status/, async (msg) => {
    if (isAdmin(msg)) return;
    const telegramId = msg.from.id;
    const lang = getState(telegramId).lang || 'en';
    const res = await pool.query(
      `SELECT id, status FROM orders WHERE telegram_id = ? AND status NOT IN ('done') ORDER BY created_at DESC LIMIT 1`,
      [telegramId]
    );
    if (!res.rows.length) return bot.sendMessage(msg.chat.id, t(lang, 'noActiveOrder'));
    const o = res.rows[0];
    bot.sendMessage(msg.chat.id, t(lang, 'activeOrder', o.id, o.status), { parse_mode: 'Markdown' });
  });

  // Language callback
  bot.on('callback_query', async (query) => {
    const chatId = query.message.chat.id;
    const telegramId = query.from.id;
    const data = query.data;

    if (data === 'lang_en' || data === 'lang_km') {
      const lang = data === 'lang_en' ? 'en' : 'km';
      getState(telegramId).lang = lang;
      await pool.query(`UPDATE users SET language = ? WHERE telegram_id = ?`, [lang, telegramId]).catch(() => {});
      bot.answerCallbackQuery(query.id, { text: lang === 'en' ? 'Language set to English' : 'ភាសាខ្មែរត្រូវបានកំណត់' });
      bot.editMessageText(lang === 'en' ? '🇬🇧 English selected.' : '🇰🇭 ខ្មែរត្រូវបានជ្រើស។', {
        chat_id: chatId, message_id: query.message.message_id,
      }).catch(() => {});
      return;
    }

    // Admin status buttons handled in admin-handlers
  });
}

// ── Ratings ───────────────────────────────────────────────────────────────────
function handleRatings(bot) {
  bot.on('message', async (msg) => {
    if (!msg.text) return;
    const ratingMatch = msg.text.match(/^([1-5])[⭐★]?$/);
    if (!ratingMatch) return;
    const telegramId = msg.from.id;
    const rating = parseInt(ratingMatch[1]);
    // Find last delivered order for this user
    const res = await pool.query(
      `SELECT id FROM orders WHERE telegram_id = ? AND status = 'done' ORDER BY created_at DESC LIMIT 1`,
      [telegramId]
    );
    if (!res.rows.length) return;
    const orderId = res.rows[0].id;
    await pool.query(
      `INSERT IGNORE INTO reviews (order_id, telegram_id, rating) VALUES (?, ?, ?)`,
      [orderId, telegramId, rating]
    ).catch(() => {});
    const lang = getState(telegramId).lang || 'en';
    bot.sendMessage(msg.chat.id, t(lang, 'thankRating'));
  });
}

module.exports = { handleCommands, handleStart, handleMessage, handleRatings, userState, placeOrder };
