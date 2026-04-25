const pool = require('../db/index');
const { ADMIN_CHAT_ID, GROUP_CHAT_ID } = require('../config');
const { userState } = require('../customer-bot/handlers');
const { answerAdminQuery, generateDailyReport, draftComplaintReply } = require('../gemini');
const { notifyAdmin } = require('../notify');
const pmStore = require('../payment-message-store');

const adminState = new Map();
const adminIds = new Set();
const superAdminIds = new Set();

async function loadAdmins() {
  try {
    const result = await pool.query(`SELECT telegram_id, role FROM admins`);
    result.rows.forEach((r) => {
      adminIds.add(String(r.telegram_id));
      if (r.role === 'superadmin') superAdminIds.add(String(r.telegram_id));
    });
    console.log(`[admins] Loaded ${adminIds.size} admin(s)`);
  } catch (err) {
    console.error('[admins] Could not load admins:', err.message);
  }
}

function isSuperAdmin(msg) {
  const id = String(msg.from?.id);
  return id === String(ADMIN_CHAT_ID) || superAdminIds.has(id);
}

function formatOrder(order) {
  const time = new Date(order.created_at).toLocaleString('en-US', { timeZone: 'Asia/Phnom_Penh' });
  return (
    `📦 *Order #${order.id}*\n` +
    `👤 @${order.username || 'unknown'} (ID: ${order.telegram_id})\n` +
    `🛒 Items: ${order.items}\n` +
    `💵 Total: $${parseFloat(order.total_price || 0).toFixed(2)}\n` +
    `📅 ${time}\n` +
    `Status: *${order.status}*`
  );
}

function notifyStatusChange(bot, fromChatId, orderId, label) {
  const targets = [ADMIN_CHAT_ID, GROUP_CHAT_ID].filter(
    (id) => id && String(id) !== String(fromChatId)
  );
  for (const id of targets) {
    bot.sendMessage(id, `${label} — Order #${orderId}`, { parse_mode: 'Markdown' }).catch(() => {});
  }
}

