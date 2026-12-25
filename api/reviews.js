const { createHash, randomBytes } = require("node:crypto");
const { getDatabase } = require("../lib/mongo");
const { getKstDate, validateReview } = require("../lib/review-utils");

const DEVICE_COOKIE = "chiak_device";
const RATE_LIMIT_MS = 10 * 60 * 1000;

function getCookie(req, name) {
  const cookies = req.headers.cookie || "";
  const value = cookies.split(";").map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`));
  return value ? decodeURIComponent(value.slice(name.length + 1)) : "";
}

function ensureDeviceCookie(req, res) {
  let token = getCookie(req, DEVICE_COOKIE);
  if (!/^[a-f0-9]{64}$/.test(token)) {
    token = randomBytes(32).toString("hex");
    res.setHeader("Set-Cookie", `${DEVICE_COOKIE}=${token}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Strict; Secure`);
  }
  return createHash("sha256").update(token).digest("hex");
}

function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

function parseBody(body) {
  if (body && typeof body === "object") return body;
  if (typeof body === "string" && body.length <= 2048) return JSON.parse(body);
  return null;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const deviceHash = ensureDeviceCookie(req, res);

  if (req.method === "GET") {
    try {
      const database = await getDatabase();
      const reviews = await database.collection("meal_reviews")
        .find({ date: getKstDate() }, { projection: { _id: 0, rating: 1, text: 1, createdAt: 1 } })
        .sort({ createdAt: -1 })
        .limit(100)
        .toArray();
      return res.status(200).json({ reviews });
    } catch (error) {
      console.error("급식 한줄평 조회 실패:", error);
      return res.status(503).json({ error: "한줄평 저장소에 연결할 수 없습니다." });
    }
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "허용되지 않은 요청입니다." });
  }
  if (!isSameOrigin(req)) return res.status(403).json({ error: "허용되지 않은 요청입니다." });
  if (Number(req.headers["content-length"]) > 2048) {
    return res.status(413).json({ error: "요청 내용이 너무 큽니다." });
  }

  let body;
  try {
    body = parseBody(req.body);
  } catch {
    return res.status(400).json({ error: "요청 내용을 확인해 주세요." });
  }
  const validationError = validateReview(body?.rating, body?.text);
  if (validationError) return res.status(400).json({ error: validationError });

  try {
    const database = await getDatabase();
    const reviews = database.collection("meal_reviews");
    const rateLimits = database.collection("meal_review_rate_limits");
    await Promise.all([
      reviews.createIndex({ date: 1, createdAt: -1 }),
      rateLimits.createIndex({ deviceHash: 1 }, { unique: true }),
      rateLimits.createIndex({ updatedAt: 1 }, { expireAfterSeconds: 7776000 }),
    ]);

    const now = new Date();
    const cutoff = new Date(now.getTime() - RATE_LIMIT_MS);
    const rateFilter = {
      deviceHash,
      $or: [{ lastPostedAt: { $lte: cutoff } }, { lastPostedAt: { $exists: false } }],
    };
    const updated = await rateLimits.updateOne(rateFilter, {
      $set: { lastPostedAt: now, updatedAt: now },
    });
    if (updated.matchedCount === 0) {
      const existing = await rateLimits.findOne({ deviceHash }, { projection: { _id: 1 } });
      if (existing) return res.status(429).json({ error: "같은 기기에서는 10분에 한 번만 작성할 수 있어요." });
      try {
        await rateLimits.insertOne({ deviceHash, lastPostedAt: now, updatedAt: now });
      } catch (error) {
        if (error.code === 11000) {
          return res.status(429).json({ error: "같은 기기에서는 10분에 한 번만 작성할 수 있어요." });
        }
        throw error;
      }
    }

    await reviews.insertOne({
      date: getKstDate(),
      rating: body.rating,
      text: body.text.trim(),
      createdAt: now,
    });
    return res.status(201).json({ ok: true });
  } catch (error) {
    console.error("급식 한줄평 등록 실패:", error);
    return res.status(503).json({ error: "한줄평을 등록하지 못했습니다. 잠시 후 다시 시도해 주세요." });
  }
};
