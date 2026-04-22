require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });
const axios = require('axios');
const { pool, query } = require('../services/db');

const SHEET_ID = '1PwTDuVsfvSPtp69L0qaPMfz1sLErpunYYmF2Lz6b9b0';

async function fetchSheet(gid) {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${gid}`;
  const response = await axios.get(url, { maxRedirects: 5 });
  return parseCSV(response.data);
}

function parseCSV(text) {
  const lines = text.trim().split('\n');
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

// Category name normalization
const CATEGORY_MAP = {
  'Cognac': { en: 'Cognac', km: 'កញ្ញាក់' },
  'Single Malt Whisky': { en: 'Single Malt Whisky', km: 'វីស្គី Single Malt' },
  'Blended Scotch Whisky': { en: 'Blended Scotch Whisky', km: 'វីស្គី Blended Scotch' },
  'Champagne': { en: 'Champagne', km: 'ស្រាបាល' },
  'Wine': { en: 'Wine', km: 'ស្រាទំពាំងបាយជូរ' },
  'Sparkling Wine': { en: 'Sparkling Wine', km: 'ស្រាប្រភេទ Sparkling' },
  'White Wine': { en: 'White Wine', km: 'ស្រាស' },
  'Tequila': { en: 'Tequila', km: 'តេគីឡា' },
  'Rum': { en: 'Rum', km: 'រ៉ូម' },
  'Vodka': { en: 'Vodka', km: 'វ៉ូដាកា' },
  'White Spirit': { en: 'White Spirit', km: 'ស្រាស White Spirit' },
  'Beer': { en: 'Beer', km: 'ស្រាបៀរ' },
  'Drinking Water': { en: 'Drinking Water', km: 'ទឹកផឹក' },
};

async function seedCategories() {
  console.log('Seeding categories...');
  await query('DELETE FROM order_items');
  await query('DELETE FROM orders');
  await query('DELETE FROM products');
  await query('DELETE FROM categories');

  const categories = {};
  for (const [key, val] of Object.entries(CATEGORY_MAP)) {
    const [result] = await pool.execute(
      'INSERT INTO categories (name_en, name_km, sort_order) VALUES (?, ?, ?)',
      [val.en, val.km, Object.keys(CATEGORY_MAP).indexOf(key)]
    );
    categories[key] = result.insertId;
  }
  console.log(`  Inserted ${Object.keys(categories).length} categories`);
  return categories;
}

async function seedProducts(categories) {
  console.log('Fetching products from Google Sheets...');
  const rows = await fetchSheet('225666453');
  console.log(`  Found ${rows.length} product rows`);

  let inserted = 0;
  for (const row of rows) {
    // Try to match category
    const catKey = Object.keys(CATEGORY_MAP).find(k =>
      (row['Category'] || row['category'] || '').toLowerCase().includes(k.toLowerCase())
    ) || 'Cognac';
    const categoryId = categories[catKey] || categories['Cognac'];

    const priceRaw = (row['Price (USD)'] || row['Price'] || row['price'] || '0').replace(/[^0-9.]/g, '');
    const price = parseFloat(priceRaw) || 0;
    const name = row['Product Name'] || row['Name'] || row['name'] || '';

    if (!name || price === 0) continue;

    await pool.execute(
      `INSERT INTO products (category_id, name_en, name_km, description_en, description_km, price_usd, in_stock)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [categoryId, name, name, row['Description'] || '', row['Description'] || '', price]
    );
    inserted++;
  }
  console.log(`  Inserted ${inserted} products`);
}

