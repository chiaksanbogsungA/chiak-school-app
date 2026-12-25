const cheerio = require("cheerio");
const { getKstDate } = require("../lib/review-utils");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "허용되지 않은 요청입니다." });
  }

  const date = typeof req.query?.date === "string" ? req.query.date : getKstDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date !== getKstDate()) {
    return res.status(400).json({ error: "오늘 날짜의 급식만 조회할 수 있습니다." });
  }
  if (!process.env.NEIS_API_KEY) {
    return res.status(503).json({ error: "NEIS_API_KEY 환경변수가 설정되지 않았습니다." });
  }

  try {
    const url = new URL("https://open.neis.go.kr/hub/mealServiceDietInfo");
    url.search = new URLSearchParams({
      KEY: process.env.NEIS_API_KEY,
      Type: "json",
      pIndex: "1",
      pSize: "10",
      ATPT_OFCDC_SC_CODE: "K10",
      SD_SCHUL_CODE: "7801191",
      MLSV_YMD: date.replaceAll("-", ""),
    }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`NEIS 급식 응답 오류 (${response.status})`);
    const result = await response.json();
    const rows = result.mealServiceDietInfo?.find((entry) => Array.isArray(entry.row))?.row || [];
    const lunch = rows.find((row) => row.MMEAL_SC_NM === "중식") || rows[0];
    if (!lunch?.DDISH_NM) {
      res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=300");
      return res.status(200).json({ date, menu: [] });
    }

    const $ = cheerio.load(`<div class="menu">${lunch.DDISH_NM}</div>`);
    $(".menu br").replaceWith("\n");
    const menu = $(".menu").text().split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=300");
    return res.status(200).json({ date, menu });
  } catch (error) {
    console.error("오늘의 급식 조회 실패:", error);
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: "급식 정보를 불러오지 못했습니다." });
  }
};
