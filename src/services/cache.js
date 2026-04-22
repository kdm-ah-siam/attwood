const Memcached = require('memjs');
const config = require('../config');

const client = Memcached.Client.create(config.memcached.url);

const CACHE_TTL = 3600; // 1 hour default

async function get(key) {
  return new Promise((resolve) => {
    client.get(key, (err, val) => {
      if (err || !val) return resolve(null);
      try {
        resolve(JSON.parse(val.toString()));
      } catch {
        resolve(null);
      }
    });
  });
}

async function set(key, value, ttl = CACHE_TTL) {
  return new Promise((resolve) => {
    client.set(key, JSON.stringify(value), { expires: ttl }, (err) => {
      resolve(!err);
    });
  });
}

async function del(key) {
  return new Promise((resolve) => {
    client.delete(key, () => resolve());
  });
}

async function flush() {
  return new Promise((resolve) => {
    client.flush(() => resolve());
  });
}

module.exports = { get, set, del, flush };