function registerAdminHandlers(bot, isAdmin) {

  // ── /start or /help ────────────────────────────────────────────────────────
  bot.onText(/\/start(?:\s+.*)?|\/help/, (msg) => {
    if (!isAdmin(msg)) return;
    bot.sendMessage(
      msg.chat.id,
      `*🔧 Admin Panel — Attwood Cambodia*\n\n` +
      `*Orders:*\n` +
      `/orders — Pending orders\n` +
      `/order <id> — View specific order\n` +
      `/ready <id> — Notify customer: ready\n` +
      `/delivery <id> — Notify: out for delivery\n` +
      `/done <id> — Mark delivered\n` +
      `/all — Last 50 orders\n\n` +
      `*Analytics:*\n` +
      `/analytics — Sales stats\n` +
      `/reviews — Ratings summary\n` +
      `/ask <question> — AI analytics query\n\n` +
      `*Inventory:*\n` +
      `/stock — View availability\n` +
      `/setstock <item> on|off — Toggle availability\n\n` +
      `*Admin Management:*\n` +
      `/admins — List admins\n` +
      `/addadmin <id> — Add admin\n` +
      `/removeadmin <id> — Remove admin\n\n` +
      `*Customers:*\n` +
      `/users — Customer list\n\n` +
      `*Other:*\n` +
      `/refresh — Reload Google Sheets data\n` +
      `/preview — Toggle customer preview mode`,
      { parse_mode: 'Markdown' }
    );
  });

  // ── /orders ────────────────────────────────────────────────────────────────
  bot.onText(/\/orders$/, async (msg) => {
    if (!isAdmin(msg)) return;
    const res = await pool.query(
      `SELECT * FROM orders WHERE status = 'pending' ORDER BY created_at ASC LIMIT 20`
    );
    if (!res.rows.length) return bot.sendMessage(msg.chat.id, 'No pending orders.');
    for (const order of res.rows) {
      bot.sendMessage(msg.chat.id, formatOrder(order), {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [[
            { text: '✅ Ready', callback_data: `order_ready_${order.id}` },
            { text: '🚚 Delivery', callback_data: `order_delivery_${order.id}` },
            { text: '🏁 Done', callback_data: `order_done_${order.id}` },
          ]],
        },
      });
    }
  });

  // ── /all ───────────────────────────────────────────────────────────────────
  bot.onText(/\/all$/, async (msg) => {
    if (!isAdmin(msg)) return;
    const res = await pool.query(`SELECT * FROM orders ORDER BY created_at DESC LIMIT 50`);
    if (!res.rows.length) return bot.sendMessage(msg.chat.id, 'No orders yet.');
    const lines = res.rows.map(o =>
      `#${o.id} | @${o.username || '?'} | ${o.items.substring(0, 30)} | $${parseFloat(o.total_price || 0).toFixed(2)} | ${o.status}`
    );
    bot.sendMessage(msg.chat.id, `*Last ${res.rows.length} orders:*\n\n` + lines.join('\n'), { parse_mode: 'Markdown' });
  });

  // ── /order <id> ────────────────────────────────────────────────────────────
  bot.onText(/\/order (\d+)/, async (msg, match) => {
    if (!isAdmin(msg)) return;
    const res = await pool.query(`SELECT * FROM orders WHERE id = ?`, [parseInt(match[1])]);
    if (!res.rows.length) return bot.sendMessage(msg.chat.id, `Order #${match[1]} not found.`);
    bot.sendMessage(msg.chat.id, formatOrder(res.rows[0]), { parse_mode: 'Markdown' });
  });

  // ── Status update commands ──────────────────────────────────────────────────
  async function updateOrderStatus(chatId, orderId, status, bot) {
    await pool.query(`UPDATE orders SET status = ? WHERE id = ?`, [status, orderId]);
    const res = await pool.query(`SELECT telegram_id, username FROM orders WHERE id = ?`, [orderId]);
    if (!res.rows.length) return bot.sendMessage(chatId, `Order #${orderId} not found.`);
    const { telegram_id, username } = res.rows[0];

    const labels = {
      ready: `✅ Your order *#${orderId}* is ready!`,
      out_for_delivery: `🚚 Your order *#${orderId}* is on its way!`,
      done: `🎉 Your order *#${orderId}* has been delivered. Enjoy! 🥃`,
    };
    bot.sendMessage(telegram_id, labels[status] || `Order #${orderId} status: ${status}`, { parse_mode: 'Markdown' })
      .catch(() => {});

    if (status === 'done') {
      bot.sendMessage(telegram_id, `How was your order #${orderId}? Rate us 1-5 ⭐`).catch(() => {});
    }

    bot.sendMessage(chatId, `✅ Order #${orderId} marked as *${status}*.`, { parse_mode: 'Markdown' });
    notifyStatusChange(bot, chatId, orderId, labels[status] || status);
  }

  bot.onText(/\/ready (\d+)/, async (msg, match) => {
    if (!isAdmin(msg)) return;
    await updateOrderStatus(msg.chat.id, parseInt(match[1]), 'ready', bot);
  });
  bot.onText(/\/delivery (\d+)/, async (msg, match) => {
    if (!isAdmin(msg)) return;
    await updateOrderStatus(msg.chat.id, parseInt(match[1]), 'out_for_delivery', bot);
  });
  bot.onText(/\/done (\d+)/, async (msg, match) => {
    if (!isAdmin(msg)) return;
    await updateOrderStatus(msg.chat.id, parseInt(match[1]), 'done', bot);
  });

  // Callback buttons (from notify.js inline keyboard)
  bot.on('callback_query', async (query) => {
    const chatId = query.message.chat.id;
    const data = query.data;
    bot.answerCallbackQuery(query.id).catch(() => {});

    const readyMatch = data.match(/^order_ready_(\d+)$/);
    const deliveryMatch = data.match(/^order_delivery_(\d+)$/);
    const doneMatch = data.match(/^order_done_(\d+)$/);

    if (readyMatch) return updateOrderStatus(chatId, parseInt(readyMatch[1]), 'ready', bot);
    if (deliveryMatch) return updateOrderStatus(chatId, parseInt(deliveryMatch[1]), 'out_for_delivery', bot);
    if (doneMatch) return updateOrderStatus(chatId, parseInt(doneMatch[1]), 'done', bot);

    // Mini App QR payment approve/reject
    if (data.startsWith('miniapp_pay_approve_') || data.startsWith('miniapp_pay_reject_')) {
      const adminId = String(query.from.id);
      if (adminId !== String(ADMIN_CHAT_ID) && !superAdminIds.has(adminId)) {
        await bot.answerCallbackQuery(query.id, { text: '⛔ Only admins can approve payments.' });
        return;
      }
      const isApprove = data.startsWith('miniapp_pay_approve_');
      const orderId = parseInt(data.split('_').pop(), 10);
      const orderResult = await pool.query('SELECT * FROM orders WHERE id = ?', [orderId]).catch(() => ({ rows: [] }));
      const order = orderResult.rows[0];
      if (!order) {
        await bot.answerCallbackQuery(query.id, { text: '⚠️ Order not found.' });
        return;
      }
      if (isApprove) {
        await pool.query(`UPDATE orders SET status = 'pending' WHERE id = ?`, [orderId]);
        bot.sendMessage(
          order.telegram_id,
          `✅ *Payment Verified!*\n\nOrder *#${orderId}* confirmed. We're preparing it now! 🎉`,
          { parse_mode: 'Markdown' }
        ).catch(() => {});
        const confirmedOrder = (await pool.query('SELECT * FROM orders WHERE id = ?', [orderId])).rows[0];
        notifyAdmin(confirmedOrder).catch(() => {});
        await bot.answerCallbackQuery(query.id, { text: '✅ Payment approved.' });
        await bot.editMessageText(
          `✅ Approved — Order #${orderId} confirmed.`,
          { chat_id: chatId, message_id: query.message.message_id }
        ).catch(() => {});
      } else {
        await pool.query(`UPDATE orders SET status = 'cancelled' WHERE id = ?`, [orderId]);
        bot.sendMessage(
          order.telegram_id,
          `❌ *Payment not verified.*\n\nOrder #${orderId} was cancelled. Please contact us for help.`,
          { parse_mode: 'Markdown' }
        ).catch(() => {});
        await bot.answerCallbackQuery(query.id, { text: '❌ Payment rejected.' });
        await bot.editMessageText(
          `❌ Rejected — Order #${orderId} cancelled.`,
          { chat_id: chatId, message_id: query.message.message_id }
        ).catch(() => {});
      }
      // Edit the other chat's message too (admin vs group)
      const ids = pmStore.get(orderId);
      if (ids) {
        const clickedIsAdmin = String(chatId) === String(ADMIN_CHAT_ID);
        const otherChatId = clickedIsAdmin ? GROUP_CHAT_ID : ADMIN_CHAT_ID;
        const otherMsgId = clickedIsAdmin ? ids.groupMsgId : ids.adminMsgId;
        if (otherChatId && otherMsgId) {
          const label = isApprove ? `✅ Approved — Order #${orderId} confirmed.` : `❌ Rejected — Order #${orderId} cancelled.`;
          bot.editMessageText(label, { chat_id: otherChatId, message_id: otherMsgId }).catch(() => {});
        }
        pmStore.delete(orderId);
      }
      return;
    }
  });

  // ── /analytics ─────────────────────────────────────────────────────────────
  bot.onText(/\/analytics$/, async (msg) => {
    if (!isAdmin(msg)) return;
    const [totals, topItems, payments] = await Promise.all([
      pool.query(`SELECT COUNT(*) as count, SUM(total_price) as revenue FROM orders WHERE status != 'pending'`),
      pool.query(`SELECT items, COUNT(*) as count FROM orders GROUP BY items ORDER BY count DESC LIMIT 5`),
      pool.query(`SELECT payment_method, COUNT(*) as count FROM orders GROUP BY payment_method`),
    ]);
    const { count, revenue } = totals.rows[0];
    const topList = topItems.rows.map((r, i) => `${i + 1}. ${r.items.substring(0, 40)} (${r.count}x)`).join('\n');
    const payList = payments.rows.map(r => `${r.payment_method || 'Unknown'}: ${r.count}`).join(', ');
    bot.sendMessage(
      msg.chat.id,
      `📊 *Analytics*\n\n` +
      `*Orders:* ${count}\n` +
      `*Revenue:* $${parseFloat(revenue || 0).toFixed(2)}\n\n` +
      `*Top items:*\n${topList || 'None'}\n\n` +
      `*Payments:* ${payList || 'None'}`,
      { parse_mode: 'Markdown' }
    );
  });

  // ── /ask <question> ─────────────────────────────────────────────────────────
  bot.onText(/\/ask (.+)/, async (msg, match) => {
    if (!isAdmin(msg)) return;
    const res = await pool.query(`SELECT items, total_price, status, created_at FROM orders ORDER BY created_at DESC LIMIT 50`);
    const reply = await answerAdminQuery(match[1], JSON.stringify(res.rows));
    bot.sendMessage(msg.chat.id, reply || 'No answer.', { parse_mode: 'Markdown' });
  });

  // ── /reviews ───────────────────────────────────────────────────────────────
  bot.onText(/\/reviews$/, async (msg) => {
    if (!isAdmin(msg)) return;
    const res = await pool.query(
      `SELECT rating, comment, created_at FROM reviews ORDER BY created_at DESC LIMIT 20`
    );
    if (!res.rows.length) return bot.sendMessage(msg.chat.id, 'No reviews yet.');
    const avg = res.rows.reduce((s, r) => s + r.rating, 0) / res.rows.length;
    const list = res.rows.slice(0, 10).map(r =>
      `⭐ ${r.rating}/5${r.comment ? ` — "${r.comment}"` : ''}`
    ).join('\n');
    bot.sendMessage(msg.chat.id, `*Reviews (avg: ${avg.toFixed(1)}/5)*\n\n${list}`, { parse_mode: 'Markdown' });
  });

  // ── /stock ─────────────────────────────────────────────────────────────────
  bot.onText(/\/stock$/, async (msg) => {
    if (!isAdmin(msg)) return;
    const res = await pool.query(`SELECT item_name, is_available FROM inventory ORDER BY item_name`);
    if (!res.rows.length) return bot.sendMessage(msg.chat.id, 'No inventory items tracked yet.');
    const list = res.rows.map(r => `${r.is_available ? '✅' : '❌'} ${r.item_name}`).join('\n');
    bot.sendMessage(msg.chat.id, `*Inventory:*\n\n${list}`, { parse_mode: 'Markdown' });
  });

  // ── /setstock <item> on|off ────────────────────────────────────────────────
  bot.onText(/\/setstock (.+) (on|off)$/i, async (msg, match) => {
    if (!isAdmin(msg)) return;
    const item = match[1].trim();
    const available = match[2].toLowerCase() === 'on' ? 1 : 0;
    await pool.query(
      `INSERT INTO inventory (item_name, is_available) VALUES (?, ?) ON DUPLICATE KEY UPDATE is_available = ?`,
      [item, available, available]
    );
    bot.sendMessage(msg.chat.id, `*${item}* marked as ${available ? 'available' : 'unavailable'}.`, { parse_mode: 'Markdown' });
  });

  // ── /admins ────────────────────────────────────────────────────────────────
  bot.onText(/\/admins$/, async (msg) => {
    if (!isAdmin(msg)) return;
    const res = await pool.query(`SELECT telegram_id, role, created_at FROM admins`);
    if (!res.rows.length) return bot.sendMessage(msg.chat.id, 'No additional admins.');
    const list = res.rows.map(r => `• ${r.telegram_id} [${r.role}]`).join('\n');
    bot.sendMessage(msg.chat.id, `*Admins:*\n\n${list}`, { parse_mode: 'Markdown' });
  });

  // ── /addadmin <id> ─────────────────────────────────────────────────────────
  bot.onText(/\/addadmin (\d+)/, async (msg, match) => {
    if (!isSuperAdmin(msg)) return bot.sendMessage(msg.chat.id, 'Super-admin only.');
    const id = match[1];
    await pool.query(`INSERT IGNORE INTO admins (telegram_id, role) VALUES (?, 'admin')`, [id]);
    adminIds.add(id);
    bot.sendMessage(msg.chat.id, `Admin *${id}* added.`, { parse_mode: 'Markdown' });
  });

  // ── /removeadmin <id> ──────────────────────────────────────────────────────
  bot.onText(/\/removeadmin (\d+)/, async (msg, match) => {
    if (!isSuperAdmin(msg)) return bot.sendMessage(msg.chat.id, 'Super-admin only.');
    const id = match[1];
    await pool.query(`DELETE FROM admins WHERE telegram_id = ?`, [id]);
    adminIds.delete(id);
    bot.sendMessage(msg.chat.id, `Admin *${id}* removed.`, { parse_mode: 'Markdown' });
  });

  // ── /users ─────────────────────────────────────────────────────────────────
  bot.onText(/\/users$/, async (msg) => {
    if (!isAdmin(msg)) return;
    const res = await pool.query(`SELECT telegram_id, username, created_at FROM users ORDER BY created_at DESC LIMIT 20`);
    if (!res.rows.length) return bot.sendMessage(msg.chat.id, 'No customers yet.');
    const list = res.rows.map(u => `• @${u.username || 'unknown'} (${u.telegram_id})`).join('\n');
    bot.sendMessage(msg.chat.id, `*Customers (last 20):*\n\n${list}`, { parse_mode: 'Markdown' });
  });

  // ── /refresh ───────────────────────────────────────────────────────────────
  bot.onText(/\/refresh$/, async (msg) => {
    if (!isAdmin(msg)) return;
    bot.sendMessage(msg.chat.id, '🔄 Refreshing Google Sheets data...');
    const { refreshAll } = require('../sheets/index');
    await refreshAll();
    bot.sendMessage(msg.chat.id, '✅ Sheets data refreshed.');
  });

  // ── Admin state machine (multi-step commands) ──────────────────────────────
  bot.on('message', async (msg) => {
    if (!isAdmin(msg) || !msg.text) return;
    const chatId = msg.chat.id;
    const adminId = msg.from.id;
    const state = adminState.get(adminId);
    if (!state) return;

  });
}

