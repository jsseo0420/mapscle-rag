// 검색 → 판단 → 프롬프트 조립 → 생성 → 인용 검사를 한 번에 잇는다. 화면과 평가 스크립트가 같이 쓴다.
import { checkCitations, isModelRefusal, type CitationCheck } from "./citations";
import { EngineError, type Engine } from "./engines";
import { buildPrompt, type BuiltPrompt, type PromptVariant, type Source } from "./prompt";
import { buildRefusal, type Refusal } from "./refusal";
import { DEFAULT_SEARCH, search, type SearchOptions, type SearchResult, type Store } from "./search";

export type AnswerStatus =
  | "answered" // 엔진이 답함
  | "refused" // 검색 단계 규칙으로 거절 (LLM 호출 없음)
  | "evidence-only" // 엔진이 없어 근거만 보여 줌 (F9)
  | "aborted" // 사용자가 멈춤
  | "error";

export type AskResult = {
  question: string;
  status: AnswerStatus;
  search: SearchResult;
  sources: Source[];
  refusal?: Refusal;
  prompt?: BuiltPrompt;
  text: string;
  model?: string;
  ms?: number;
  citations?: CitationCheck;
  /** 엔진이 스스로 "찾지 못했어요"라고 답함 */
  modelRefused?: boolean;
  error?: string;
};

export type AskOptions = {
  search?: SearchOptions;
  variant?: PromptVariant;
  signal?: AbortSignal;
  onToken?: (t: string) => void;
  /** 검색이 끝나 근거가 정해지면 (생성 전에) 한 번 호출 */
  onSearch?: (result: SearchResult, sources: Source[]) => void;
  dataDate?: string;
  now?: Date;
};

export async function ask(
  store: Store,
  question: string,
  queryVector: Float32Array | null,
  engine: Engine | null,
  opts: AskOptions = {},
): Promise<AskResult> {
  const result = search(store, question, queryVector, opts.search ?? DEFAULT_SEARCH);
  const base = { question, search: result };

  const refusal = buildRefusal(result);
  if (refusal) {
    opts.onSearch?.(result, []);
    return { ...base, status: "refused", sources: [], refusal, text: "" };
  }

  const prompt = buildPrompt(result, { variant: opts.variant, dataDate: opts.dataDate, now: opts.now });
  opts.onSearch?.(result, prompt.sources);
  if (!engine) return { ...base, status: "evidence-only", sources: prompt.sources, prompt, text: "" };

  let streamed = "";
  try {
    const out = await engine.generate({
      system: prompt.system,
      user: prompt.user,
      signal: opts.signal,
      onToken: (t) => {
        streamed += t;
        opts.onToken?.(t);
      },
    });
    return {
      ...base,
      status: "answered",
      sources: prompt.sources,
      prompt,
      text: out.text,
      model: out.model,
      ms: out.ms,
      citations: checkCitations(out.text, prompt.sources),
      modelRefused: isModelRefusal(out.text),
    };
  } catch (e) {
    const aborted = e instanceof EngineError && e.code === "aborted";
    return {
      ...base,
      status: aborted ? "aborted" : "error",
      sources: prompt.sources,
      prompt,
      text: streamed,
      error: e instanceof Error ? e.message : String(e),
      citations: streamed ? checkCitations(streamed, prompt.sources) : undefined,
    };
  }
}
