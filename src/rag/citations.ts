// 답 속 [n] 인용을 찾아 출처 칩과 연결하고, 규칙 판정(인용 유효성)을 한다.
import type { Source } from "./prompt";

export type Segment = { type: "text"; text: string } | { type: "cite"; n: number; valid: boolean };

export type CitationCheck = {
  cited: number[];
  invalid: number[];
  /** 인용이 하나 이상 있고 모든 번호가 실제 근거 안에 있음 */
  valid: boolean;
  /** 인용하지 않은 근거 번호 (참고했지만 인용 안 함) */
  uncited: number[];
};

// [1] [1][2] [1, 2] [1,3] 모두 인식
const CITE = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

export function splitCitations(text: string, sources: Source[]): Segment[] {
  const max = sources.length;
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(CITE)) {
    if (m.index! > last) out.push({ type: "text", text: text.slice(last, m.index) });
    for (const n of m[1].split(",").map((x) => Number(x.trim()))) {
      out.push({ type: "cite", n, valid: n >= 1 && n <= max });
    }
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  return out;
}

export function checkCitations(text: string, sources: Source[]): CitationCheck {
  const nums = splitCitations(text, sources)
    .filter((s): s is Extract<Segment, { type: "cite" }> => s.type === "cite")
    .map((s) => s.n);
  const cited = [...new Set(nums)].sort((a, b) => a - b);
  const invalid = cited.filter((n) => n < 1 || n > sources.length);
  return {
    cited,
    invalid,
    valid: cited.length > 0 && invalid.length === 0,
    uncited: sources.map((s) => s.n).filter((n) => !cited.includes(n)),
  };
}

/** 모델이 "찾지 못했어요"로 스스로 거절했는지 */
export function isModelRefusal(text: string): boolean {
  // 인용 번호가 있으면 일부라도 근거로 답한 것(부분 답변)이므로 거절로 보지 않는다
  return /찾지 못했어요|답할 수 없어요|도감에 없|다루지 않아요/.test(text) && !/\[\d+\]/.test(text) && text.length < 160;
}
