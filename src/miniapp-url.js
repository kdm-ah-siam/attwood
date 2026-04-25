const { MINI_APP_URL } = require('./config');

const MINI_APP_BUILD = Date.now().toString();

function getVersionedMiniAppUrl() {
  if (!MINI_APP_URL) return null;
  const sep = MINI_APP_URL.includes('?') ? '&' : '?';
  return `${MINI_APP_URL}${sep}v=${MINI_APP_BUILD}`;
}

module.exports = { MINI_APP_BUILD, getVersionedMiniAppUrl };