async function seedFAQ() {
  console.log('Seeding FAQ...');
  await query('DELETE FROM faq');

  const faqs = [
    {
      question_en: 'What are your business hours?',
      question_km: 'ម៉ោងធ្វើការរបស់អ្នកគឺប៉ុន្មាន?',
      answer_en: 'We are open from 8:00 AM to 5:00 PM daily.',
      answer_km: 'យើងបើកពីម៉ោង ៨ព្រឹក ដល់ ៥ល្ងាច រៀងរាល់ថ្ងៃ។',
      keywords: 'hours, open, business hours, schedule',
      category: 'Operations',
    },
    {
      question_en: 'Where is your showroom located?',
      question_km: 'តូបបង្ហាញទំនិញរបស់អ្នកនៅឯណា?',
      answer_en: 'Our showroom is located on Russian Blvd, Phnom Penh.',
      answer_km: 'តូបបង្ហាញទំនិញរបស់យើងស្ថិតនៅលើបូ៊ុលវ៉ារ់រុស្ស៊ី រាជធានីភ្នំពេញ។',
      keywords: 'location, showroom, address, where',
      category: 'Location',
    },
    {
      question_en: 'Do you deliver?',
      question_km: 'តើអ្នកដឹកជញ្ជូនទេ?',
      answer_en: 'Yes! We offer free same-day delivery within Phnom Penh.',
      answer_km: 'បាទ/ចាស! យើងផ្តល់សេវាដឹកជញ្ជូនដោយឥតគិតថ្លៃក្នុងថ្ងៃតែមួយ នៅក្នុងរាជធានីភ្នំពេញ។',
      keywords: 'delivery, shipping, deliver, free delivery',
      category: 'Logistics',
    },
    {
      question_en: 'What are the accepted payment methods?',
      question_km: 'វិធីបង់ប្រាក់អ្វីខ្លះដែលអ្នកទទួល?',
      answer_en: 'We accept ABA Pay and Cash on Delivery (COD).',
      answer_km: 'យើងទទួលការទូទាត់តាម ABA Pay និង សាច់ប្រាក់នៅពេលដឹកជញ្ជូន (COD)។',
      keywords: 'payment, pay, ABA, COD, cash',
      category: 'Payment',
    },
    {
      question_en: 'What is the minimum order amount?',
      question_km: 'តម្លៃបញ្ជាទិញអប្បបរមាគឺប៉ុន្មាន?',
      answer_en: 'The minimum order amount is $30 USD.',
      answer_km: 'ចំនួនបញ្ជាទិញអប្បបរមាគឺ ៣០ ដុល្លារ អាមេរិក។',
      keywords: 'minimum, min order, minimum order',
      category: 'Policy',
    },
    {
      question_en: 'Do you accept returns or refunds?',
      question_km: 'តើអ្នកទទួលការបង្វិលមកវិញ ឬការសងប្រាក់វិញទេ?',
      answer_en: 'Yes, we accept returns for damaged or incorrect items.',
      answer_km: 'បាទ/ចាស យើងទទួលការបង្វិលមកវិញសម្រាប់ទំនិញខូច ឬទំនិញខុស។',
      keywords: 'return, refund, damaged, wrong item',
      category: 'Policy',
    },
    {
      question_en: 'Do you have promotions?',
      question_km: 'តើអ្នកមានការផ្សព្វផ្សាយទេ?',
      answer_en: 'Yes! We regularly run promotions including wedding packages and seasonal campaigns. Check the Promotions section in the menu.',
      answer_km: 'បាទ/ចាស! យើងដំណើរការការផ្សព្វផ្សាយជាប្រចាំ រួមមានកញ្ចប់ការតែងការ និងយុទ្ធនាការតាមរដូវ។ ពិនិត្យផ្នែកការផ្សព្វផ្សាយក្នុងម៉ឺនុយ។',
      keywords: 'promotions, deals, discounts, campaigns, offers',
      category: 'Marketing',
    },
    {
      question_en: 'Is there age verification required?',
      question_km: 'តើចាំបាច់ត្រូវផ្ទៀងផ្ទាត់អាយុទេ?',
      answer_en: 'Yes, you must be 18 or older to purchase alcohol. Age verification is required.',
      answer_km: 'បាទ/ចាស អ្នកត្រូវតែមានអាយុ ១៨ ឆ្នាំ ឬច្រើនជាងនេះ ដើម្បីទិញស្រា។ ការផ្ទៀងផ្ទាត់អាយុគឺចាំបាច់។',
      keywords: 'age, 18, verification, legal',
      category: 'Compliance',
    },
  ];

  for (const faq of faqs) {
    await pool.execute(
      'INSERT INTO faq (question_en, question_km, answer_en, answer_km, keywords, category) VALUES (?, ?, ?, ?, ?, ?)',
      [faq.question_en, faq.question_km, faq.answer_en, faq.answer_km, faq.keywords, faq.category]
    );
  }
  console.log(`  Inserted ${faqs.length} FAQ entries`);
}

