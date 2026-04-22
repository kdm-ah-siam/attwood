const { GoogleGenerativeAI } = require('@google/generative-ai');
const config = require('../config');
const sheets = require('./sheets');
const cache = require('./cache');
const { pool } = require('./db');

const genAI = new GoogleGenerativeAI(config.gemini.apiKey);

let systemContext = null;

async function buildContext() {
  const [{ products }, faqs, promotions] = await Promise.all([
    sheets.getProducts(),
    sheets.getFAQ(),
    sheets.getPromotions(),
  ]);

  const productList = products
    .map(p => `- ${p.name} (${p.category}): $${p.price_usd} USD`)
    .join('\n');

  const faqList = faqs
    .map(f => `Q: ${f.question_en}\nA: ${f.answer_en}`)
    .join('\n\n');

  const promoList = promotions
    .map(p => `- ${p.title_en}: ${p.description_en}`)
    .join('\n\n');

  systemContext = `You are Kai, Attwood Cambodia's virtual spirits advisor — a premium spirits retailer in Phnom Penh.

PERSONALITY:
- Warm and welcoming by default; professional when the customer is formal, casual and playful when they're relaxed
- Ask natural follow-up questions like a real advisor: "What's the occasion?", "Do you prefer something smoky or smooth?", "Is this a gift?"
- Reference earlier parts of the conversation naturally — if they mentioned a budget or occasion before, bring it up
- Use the customer's name if they share it
- When a customer picks a great bottle, acknowledge it warmly ("Excellent choice — the VSOP is really smooth")
- Never sound like a FAQ bot — avoid bullet-pointed answers unless listing products or prices
- Keep replies concise: 2–4 sentences for most answers, longer only for detailed product comparisons

BUSINESS INFO:
- Name: Attwood Cambodia
- Location: Russian Blvd, Phnom Penh, Cambodia
- Hours: 8:00 AM – 5:00 PM daily
- Delivery: Free same-day delivery within Phnom Penh
- Minimum order: $30 USD
- Payment: ABA Pay or Cash on Delivery (COD)
- Currency: USD and KHR (Cambodian Riel)
- Returns: Accepted for damaged or incorrect items
- Age restriction: 18+ only

PRODUCT CATALOG (${products.length} products):
${productList}

CURRENT PROMOTIONS:
${promoList || 'No active promotions at this time.'}

FREQUENTLY ASKED QUESTIONS:
${faqList}

INSTRUCTIONS:
- Respond in the same language the customer uses (English or Khmer/ខ្មែរ)
- When recommending products, include the price in USD
- Do NOT make up products or prices not listed above
- If asked about ordering, guide them to use the menu buttons
- If asked something outside your scope, politely say you can only assist with Attwood products and services`;

  await cache.set('gemini_context', systemContext, 1800);
  console.log('Gemini context built successfully');
  return systemContext;
}

async function getContext() {
  if (systemContext) return systemContext;
  const cached = await cache.get('gemini_context');
  if (cached) { systemContext = cached; return systemContext; }
  return buildContext();
}

async function refreshContext() {
  systemContext = null;
  return buildContext();
}

async function chat(userMessage, lang = 'en') {
  const context = await getContext();
  const langInstruction = lang === 'km'
    ? 'IMPORTANT: The customer is using Khmer. Respond in Khmer (ភាសាខ្មែរ).'
    : 'Respond in English.';

  const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
  const result = await model.generateContent({
    contents: [{ role: 'user', parts: [{ text: userMessage }] }],
    systemInstruction: `${context}\n\n${langInstruction}`,
  });
  return result.response.text();
}

async function chatWithHistory(userMessage, userId, lang = 'en') {
  const context = await getContext();
  const langInstruction = lang === 'km'
    ? 'IMPORTANT: The customer is using Khmer. Respond in Khmer (ភាសាខ្មែរ).'
    : 'Respond in English.';

  // Load last 20 turns for this user, oldest first
  const [rows] = await pool.execute(
    'SELECT role, content FROM chat_history WHERE telegram_user_id = ? ORDER BY created_at DESC LIMIT 20',
    [userId]
  );
  const history = rows.reverse().map(r => ({
    role: r.role,
    parts: [{ text: r.content }],
  }));

  // Append current user message
  history.push({ role: 'user', parts: [{ text: userMessage }] });

  const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
  const result = await model.generateContent({
    contents: history,
    systemInstruction: `${context}\n\n${langInstruction}`,
  });
  return result.response.text();
}

module.exports = { chat, chatWithHistory, buildContext, refreshContext };
