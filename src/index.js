async function md5Hex(text) {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest("MD5", data);
  return [...new Uint8Array(hashBuffer)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function nowIsoOffset(hours = 7) {
  const now = new Date(Date.now() + hours * 3600 * 1000);
  const iso = now.toISOString().slice(0, 19);
  const sign = hours >= 0 ? "+" : "-";
  const pad = String(Math.abs(hours)).padStart(2, "0");
  return `${iso}${sign}${pad}:00`;
}

function formatCurrentVnDateTime() {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = now.getUTCFullYear();
  const hh = String(now.getUTCHours()).padStart(2, "0");
  const min = String(now.getUTCMinutes()).padStart(2, "0");
  const ss = String(now.getUTCSeconds()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${min}:${ss}`;
}

function getApiKey(request, url) {
  const queryKey = url.searchParams.get("key") || url.searchParams.get("api_key");
  if (queryKey) return queryKey.trim();

  const xKey = request.headers.get("X-API-Key");
  if (xKey) return xKey.trim();

  const auth = request.headers.get("Authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return null;
}

function parseAcbNotification(rawText) {
  const text = String(rawText || "").replace(/\r?\n/g, " ").trim();

  const amountMatch =
    text.match(/\(\s*(?:VND|VNĐ)\s*\)\s*([+-])\s*([\d.,]+)/i) ||
    text.match(/([+-])\s*([\d.,]+)\s*(?:VND|VNĐ|đ|d)?\b/i);

  if (!amountMatch) return null;

  const type = amountMatch[1] === "+" ? "IN" : "OUT";
  const amount = Number(amountMatch[2].replace(/[.,]/g, ""));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  let transactionDate = "";
  const timeFirst = text.match(/(\d{1,2}:\d{2}(?::\d{2})?)\s*(?:ngay\s*)?(\d{2}\/\d{2}\/\d{4})/i);
  const dateFirst = text.match(/(\d{2}\/\d{2}\/\d{4})\s*(\d{1,2}:\d{2}(?::\d{2})?)/);

  if (timeFirst) {
    const t = timeFirst[1].length === 5 ? `${timeFirst[1]}:00` : timeFirst[1];
    transactionDate = `${timeFirst[2]} ${t}`;
  } else if (dateFirst) {
    const t = dateFirst[2].length === 5 ? `${dateFirst[2]}:00` : dateFirst[2];
    transactionDate = `${dateFirst[1]} ${t}`;
  } else {
    transactionDate = formatCurrentVnDateTime();
  }

  let description = "";
  const descMatch = text.match(/\b(?:GD|ND|Noi dung|Nội dung)\s*:\s*(.+)$/i);
  if (descMatch) {
    description = descMatch[1].trim();
  } else {
    const afterBalance = text.replace(/^.*?(?:So du|Số dư)[^.]*\.\s*/i, "").trim();
    description = afterBalance && afterBalance !== text ? afterBalance : text;
  }

  return { amount, description, transactionDate, type };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const apiKey = getApiKey(request, url);

    if (!env.BANK_API_KEY || apiKey !== env.BANK_API_KEY) {
      return Response.json(
        { codeStatus: 401, messageStatus: "unauthorized" },
        { status: 401 }
      );
    }

    if (url.pathname === "/api/transactions" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return Response.json(
          { codeStatus: 400, messageStatus: "invalid_json" },
          { status: 400 }
        );
      }

      let amount, description, transactionDate, type;

      if (body.rawText !== undefined) {
        const parsed = parseAcbNotification(body.rawText);
        if (!parsed) {
          return Response.json(
            {
              codeStatus: 422,
              messageStatus: "unparseable_notification",
              rawText: String(body.rawText),
            },
            { status: 422 }
          );
        }
        ({ amount, description, transactionDate, type } = parsed);
      } else {
        amount = Number(body.amount);
        description = String(body.description || "").trim();
        transactionDate = String(body.transactionDate || "").trim();
        type = String(body.type || "").toUpperCase();
      }

      if (
        !Number.isFinite(amount) ||
        amount <= 0 ||
        !description ||
        !transactionDate ||
        !["IN", "OUT"].includes(type)
      ) {
        return Response.json(
          { codeStatus: 400, messageStatus: "invalid_payload" },
          { status: 400 }
        );
      }

      const txNumber =
        body.transactionNumber ||
        (await md5Hex(`${amount}|${description}|${transactionDate}|${type}`));

      const createdAt = nowIsoOffset(7);

      const res = await env.DB.prepare(
        `INSERT OR IGNORE INTO transactions
         (transaction_number, amount, description, transaction_date, tx_type, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
        .bind(txNumber, Math.round(amount), description, transactionDate, type, createdAt)
        .run();

      const inserted = (res.meta?.changes || 0) > 0;
      return Response.json(
        {
          codeStatus: inserted ? 201 : 200,
          messageStatus: inserted ? "created" : "duplicate_ignored",
          transactionNumber: txNumber,
          parsed: { amount, description, transactionDate, type },
        },
        { status: inserted ? 201 : 200 }
      );
    }

    if (url.pathname === "/api/transactions" && request.method === "GET") {
      const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 10), 1), 200);
      const typeFilter = url.searchParams.get("type")?.toUpperCase();

      let stmt;
      if (typeFilter === "IN" || typeFilter === "OUT") {
        stmt = env.DB.prepare(
          `SELECT transaction_number, amount, description, transaction_date, tx_type
           FROM transactions
           WHERE tx_type = ?
           ORDER BY created_at DESC
           LIMIT ?`
        ).bind(typeFilter, limit);
      } else {
        stmt = env.DB.prepare(
          `SELECT transaction_number, amount, description, transaction_date, tx_type
           FROM transactions
           ORDER BY created_at DESC
           LIMIT ?`
        ).bind(limit);
      }

      const { results } = await stmt.all();
      const data = (results || []).map((r) => ({
        transactionNumber: r.transaction_number,
        amount: r.amount,
        description: r.description,
        transactionDate: r.transaction_date,
        type: r.tx_type,
      }));

      return Response.json({
        time: nowIsoOffset(7),
        codeStatus: 200,
        messageStatus: "success",
        data,
      });
    }

    return Response.json({ codeStatus: 404, messageStatus: "not_found" }, { status: 404 });
  },
};
