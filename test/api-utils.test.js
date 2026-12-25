const test = require("node:test");
const assert = require("node:assert/strict");
const { getKstDate, validateReview } = require("../lib/review-utils");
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

test("review validation accepts short clean comments and rejects invalid ratings or profanity", () => {
  assert.equal(validateReview(5, "오늘 급식 맛있어요!"), null);
  assert.match(validateReview(0, "좋아요"), /1~5점/);
  assert.match(validateReview(4, "   "), /1~60자/);
  assert.match(validateReview(4, "이건 시 발 정말 싫어요"), /욕설/);
});

test("review validation enforces the 60-character limit", () => {
  assert.equal(validateReview(3, "가".repeat(60)), null);
  assert.match(validateReview(3, "가".repeat(61)), /1~60자/);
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
