require('dotenv').config();

module.exports = {
  bot: {
    token: process.env.BOT_TOKEN,
    staffGroupId: process.env.STAFF_GROUP_ID,
  },
  miniAppUrl: process.env.MINI_APP_URL || '',
  gemini: {
    apiKey: process.env.GEMINI_API_KEY,
  },
  mysql: {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: parseInt(process.env.MYSQL_PORT || '3306'),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASS || '',
    database: process.env.MYSQL_DB || 'attwood_bot',
  },
  memcached: {
    url: process.env.MEMCACHED_URL || 'localhost:11211',
  },
  business: {
    name: 'Attwood Cambodia',
    nameKm: 'អាតវូដ កម្ពុជា',
    hours: '8:00 AM – 5:00 PM',
    location: 'Attwood Showroom, Russian Blvd, Phnom Penh',
    phone: '',
    delivery: 'Free same-day delivery in Phnom Penh',
    minOrder: 30,
    payment: ['ABA Pay', 'COD'],
    currency: ['USD', 'KHR'],
  },
};
