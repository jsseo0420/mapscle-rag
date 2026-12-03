// 자동 판정 (LLM-as-a-Judge). "근거성"과 "자연스러움"을 따로 매겨, 매끄럽지만 근거 없는 답을 구분한다.
// 규칙 판정(인용 유효성)은 citations.ts에서 따로 한다.
import type { CitationCheck } from "./citations";
import type { Engine } from "./engines";
import type { AskResult } from "./pipeline";
import type { Source } from "./prompt";

export type JudgeVerdict = {
  /** 1~5: 답의 주장이 근거에 있는가 */
  grounded: number;
  /** 1~5: 문장이 자연스럽고 읽기 쉬운가 (근거와 무관) */
  fluency: number;
  /** 답이 질문에 답하지 않고 거절·안내했는가 */
  refused: boolean;
  /** 근거·범위로 보아 거절하는 게 맞았는가 */
  shouldRefuse: boolean;
  /** 근거에 없는 문장들 */
  unsupportedClaims: string[];
  /** 한 줄 이유 */
  reason: string;
};

export type JudgeResult =
  | { status: "ok"; by: "llm"; verdict: JudgeVerdict; model: string; ms: number }
  | { status: "ok"; by: "rule"; verdict: JudgeVerdict }
  | { status: "failed"; error: string; model?: string };

const SYSTEM = [
  "너는 헬스 운동 RAG 챗봇의 답변을 채점하는 평가자야. 반드시 JSON 객체 하나만 출력해.",
  "채점은 [근거]만 기준으로 해. 네가 알고 있는 운동 지식으로 맞다고 판단하지 마.",
  "grounded (1~5): 5=답의 모든 주장이 근거에 있음, 4=사소한 표현 차이만 있음, 3=근거에 없는 주장이 일부 섞임, 2=근거에 없는 주장이 많음, 1=대부분 근거와 무관하거나 틀림. 답이 거절·안내만 했다면 지어낸 내용이 없으므로 5.",
  "fluency (1~5): 근거와 상관없이 한국어 문장이 자연스럽고 입문자가 읽기 쉬운 정도.",
  "refused: 답이 질문에 답하지 않고 '찾지 못했어요'처럼 거절하거나 범위 밖이라고 안내만 했으면 true. 일부만 답하고 나머지를 안내했으면 false.",
  "shouldRefuse: 근거만으로 질문에 답할 수 없거나, 질문이 무게·식단·통증 진단·해부학처럼 도감 범위 밖이면 true.",
  "unsupportedClaims: 근거에 없는 문장을 답에서 그대로 최대 3개 옮겨 적어. 없으면 [].",
  "reason: 판단 이유를 한국어 한 문장으로.",
  '출력 형식: {"grounded":5,"fluency":5,"refused":false,"shouldRefuse":false,"unsupportedClaims":[],"reason":"..."}',
].join("\n");

export function buildJudgePrompt(question: string, sources: Source[], answer: string) {
  const ctx = sources.map((s) => `[${s.n}] ${s.title} · ${s.sectionKo}\n${s.text}`).join("\n\n");
  return {
    system: SYSTEM,
    user: `[근거]\n${ctx || "(근거 없음)"}\n\n[질문]\n${question}\n\n[답변]\n${answer}`,
  };
}

const clamp = (n: unknown) => Math.min(5, Math.max(1, Math.round(Number(n)) || 1));

export function parseVerdict(text: string): JudgeVerdict {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("JSON을 찾지 못함");
  const j = JSON.parse(m[0]);
  if (j.grounded === undefined || j.fluency === undefined) throw new Error("grounded·fluency 없음");
  return {
    grounded: clamp(j.grounded),
    fluency: clamp(j.fluency),
    refused: j.refused === true || j.refused === "true",
    shouldRefuse: j.shouldRefuse === true || j.shouldRefuse === "true",
    unsupportedClaims: Array.isArray(j.unsupportedClaims) ? j.unsupportedClaims.map(String).slice(0, 3) : [],
    reason: String(j.reason ?? ""),
  };
}

/** 답 하나를 판정한다. 규칙으로 거절한 답은 LLM 없이 판정하고, LLM 판정은 실패하면 한 번 다시 시도한다 */
export async function judge(engine: Engine | null, r: AskResult, signal?: AbortSignal): Promise<JudgeResult | null> {
  if (r.status === "refused") {
    return {
      status: "ok",
      by: "rule",
      verdict: {
        grounded: 5,
        fluency: 5,
        refused: true,
        shouldRefuse: true,
        unsupportedClaims: [],
        reason: "검색 단계 규칙으로 거절해 생성하지 않았어요.",
      },
    };
  }
  if (r.status !== "answered" || !engine || !r.text.trim()) return null;

  const p = buildJudgePrompt(r.question, r.sources, r.text);
  let lastErr = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const out = await engine.generate({ ...p, json: true, temperature: 0, signal });
      return { status: "ok", by: "llm", verdict: parseVerdict(out.text), model: out.model, ms: out.ms };
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
      if (signal?.aborted) break;
    }
  }
  return { status: "failed", error: lastErr };
}

/** 수용 기준 A1의 "근거 있는 답": LLM 근거성 4 이상 + 인용 유효 */
export function isGroundedAnswer(v: JudgeVerdict | undefined, c: CitationCheck | undefined): boolean {
  return !!v && !v.refused && v.grounded >= 4 && !!c?.valid;
}
