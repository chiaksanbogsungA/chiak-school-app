const test = require("node:test");
const assert = require("node:assert/strict");
const mealPlan = require("../data/2026-12-meals.json");
const { getKstDate } = require("../lib/date-utils");
const { parseNotices } = require("../lib/notices");
const noticesHandler = require("../api/notices");

function mockResponse() {
  return {
    headers: {},
    statusCode: 200,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("December meal plan preserves published dates, menus, and nutrition values", () => {
  assert.equal(mealPlan.length, 18);
  const dates = new Set();
  for (const entry of mealPlan) {
    assert.match(entry.date, /^2026-12-\d{2}$/);
    assert.equal(dates.has(entry.date), false);
    dates.add(entry.date);
    const day = Number(entry.date.slice(-2));
    assert.equal(new Date(Date.UTC(2026, 11, day)).getUTCDay() >= 1 &&
      new Date(Date.UTC(2026, 11, day)).getUTCDay() <= 5, true);
    assert.ok(entry.items.length > 0);
    assert.deepEqual(Object.keys(entry.nutrition), ["energy", "protein", "calcium", "iron"]);
    for (const value of Object.values(entry.nutrition)) assert.match(value, /^\d+\.\d{2}$/);
  }
  assert.equal(dates.has("2026-12-25"), false);
  assert.ok(mealPlan.find((entry) => entry.date === "2026-12-28").items.includes("친환경쌀밥"));
});

test("KST date conversion handles UTC midnight correctly", () => {
  assert.equal(getKstDate(new Date("2026-12-24T15:30:00.000Z")), "2026-12-25");
});

test("notice parser returns dated links from the official school domain only", () => {
  const html = `
    <table><tbody>
      <tr><td><a href="/boardCnts/view.do?boardSeq=9"> 최신 공지 </a></td><td>2026-12-24</td></tr>
      <tr><td><a href="https://example.com/fake">외부 링크</a></td><td>2026-12-23</td></tr>
      <tr><td><a href="/boardCnts/view.do?boardSeq=8">이전 공지</a></td><td>2026.12.22</td></tr>
    </tbody></table>`;
  assert.deepEqual(parseNotices(html), [
    {
      title: "최신 공지",
      date: "2026-12-24",
      url: "https://chiak.gwe.hs.kr/boardCnts/view.do?boardSeq=9",
    },
    {
      title: "이전 공지",
      date: "2026-12-22",
      url: "https://chiak.gwe.hs.kr/boardCnts/view.do?boardSeq=8",
    },
  ]);
});

test("notice endpoint caches successful fetches for one hour", async (context) => {
  const previousCache = globalThis.chiakNoticesCache;
  const previousFetch = global.fetch;
  delete globalThis.chiakNoticesCache;
  let fetchCount = 0;
  global.fetch = async () => {
    fetchCount += 1;
    return new Response(`
      <table><tbody>
        <tr><td><a href="/boardCnts/view.do?boardSeq=1">공지</a></td><td>2026-12-24</td></tr>
      </tbody></table>`);
  };
  context.after(() => {
    global.fetch = previousFetch;
    if (previousCache === undefined) delete globalThis.chiakNoticesCache;
    else globalThis.chiakNoticesCache = previousCache;
  });

  const first = mockResponse();
  await noticesHandler({ method: "GET" }, first);
  const second = mockResponse();
  await noticesHandler({ method: "GET" }, second);
  assert.equal(first.statusCode, 200);
  assert.equal(second.statusCode, 200);
  assert.equal(fetchCount, 1);
  assert.match(second.headers["Cache-Control"], /s-maxage=3600/);
});
