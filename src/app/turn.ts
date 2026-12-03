import type { AskResult } from "../rag/pipeline";
import type { Source } from "../rag/prompt";
import type { SearchResult } from "../rag/search";

/** 채팅의 질문 하나와 그 답 */
export type Turn = {
  id: string;
  question: string;
  phase: "searching" | "streaming" | "done";
  text: string;
  search?: SearchResult;
  sources: Source[];
  result?: AskResult;
  engineLabel: string;
  createdAt: number;
};

/** 경고 배지: 답은 했지만 근거가 약하거나 인용이 맞지 않음 */
export function weakEvidence(t: Turn): string | null {
  const r = t.result;
  if (!r || r.status !== "answered") return null;
  if (r.modelRefused) return null;
  if (r.citations && !r.citations.valid) return r.citations.invalid.length ? "없는 근거 번호" : "인용 없음";
  if (r.search.topCos < 0.85) return "근거 약함";
  return null;
}
