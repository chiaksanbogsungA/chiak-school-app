const { parseNotices, SCHOOL_ORIGIN } = require("../lib/notices");

const BOARD_URL = `${SCHOOL_ORIGIN}/boardCnts/list.do?boardID=17326&m=0201&s=chiak`;
const CACHE_MS = 60 * 60 * 1000;

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "허용되지 않은 요청입니다." });
  }

  const cached = globalThis.chiakNoticesCache;
  if (cached && cached.expiresAt > Date.now()) {
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=3600");
    return res.status(200).json({ notices: cached.notices });
  }

  try {
    const response = await fetch(BOARD_URL, {
      headers: { "User-Agent": "ChiakSchoolApp/1.0 (school notices)" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`학교 홈페이지 응답 오류 (${response.status})`);
    const notices = parseNotices(await response.text());
    if (notices.length === 0) throw new Error("공지사항 목록을 읽지 못했습니다.");

    globalThis.chiakNoticesCache = { notices, expiresAt: Date.now() + CACHE_MS };
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=3600");
    return res.status(200).json({ notices });
  } catch (error) {
    console.error("학교 공지 수집 실패:", error);
    if (cached?.notices?.length) {
      res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
      return res.status(200).json({ notices: cached.notices, stale: true });
    }
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: "학교 공지를 불러오지 못했습니다." });
  }
};