// ── Scheduled daily report ─────────────────────────────────────────────────────
function scheduleDailyReport(bot) {
  function msUntil9pm() {
    const now = new Date();
    const next9pm = new Date();
    next9pm.setHours(21, 0, 0, 0);
    if (now >= next9pm) next9pm.setDate(next9pm.getDate() + 1);
    return next9pm - now;
  }

  function scheduleNext() {
    setTimeout(async () => {
      if (ADMIN_CHAT_ID) {
        try {
          const res = await pool.query(
            `SELECT * FROM orders WHERE DATE(created_at) = CURDATE()`
          );
          const report = await generateDailyReport(res.rows);
          if (report) bot.sendMessage(ADMIN_CHAT_ID, `📊 *Daily Report*\n\n${report}`, { parse_mode: 'Markdown' }).catch(() => {});
        } catch (err) {
          console.error('[daily report] error:', err.message);
        }
      }
      scheduleNext();
    }, msUntil9pm());
  }

  scheduleNext();
}

registerAdminHandlers.loadAdmins = loadAdmins;
registerAdminHandlers.adminIds = adminIds;
registerAdminHandlers.adminState = adminState;

module.exports = registerAdminHandlers;
module.exports.loadAdmins = loadAdmins;
module.exports.adminIds = adminIds;
module.exports.adminState = adminState;
module.exports.scheduleDailyReport = scheduleDailyReport;
