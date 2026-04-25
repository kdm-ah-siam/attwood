// In-memory store: orderId → { adminMsgId, groupMsgId }
// Lost on restart — stale entries just mean editMessage fails silently.
const store = new Map();
module.exports = store;