async function seedPromotions() {
  console.log('Fetching promotions from Google Sheets...');
  await query('DELETE FROM promotions');

  const promotions = [
    {
      title_en: 'Don Julio 5+2 Offer',
      title_km: 'លក់ Don Julio 5+2',
      description_en: 'Buy 5 bottles of Don Julio (any variant: Blanco, Reposado, or Añejo) and get 2 bottles FREE!',
      description_km: 'ទិញដប Don Julio ចំនួន ៥ (ជ្រើសរើសប្រភេទណាក៏បាន: Blanco, Reposado, ឬ Añejo) ហើយទទួលបាន ២ ដប ដោយឥតគិតថ្លៃ!',
      terms: 'While stocks last. Cannot be combined with other promotions.',
      active: 1,
    },
    {
      title_en: 'KNY Hamper Promotion',
      title_km: 'ការផ្សព្វផ្សាយ KNY Hamper',
      description_en: 'Celebrate Khmer New Year with our exclusive hamper sets!\n• Set A: $68.99\n• Set B: $98.99\n• Set C: $128.99\n• Set D: $188.99\n• Set E: $248.99',
      description_km: 'អបអរសាទរឆ្នាំថ្មីខ្មែរជាមួយកញ្ចប់ Hamperពិសេសរបស់យើង!\n• ឈុត A: ៦៨.៩៩ ដុល្លារ\n• ឈុត B: ៩៨.៩៩ ដុល្លារ\n• ឈុត C: ១២៨.៩៩ ដុល្លារ\n• ឈុត D: ១៨៨.៩៩ ដុល្លារ\n• ឈុត E: ២៤៨.៩៩ ដុល្លារ',
      terms: 'Limited stock. Available until stocks last.',
      active: 1,
    },
    {
      title_en: 'Johnnie Walker Wedding Program',
      title_km: 'កម្មវិធីកំប្លែង Johnnie Walker',
      description_en: 'Planning a wedding? Ask us about our exclusive Johnnie Walker wedding packages with special bulk pricing and free goods included.',
      description_km: 'កំពុងរៀបការ? សួរយើងអំពីកញ្ចប់ការរៀបការ Johnnie Walker ពិសេសរបស់យើង ដែលមានតម្លៃជំនួញពិសេស និងទំនិញឥតគិតថ្លៃ។',
      terms: 'Minimum order applies. Contact us for full details.',
      active: 1,
    },
    {
      title_en: 'Hennessy Wedding Program',
      title_km: 'កម្មវិធីកំប្លែង Hennessy',
      description_en: 'Make your wedding unforgettable with our Hennessy Wedding Program. Special pricing and introducer incentives available.',
      description_km: 'ធ្វើឱ្យពិធីរៀបការរបស់អ្នកមានន័យ ជាមួយ Hennessy Wedding Program របស់យើង។ មានការផ្តល់តម្លៃពិសេស និងប្រាក់រង្វាន់សម្រាប់អ្នកណែនាំ។',
      terms: 'Minimum order applies. Contact us for full details.',
      active: 1,
    },
  ];

  for (const promo of promotions) {
    await pool.execute(
      'INSERT INTO promotions (title_en, title_km, description_en, description_km, terms, active) VALUES (?, ?, ?, ?, ?, ?)',
      [promo.title_en, promo.title_km, promo.description_en, promo.description_km, promo.terms, promo.active]
    );
  }
  console.log(`  Inserted ${promotions.length} promotions`);
}

async function run() {
  try {
    console.log('Starting database seed...\n');
    const categories = await seedCategories();
    await seedProducts(categories);
    await seedFAQ();
    await seedPromotions();
    console.log('\nSeed completed successfully!');
  } catch (err) {
    console.error('Seed error:', err);
  } finally {
    await pool.end();
  }
}

run();
