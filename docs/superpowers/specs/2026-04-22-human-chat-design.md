# Human-Like Chat — Design Spec

**Date:** 2026-04-22  
**Status:** Approved

---

## Goal

Make the bot's free-text chat feel like talking to a real human — warm, conversational, remembers past exchanges across sessions, and adapts tone to the customer.

---

## Architecture

Two targeted changes to the existing codebase:

1. **MySQL** — add a `chat_history` table to persist every conversation turn per user.
2. **`src/services/gemini.js`** — add `chatWithHistory(userMessage, userId, lang)` that loads the last 20 messages for the user, passes them as a Gemini multi-turn conversation, and returns the reply.
3. **`src/handlers/freetext.js`** — after each exchange, save the user message and bot reply to `chat_history`.
4. **System prompt in `gemini.js`** — give the bot a name ("Kai"), a defined personality, and instructions to adapt tone.

No new dependencies. No changes to any other handler.

---

## Database

### New table: `chat_history`

```sql
CREATE TABLE chat_history (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  telegram_user_id BIGINT NOT NULL,
  role          ENUM('user','model') NOT NULL,
  content       TEXT NOT NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_time (telegram_user_id, created_at)
);
```

- One row per conversation turn (user message OR bot reply).
- Indexed on `(telegram_user_id, created_at)` for fast per-user history fetch.
- No TTL / expiry — history persists indefinitely (can be pruned manually if needed).

### Query pattern

```sql
-- Fetch last 20 turns for a user (oldest first for Gemini ordering)
SELECT role, content FROM chat_history
WHERE telegram_user_id = ?
ORDER BY created_at DESC
LIMIT 20;
-- Then reverse in JS before passing to Gemini
```

---

## Gemini Changes

### Personality — "Kai"

The system prompt is updated to define a persona:

```
You are Kai, the virtual spirits advisor for Attwood Cambodia — a premium spirits retailer in Phnom Penh.

PERSONALITY:
- Warm and welcoming by default, professional when the customer is formal
- If the customer is casual or friendly, match their energy — light humour, banter, personal touches
- Ask natural follow-up questions like a real advisor: "What's the occasion?", "Do you prefer something smoky or smooth?", "Is this a gift?"
- Remember what the customer has told you earlier in the conversation and reference it naturally
- Never sound like a FAQ bot — avoid bullet-pointed answers unless listing products/prices
- Use the customer's name if they share it
- Celebrate good taste: when a customer picks a great bottle, acknowledge it warmly

[rest of business info + product catalog unchanged]
```

### New function: `chatWithHistory(userMessage, userId, lang)`

```js
async function chatWithHistory(userMessage, userId, lang = 'en') {
  const context = await getContext();
  const langInstruction = lang === 'km'
    ? 'IMPORTANT: The customer is using Khmer. Respond in Khmer (ភាសាខ្មែរ).'
    : 'Respond in English.';

  // Load last 20 turns from MySQL, oldest first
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
```

The existing `chat()` function remains untouched (used by `/refresh` context builds).

---

## Freetext Handler Changes

`src/handlers/freetext.js` — after receiving Gemini's reply, save both turns:

```js
await pool.execute(
  'INSERT INTO chat_history (telegram_user_id, role, content) VALUES (?, ?, ?)',
  [ctx.from.id, 'user', ctx.message.text]
);
await pool.execute(
  'INSERT INTO chat_history (telegram_user_id, role, content) VALUES (?, ?, ?)',
  [ctx.from.id, 'model', response]
);
```

Requires importing `pool` from `../services/db`.

---

## Files Modified

| File | Change |
|------|--------|
| `src/db/schema.sql` | Add `chat_history` table |
| `src/services/gemini.js` | Add `chatWithHistory()`, update system prompt personality |
| `src/handlers/freetext.js` | Call `chatWithHistory()` instead of `chat()`, save turns to DB |

---

## Out of Scope

- Conversation summarisation (can be added later if histories grow large)
- Admin ability to view/clear chat history
- Proactive follow-ups from the bot
- Voice / sticker responses
