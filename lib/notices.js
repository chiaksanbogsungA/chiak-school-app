const cheerio = require("cheerio");

const SCHOOL_ORIGIN = "https://chiak.gwe.hs.kr";

function parseNotices(html, limit = 5) {
  const $ = cheerio.load(html);
  const notices = [];
  const seen = new Set();

  $("table tbody tr, .board_list tr, .board-list tr").each((_, row) => {
    if (notices.length >= limit) return false;
    const link = $(row).find('a[href*="view.do"]').first();
    const title = link.text().replace(/\s+/g, " ").trim();
    const href = link.attr("href");
    if (!title || !href) return;

    let url;
    try {
      url = new URL(href, SCHOOL_ORIGIN);
    } catch {
      return;
    }
    if (url.origin !== SCHOOL_ORIGIN || seen.has(url.href)) return;

    const dateMatch = $(row).text().match(/\b\d{4}[./-]\d{1,2}[./-]\d{1,2}\b/);
    if (!dateMatch) return;
    const date = dateMatch[0].replace(/[./]/g, "-");
    seen.add(url.href);
    notices.push({ title, date, url: url.href });
  });

  return notices;
}

module.exports = { parseNotices, SCHOOL_ORIGIN };
