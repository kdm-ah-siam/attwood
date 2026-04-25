const express = require('express');
const cors = require('cors');
const path = require('path');
const axios = require('axios');
const pool = require('../db/index');
const { getProducts } = require('../sheets/index');
const { notifyAdmin } = require('../notify');
const { CUSTOMER_BOT_TOKEN, ADMIN_CHAT_ID, GROUP_CHAT_ID } = require('../config');
const pmStore = require('../payment-message-store');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../../miniapp')));

// GET /api/img — proxy Google Drive image URLs
app.get('/api/img', async (req, res) => {
  const { id } = req.query;
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) return res.status(400).end();
  try {
    const imgRes = await axios.get(`https://lh3.googleusercontent.com/d/${id}=w600`, {
      responseType: 'stream',
      timeout: 10000,
    });
    res.set('Content-Type', imgRes.headers['content-type'] || 'image/jpeg');
    res.set('Cache-Control', 'public, max-age=86400');
    imgRes.data.pipe(res);
  } catch {
    res.status(404).end();
  }
});

// GET /api/products — full product list from Sheets
app.get('/api/products', async (req, res) => {
  try {
    const products = await getProducts();
    const mapped = products.map((p, i) => ({
      number: String(i + 1),
      name: p.name,
      category: p.category || 'Spirits',
      price: p.price_usd,
      description: p.description || '',
      photoUrl: p.photo_url || null,
      available: true,
    }));
    res.json({ success: true, menu: mapped });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/user?telegramId=...
app.get('/api/user', async (req, res) => {
  const { telegramId } = req.query;
  if (!telegramId) return res.status(400).json({ success: false, error: 'Missing telegramId' });
  try {
    const result = await pool.query('SELECT * FROM users WHERE telegram_id = ?', [telegramId]);
    res.json({ success: true, user: result.rows[0] || null });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/payment — ABA QR info (set ABA_QR_URL env var to enable)
app.get('/api/payment', (req, res) => {
  const qrUrl = process.env.ABA_QR_URL || null;
  res.json({
    success: true,
    payment: qrUrl ? { qrUrl, accountName: 'Attwood Cambodia', bank: 'ABA Bank' } : null,
  });
});

// GET /api/orders?telegramId=... — customer order history
app.get('/api/orders', async (req, res) => {
  const { telegramId } = req.query;
  if (!telegramId) return res.status(400).json({ success: false, error: 'Missing telegramId' });
  try {
    const result = await pool.query(
      `SELECT id, items, status, total_price, original_price, payment_method, created_at
       FROM orders WHERE telegram_id = ? ORDER BY created_at DESC LIMIT 20`,
      [telegramId]
    );
    res.json({ success: true, orders: result.rows });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/promo/validate
app.post('/api/promo/validate', async (req, res) => {
  const { code, orderAmount } = req.body;
  if (!code) return res.status(400).json({ success: false, error: 'Missing code' });
  try {
    const now = new Date();
    const result = await pool.query(
      `SELECT * FROM promotions WHERE LOWER(code) = LOWER(?) AND is_active = 1
         AND (starts_at IS NULL OR starts_at <= ?) AND (expires_at IS NULL OR expires_at >= ?)`,
      [code, now, now]
    );
    if (!result.rows.length) return res.json({ success: false, error: 'Invalid or expired promo code' });
    const promo = result.rows[0];
    if (promo.max_uses !== null && promo.current_uses >= promo.max_uses)
      return res.json({ success: false, error: 'Promo code usage limit reached' });
    const amount = parseFloat(orderAmount) || 0;
    if (amount < parseFloat(promo.min_order_amount))
      return res.json({ success: false, error: `Minimum order $${parseFloat(promo.min_order_amount).toFixed(2)}` });
    const discountAmount = promo.discount_type === 'percent'
      ? amount * (parseFloat(promo.discount_value) / 100)
      : Math.min(parseFloat(promo.discount_value), amount);
    res.json({
      success: true,
      promo: {
        code: promo.code,
        discount_type: promo.discount_type,
        discount_value: parseFloat(promo.discount_value),
        discount_amount: discountAmount,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/order — cash/COD orders confirmed immediately
app.post('/api/order', async (req, res) => {
  const {
    telegramId, username, items, phone,
    deliveryAddress, orderNotes, paymentMethod, promoCode, scheduledAt,
  } = req.body;
  if (!telegramId || !items?.length)
    return res.status(400).json({ success: false, error: 'Missing required fields' });
  try {
    const originalPrice = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
    let finalPrice = originalPrice;
    let promoCodeApplied = null;
    let promoDiscount = 0;
    if (promoCode) {
      const now = new Date();
      const pr = await pool.query(
        `SELECT * FROM promotions WHERE LOWER(code) = LOWER(?) AND is_active = 1
           AND (starts_at IS NULL OR starts_at <= ?) AND (expires_at IS NULL OR expires_at >= ?)`,
        [promoCode, now, now]
      );
      if (pr.rows.length) {
        const p = pr.rows[0];
        if ((p.max_uses === null || p.current_uses < p.max_uses) && finalPrice >= parseFloat(p.min_order_amount)) {
          promoDiscount = p.discount_type === 'percent'
            ? finalPrice * (parseFloat(p.discount_value) / 100)
            : Math.min(parseFloat(p.discount_value), finalPrice);
          finalPrice -= promoDiscount;
          promoCodeApplied = p.code;
          await pool.query(`UPDATE promotions SET current_uses = current_uses + 1 WHERE id = ?`, [p.id]);
        }
      }
    }
    const itemsText = items.map((i) => `${i.quantity}x ${i.name}${i.note ? ` (${i.note})` : ''}`).join(', ');
    const ins = await pool.query(
      `INSERT INTO orders (telegram_id, username, items, original_price, total_price,
         delivery_address, order_notes, payment_method, promo_code, promo_discount, scheduled_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        telegramId, username || null, itemsText, originalPrice, finalPrice,
        deliveryAddress || null, orderNotes || null, paymentMethod || 'cash',
        promoCodeApplied, promoDiscount > 0 ? promoDiscount : null,
        scheduledAt ? new Date(scheduledAt) : null,
      ]
    );
    const orderId = ins.rows[0].insertId;
    if (phone) await pool.query(`UPDATE users SET phone_number = ? WHERE telegram_id = ?`, [phone, telegramId]);
    const order = (await pool.query('SELECT * FROM orders WHERE id = ?', [orderId])).rows[0];
    notifyAdmin(order).catch((e) => console.error('[api] notify error:', e.message));
    res.json({ success: true, orderId, total: finalPrice, original: originalPrice, promoCode: promoCodeApplied, promoDiscount });
  } catch (err) {
    console.error('[api] order error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/request-payment-verification — ABA Pay: creates awaiting_payment order, notifies admin
app.post('/api/request-payment-verification', async (req, res) => {
  const {
    telegramId, username, items, phone,
    deliveryAddress, orderNotes, paymentMethod, promoCode, scheduledAt,
  } = req.body;
  if (!telegramId || !items?.length)
    return res.status(400).json({ success: false, error: 'Missing required fields' });
  try {
    const originalPrice = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
    let finalPrice = originalPrice;
    let promoCodeApplied = null;
    let promoDiscount = 0;
    if (promoCode) {
      const now = new Date();
      const pr = await pool.query(
        `SELECT * FROM promotions WHERE LOWER(code) = LOWER(?) AND is_active = 1
           AND (starts_at IS NULL OR starts_at <= ?) AND (expires_at IS NULL OR expires_at >= ?)`,
        [promoCode, now, now]
      );
      if (pr.rows.length) {
        const p = pr.rows[0];
        if ((p.max_uses === null || p.current_uses < p.max_uses) && finalPrice >= parseFloat(p.min_order_amount)) {
          promoDiscount = p.discount_type === 'percent'
            ? finalPrice * (parseFloat(p.discount_value) / 100)
            : Math.min(parseFloat(p.discount_value), finalPrice);
          finalPrice -= promoDiscount;
          promoCodeApplied = p.code;
        }
      }
    }
    const itemsText = items.map((i) => `${i.quantity}x ${i.name}${i.note ? ` (${i.note})` : ''}`).join(', ');
    const ins = await pool.query(
      `INSERT INTO orders (telegram_id, username, items, status, original_price, total_price,
         delivery_address, order_notes, payment_method, promo_code, promo_discount, scheduled_at)
       VALUES (?, ?, ?, 'awaiting_payment', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        telegramId, username || null, itemsText, originalPrice, finalPrice,
        deliveryAddress || null, orderNotes || null, paymentMethod || 'qr',
        promoCodeApplied, promoDiscount > 0 ? promoDiscount : null,
        scheduledAt ? new Date(scheduledAt) : null,
      ]
    );
    const orderId = ins.rows[0].insertId;
    if (phone) await pool.query(`UPDATE users SET phone_number = ? WHERE telegram_id = ?`, [phone, telegramId]);

    res.json({ success: true, orderId, total: finalPrice, original: originalPrice, promoCode: promoCodeApplied, promoDiscount });

    const text =
      `💳 *QR Payment Verification*\n` +
      `👤 @${username || 'unknown'} (ID: \`${telegramId}\`)\n` +
      `🆔 Order *#${orderId}*\n` +
      `🛒 ${itemsText}\n` +
      `💰 Total: *$${finalPrice.toFixed(2)}*\n\n` +
      `_Approve to confirm, reject to cancel._`;
    const markup = {
      inline_keyboard: [[
        { text: '✅ Approve', callback_data: `miniapp_pay_approve_${orderId}` },
        { text: '❌ Reject', callback_data: `miniapp_pay_reject_${orderId}` },
      ]],
    };
    const msgIds = {};
    axios.post(`https://api.telegram.org/bot${CUSTOMER_BOT_TOKEN}/sendMessage`, {
      chat_id: ADMIN_CHAT_ID, text, parse_mode: 'Markdown', reply_markup: markup,
    }).then((r) => {
      msgIds.adminMsgId = r.data.result?.message_id;
      pmStore.set(orderId, { ...msgIds });
    }).catch((e) => console.error('[api] admin notify error:', e.message));

    if (GROUP_CHAT_ID) {
      axios.post(`https://api.telegram.org/bot${CUSTOMER_BOT_TOKEN}/sendMessage`, {
        chat_id: GROUP_CHAT_ID, text, parse_mode: 'Markdown', reply_markup: markup,
      }).then((r) => {
        msgIds.groupMsgId = r.data.result?.message_id;
        pmStore.set(orderId, { ...msgIds });
      }).catch(() => {});
    }
  } catch (err) {
    console.error('[api] payment-verification error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/order-status?orderId=... — Mini App polls after QR payment
app.get('/api/order-status', async (req, res) => {
  const { orderId } = req.query;
  if (!orderId) return res.status(400).json({ success: false, error: 'Missing orderId' });
  try {
    res.set('Cache-Control', 'no-store, no-cache');
    res.set('Pragma', 'no-cache');
    const result = await pool.query(
      'SELECT id, status, total_price FROM orders WHERE id = ?',
      [orderId]
    );
    if (!result.rows.length) return res.json({ success: true, status: 'not_found' });
    res.json({ success: true, status: result.rows[0].status, order: result.rows[0] });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

function startApiServer(port = process.env.PORT || 3000) {
  app.listen(port, () => console.log(`[api] Mini App server running at http://localhost:${port}`));
}

module.exports = { app, startApiServer };
