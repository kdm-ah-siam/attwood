const axios = require('axios');
const cache = require('./cache');

const SHEET_ID = '1PwTDuVsfvSPtp69L0qaPMfz1sLErpunYYmF2Lz6b9b0';
const CACHE_TTL = 1800; // 30 minutes

const GIDS = {
  products: '225666453',
  faq: '1245277038',
  promotions: '282532107',
};

async function fetchCSV(gid) {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${gid}`;
  const response = await axios.get(url, { maxRedirects: 5 });
  return parseCSV(response.data);
}

function parseCSV(text) {
  const lines = text.trim().split('\n');
  if (lines.length < 2) return [];
  const headers = parseCSVLine(lines[0]);
  return lines.slice(1).map(line => {
    const values = parseCSVLine(line);
    const row = {};
    headers.forEach((h, i) => { row[h.trim()] = (values[i] || '').trim(); });
    return row;
  }).filter(row => Object.values(row).some(v => v));
}

function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') {
      inQuotes = !inQuotes;
    } else if (line[i] === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += line[i];
    }
  }
  result.push(current);
  return result;
}

async function getProducts() {
  const cached = await cache.get('sheet_products');
  if (cached) return cached;

  const rows = await fetchCSV(GIDS.products);

  // Normalise rows — handle varying column names from the sheet
  const products = rows
    .map((r, i) => {
      const name = r['Product Name'] || r['Name'] || r['name'] || '';
      const category = r['Category'] || r['category'] || 'Other';
      const priceRaw = (r['Price (USD)'] || r['Price'] || r['price'] || '0').replace(/[^0-9.]/g, '');
      const price = parseFloat(priceRaw) || 0;
      const description = r['Description'] || r['description'] || '';
      const inStock = (r['In Stock'] || r['in_stock'] || 'yes').toLowerCase() !== 'no';
      if (!name || price === 0) return null;
      return { id: i + 1, name, category, price_usd: price, description, in_stock: inStock };
    })
    .filter(Boolean);

  // Group by category
  const categories = [...new Set(products.map(p => p.category))].map((name, i) => ({
    id: i + 1,
    name,
  }));

  // Attach category_id to each product
  products.forEach(p => {
    const cat = categories.find(c => c.name === p.category);
    p.category_id = cat ? cat.id : 1;
  });

  const data = { products, categories };
  await cache.set('sheet_products', data, CACHE_TTL);
  return data;
}

async function getFAQ() {
  const cached = await cache.get('sheet_faq');
  if (cached) return cached;

  const rows = await fetchCSV(GIDS.faq);

  const faqs = rows.map((r, i) => ({
    id: i + 1,
    question_en: r['Question'] || r['question_en'] || r['Question (EN)'] || '',
    question_km: r['Question (KH)'] || r['question_km'] || r['Question (KM)'] || r['Question'] || '',
    answer_en: r['Answer'] || r['answer_en'] || r['Answer (EN)'] || '',
    answer_km: r['Answer (KH)'] || r['answer_km'] || r['Answer (KM)'] || r['Answer'] || '',
    keywords: r['Keywords'] || r['keywords'] || '',
    category: r['Category'] || r['category'] || 'General',
  })).filter(f => f.question_en && f.answer_en);

  await cache.set('sheet_faq', faqs, CACHE_TTL);
  return faqs;
}

async function getPromotions() {
  const cached = await cache.get('sheet_promotions');
  if (cached) return cached;

  const rows = await fetchCSV(GIDS.promotions);

  const promos = rows.map((r, i) => ({
    id: i + 1,
    title_en: r['Title'] || r['title_en'] || r['Promotion'] || r['Name'] || '',
    title_km: r['Title (KH)'] || r['title_km'] || r['Title'] || '',
    description_en: r['Description'] || r['description_en'] || r['Details'] || '',
    description_km: r['Description (KH)'] || r['description_km'] || r['Description'] || '',
    terms: r['Terms'] || r['terms'] || r['T&C'] || '',
    active: (r['Active'] || r['active'] || 'yes').toLowerCase() !== 'no',
  })).filter(p => p.title_en && p.active);

  await cache.set('sheet_promotions', promos, CACHE_TTL);
  return promos;
}

async function refreshAll() {
  await cache.del('sheet_products');
  await cache.del('sheet_faq');
  await cache.del('sheet_promotions');
  await cache.del('gemini_context');
  const [productData, faqs, promos] = await Promise.all([getProducts(), getFAQ(), getPromotions()]);
  console.log(`Refreshed: ${productData.products.length} products, ${faqs.length} FAQs, ${promos.length} promotions`);
  return { productData, faqs, promos };
}

module.exports = { getProducts, getFAQ, getPromotions, refreshAll };
