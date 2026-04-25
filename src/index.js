require('dotenv').config();
const bot = require('./bot/index');
const { startApiServer } = require('./api/index');
const { getProducts, getFAQ, getPromotions } = require('./sheets/index');

startApiServer();

// Pre-warm sheets cache on startup
(async () => {
  try {
    const [products, faqs, promos] = await Promise.all([
      getProducts(), getFAQ(), getPromotions(),
    ]);
    console.log(`[startup] Sheets warmed — products: ${products.length}, faqs: ${faqs.length}, promos: ${promos.length}`);
    if (products.length === 0) {
      console.warn('[startup] WARNING: Products sheet returned 0 items. Check GOOGLE_SHEET_ID and GIDs in src/sheets/index.js');
    }
  } catch (err) {
    console.error('[startup] Failed to warm sheets cache:', err.message);
  }
})();
