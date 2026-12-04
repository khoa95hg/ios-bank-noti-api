let schemaInitialized = false;

async function ensureSchema(db) {
  if (schemaInitialized) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS transactions (
        transaction_number TEXT PRIMARY KEY,
        amount REAL NOT NULL,
        description TEXT NOT NULL,
        transaction_date TEXT NOT NULL,
        tx_type TEXT NOT NULL CHECK (tx_type IN ('IN', 'OUT')),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_created_at ON transactions(created_at DESC)`)
  ]);
  schemaInitialized = true;
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-API-Key, Authorization"
    }
  });
}

function getVietnamIsoNow() {
  const now = new Date();
  const vnTime = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return vnTime.toISOString().replace("Z", "+07:00");
}

function md5(input) {
  const bytes = new TextEncoder().encode(input);
  const words = [];
  for (let i = 0; i < bytes.length; i += 4) {
    words.push(
      (bytes[i] || 0) |
        ((bytes[i + 1] || 0) << 8) |
        ((bytes[i + 2] || 0) << 16) |
        ((bytes[i + 3] || 0) << 24)
    );
  }
  const bitLen = bytes.length * 8;
  words[bitLen >> 5] |= 0x80 << (bitLen % 32);
  words[(((bitLen + 64) >>> 9) << 4) + 14] = bitLen;

  let a = 0x67452301;
  let b = 0xefcdab89;
  let c = 0x98badcfe;
  let d = 0x10325476;

  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ];
  const k = Array.from({ length: 64 }, (_, i) =>
    Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0
  );

  const rotl = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;

  for (let i = 0; i < words.length; i += 16) {
    let aa = a;
    let bb = b;
    let cc = c;
    let dd = d;

    for (let j = 0; j < 64; j++) {
      let f, g;
      if (j < 16) {
        f = (b & c) | (~b & d);
        g = j;
      } else if (j < 32) {
        f = (d & b) | (~d & c);
        g = (5 * j + 1) % 16;
      } else if (j < 48) {
        f = b ^ c ^ d;
        g = (3 * j + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * j) % 16;
      }
      const temp = d;
      d = c;
      c = b;
      b = (b + rotl((a + f + k[j] + (words[i + g] >>> 0)) >>> 0, s[j])) >>> 0;
      a = temp;
    }

    a = (a + aa) >>> 0;
    b = (b + bb) >>> 0;
    c = (c + cc) >>> 0;
    d = (d + dd) >>> 0;
  }

  return [a, b, c, d]
    .map((n) =>
      [0, 8, 16, 24]
        .map((shift) => ((n >>> shift) & 0xff).toString(16).padStart(2, "0"))
        .join("")
    )
    .join("");
}

function isAuthorized(request, url, env) {
  const expected = (env.BANK_API_KEY || "").trim();
  if (!expected) return { ok: false, reason: "missing_api_key_config" };

  const headerKey = request.headers.get("X-API-Key") || "";
  const authHeader = request.headers.get("Authorization") || "";
  const bearerKey = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const queryKey = url.searchParams.get("key") || url.searchParams.get("api_key") || "";

  const provided = (headerKey || bearerKey || queryKey).trim();
  return provided && provided === expected
    ? { ok: true }
    : { ok: false, reason: "unauthorized" };
}

function parseAcbNotification(rawText) {
  const text = String(rawText || "").replace(/\s+/g, " ").trim();
  if (!text) return null;

  // Khop mau ACB: TK 6529871(VND) + 2,000 luc 22:19 01/12/2026. So du 74,611. GD: ...
  const amountMatch = text.match(/\(\s*VND\s*\)\s*([+-])\s*([\d.,]+)/i);
  if (!amountMatch) return null;

  const sign = amountMatch[1];
  const numericAmount = Number(amountMatch[2].replace(/[^\d]/g, ""));
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) return null;

  const type = sign === "+" ? "IN" : "OUT";

  const dateMatch = text.match(/luc\s+(\d{1,2}:\d{2})(?::(\d{2}))?\s+(\d{2}\/\d{2}\/\d{4})/i);
  const transactionDate = dateMatch
    ? `${dateMatch[3]} ${dateMatch[1].padStart(5, "0")}:${dateMatch[2] || "00"}`
    : getVietnamIsoNow();

  const gdMatch = text.match(/GD:\s*(.+)$/i);
  const description = gdMatch ? gdMatch[1].trim() : text;

  const transactionNumber = md5(`${type}|${numericAmount}|${transactionDate}|${description}`);

  return {
    transactionNumber,
    amount: numericAmount,
    description,
    transactionDate,
    type
  };
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return jsonResponse({ ok: true }, 200);
    }

    const url = new URL(request.url);
    const auth = isAuthorized(request, url, env);
    if (!auth.ok) {
      const status = auth.reason === "missing_api_key_config" ? 500 : 401;
      return jsonResponse(
        {
          time: getVietnamIsoNow(),
          codeStatus: status,
          messageStatus: auth.reason
        },
        status
      );
    }

    if (!env.DB) {
      return jsonResponse(
        {
          time: getVietnamIsoNow(),
          codeStatus: 500,
          messageStatus: "missing_db_binding"
        },
        500
      );
    }

    try {
      await ensureSchema(env.DB);

      if (url.pathname === "/api/transactions" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const rawText = body.rawText || body.text || body.notification || "";
        const parsed = parseAcbNotification(rawText);

        if (!parsed) {
          return jsonResponse(
            {
              time: getVietnamIsoNow(),
              codeStatus: 422,
              messageStatus: "unparseable_notification",
              rawText
            },
            422
          );
        }

        const transactionNumber = (body.transactionNumber || parsed.transactionNumber).trim();

        const result = await env.DB.prepare(
          `INSERT OR IGNORE INTO transactions (transaction_number, amount, description, transaction_date, tx_type)
           VALUES (?, ?, ?, ?, ?)`
        )
          .bind(
            transactionNumber,
            parsed.amount,
            parsed.description,
            parsed.transactionDate,
            parsed.type
          )
          .run();

        const inserted = (result.meta?.changes || 0) > 0;
        return jsonResponse(
          {
            time: getVietnamIsoNow(),
            codeStatus: inserted ? 201 : 200,
            messageStatus: inserted ? "created" : "duplicate_ignored",
            data: {
              transactionNumber,
              amount: parsed.amount,
              description: parsed.description,
              transactionDate: parsed.transactionDate,
              type: parsed.type
            }
          },
          inserted ? 201 : 200
        );
      }

      if (url.pathname === "/api/transactions" && request.method === "GET") {
        const rawLimit = Number(url.searchParams.get("limit") || 10);
        const limit = Number.isFinite(rawLimit)
          ? Math.min(Math.max(Math.trunc(rawLimit), 1), 200)
          : 10;
        const typeFilter = (url.searchParams.get("type") || "").toUpperCase();

        let query = `SELECT transaction_number, amount, description, transaction_date, tx_type
                     FROM transactions`;
        const params = [];

        if (typeFilter === "IN" || typeFilter === "OUT") {
          query += ` WHERE tx_type = ?`;
          params.push(typeFilter);
        }

        query += ` ORDER BY created_at DESC LIMIT ?`;
        params.push(limit);

        const { results } = await env.DB.prepare(query).bind(...params).all();

        const data = (results || []).map((row) => ({
          transactionNumber: row.transaction_number,
          amount: row.amount,
          description: row.description,
          transactionDate: row.transaction_date,
          type: row.tx_type
        }));

        return jsonResponse(
          {
            time: getVietnamIsoNow(),
            codeStatus: 200,
            messageStatus: "success",
            data
          },
          200
        );
      }

      return jsonResponse(
        {
          time: getVietnamIsoNow(),
          codeStatus: 404,
          messageStatus: "not_found"
        },
        404
      );
    } catch (err) {
      return jsonResponse(
        {
          time: getVietnamIsoNow(),
          codeStatus: 500,
          messageStatus: "internal_error",
          detail: err instanceof Error ? err.message : String(err)
        },
        500
      );
    }
  }
};
