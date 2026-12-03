// 한국어 BM25용 토큰화: 공백 단어 + 단어 안 글자 2-gram.
// 형태소 분석기 없이도 "랫풀다운을" ↔ "랫풀다운"처럼 조사가 붙은 말이 겹치게 한다.

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenize(text: string): string[] {
  const words = normalize(text).split(" ").filter(Boolean);
  const out: string[] = [];
  for (const w of words) {
    out.push(w);
    if (w.length >= 2 && /[가-힣]/.test(w)) {
      for (let i = 0; i < w.length - 1; i++) out.push(`#${w.slice(i, i + 2)}`);
    }
  }
  return out;
}

/** 공백을 지운 문자열. "랫 풀다운" 같은 띄어쓰기 차이를 무시하고 별칭을 찾을 때 쓴다 */
export function compact(text: string): string {
  return normalize(text).replace(/\s/g, "");
}
