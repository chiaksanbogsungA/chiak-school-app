const PROFANITY = /(씨발|시발|ㅅㅂ|병신|븅신|개새끼|새끼|좆|ㅈㄹ|지랄|엿먹|fuck|shit|bitch|asshole)/u;

function getKstDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function validateReview(rating, text) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return "별점은 1~5점으로 선택해 주세요.";
  }
  if (typeof text !== "string") return "한줄평을 입력해 주세요.";
  const trimmed = text.trim();
  if (trimmed.length < 1 || trimmed.length > 60) {
    return "한줄평은 1~60자로 입력해 주세요.";
  }
  const normalized = trimmed.normalize("NFKC").toLocaleLowerCase()
    .replace(/[\s\p{P}\p{S}\p{Cf}_]+/gu, "");
  if (PROFANITY.test(normalized)) return "욕설·비속어가 포함된 한줄평은 등록할 수 없어요.";
  return null;
}

module.exports = { getKstDate, validateReview };
