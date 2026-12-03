// 답변 엔진 어댑터. 브라우저와 Node(평가 스크립트) 양쪽에서 fetch만으로 동작한다.
// 모든 엔진은 같은 인터페이스(generate)를 따르고, AbortSignal로 취소할 수 있다.

export type EngineId = "gemini" | "ollama";

export type GenerateOptions = {
  system: string;
  user: string;
  signal?: AbortSignal;
  onToken?: (token: string) => void;
  temperature?: number;
  /** 판정처럼 JSON만 받아야 할 때 */
  json?: boolean;
};

export type GenerateResult = { text: string; model: string; ms: number };

export interface Engine {
  id: EngineId;
  label: string;
  generate(opts: GenerateOptions): Promise<GenerateResult>;
}

/** 사용자에게 보여 줄 수 있는 오류. message는 해요체로 할 일을 알려 준다 */
export class EngineError extends Error {
  constructor(
    message: string,
    public code: "no-key" | "auth" | "busy" | "network" | "cors-or-offline" | "no-model" | "bad-response" | "aborted",
  ) {
    super(message);
  }
}

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

// ---------- Gemini ----------

export const GEMINI_MODELS = { primary: "gemini-3.5-flash", fallback: "gemini-3.5-flash-lite" };

export function createGemini(apiKey: string, models: string[] = [GEMINI_MODELS.primary, GEMINI_MODELS.fallback]): Engine {
  return {
    id: "gemini",
    label: "Gemini",
    async generate(opts) {
      if (!apiKey) throw new EngineError("Gemini API 키가 없어요. 설정에서 키를 넣어 주세요.", "no-key");
      let lastErr: unknown;
      for (const model of models) {
        try {
          return await geminiOnce(apiKey, model, opts);
        } catch (e) {
          lastErr = e;
          // 429·503(바쁨)이고 아직 글자가 하나도 안 나왔으면 가벼운 모델로 한 번 넘어간다
          if (e instanceof EngineError && e.code === "busy") continue;
          throw e;
        }
      }
      throw lastErr;
    },
  };
}

async function geminiOnce(apiKey: string, model: string, opts: GenerateOptions): Promise<GenerateResult> {
  const t0 = performance.now();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      signal: opts.signal,
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: [{ role: "user", parts: [{ text: opts.user }] }],
        generationConfig: {
          temperature: opts.temperature ?? 0.2,
          ...(opts.json ? { responseMimeType: "application/json" } : {}),
        },
      }),
    });
  } catch (e) {
    if (isAbort(e)) throw new EngineError("답변을 멈췄어요.", "aborted");
    throw new EngineError("Gemini에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.", "network");
  }
  if (res.status === 429 || res.status === 503)
    throw new EngineError("Gemini가 지금 바빠요. 잠시 뒤 다시 시도해 주세요.", "busy");
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    const body = await res.text().catch(() => "");
    if (/API key|API_KEY|PERMISSION/i.test(body))
      throw new EngineError("Gemini API 키가 올바르지 않아요. 설정에서 키를 다시 확인해 주세요.", "auth");
    throw new EngineError(`Gemini 요청이 거절됐어요(${res.status}). 모델 이름을 확인해 주세요.`, "bad-response");
  }
  if (res.status === 404) throw new EngineError(`Gemini 모델(${model})을 찾지 못했어요.`, "no-model");
  if (!res.ok || !res.body) throw new EngineError(`Gemini 응답 오류(${res.status})예요. 잠시 뒤 다시 시도해 주세요.`, "bad-response");

  let text = "";
  try {
    for await (const line of readLines(res.body)) {
      if (!line.startsWith("data:")) continue;
      const data = JSON.parse(line.slice(5));
      const parts = data.candidates?.[0]?.content?.parts ?? [];
      for (const p of parts) {
        if (p.thought || typeof p.text !== "string") continue;
        text += p.text;
        opts.onToken?.(p.text);
      }
    }
  } catch (e) {
    if (isAbort(e) || opts.signal?.aborted) throw new EngineError("답변을 멈췄어요.", "aborted");
    throw e;
  }
  return { text, model, ms: performance.now() - t0 };
}

// ---------- Ollama ----------

export const OLLAMA_DEFAULT = { url: "http://localhost:11434", model: "qwen3:4b-instruct" };

export function createOllama(baseUrl = OLLAMA_DEFAULT.url, model = OLLAMA_DEFAULT.model): Engine {
  const base = baseUrl.replace(/\/$/, "");
  return {
    id: "ollama",
    label: `Ollama (${model})`,
    async generate(opts) {
      const t0 = performance.now();
      let res: Response;
      try {
        res = await fetch(`${base}/api/chat`, {
          method: "POST",
          signal: opts.signal,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            model,
            stream: true,
            think: false, // qwen3의 생각 과정은 답에 섞지 않는다
            ...(opts.json ? { format: "json" } : {}),
            options: { temperature: opts.temperature ?? 0.2 },
            messages: [
              { role: "system", content: opts.system },
              { role: "user", content: opts.user },
            ],
          }),
        });
      } catch (e) {
        if (isAbort(e)) throw new EngineError("답변을 멈췄어요.", "aborted");
        throw new EngineError(
          "Ollama에 연결하지 못했어요. 터미널에서 `ollama serve`를 실행했는지, OLLAMA_ORIGINS에 이 사이트 주소를 넣었는지 확인해 주세요.",
          "cors-or-offline",
        );
      }
      if (res.status === 404)
        throw new EngineError(`Ollama에 ${model} 모델이 없어요. 터미널에서 \`ollama pull ${model}\`을 실행해 주세요.`, "no-model");
      if (!res.ok || !res.body) throw new EngineError(`Ollama 응답 오류(${res.status})예요.`, "bad-response");

      let text = "";
      try {
        for await (const line of readLines(res.body)) {
          if (!line.trim()) continue;
          const data = JSON.parse(line);
          if (data.error) throw new EngineError(`Ollama 오류: ${data.error}`, "bad-response");
          const t: string = data.message?.content ?? "";
          if (t) {
            text += t;
            opts.onToken?.(t);
          }
        }
      } catch (e) {
        if (isAbort(e) || opts.signal?.aborted) throw new EngineError("답변을 멈췄어요.", "aborted");
        throw e;
      }
      // 혹시 생각 태그가 섞여 나오면 지운다
      text = text.replace(/<think>[\s\S]*?<\/think>\s*/g, "");
      return { text, model, ms: performance.now() - t0 };
    },
  };
}

export async function listOllamaModels(baseUrl = OLLAMA_DEFAULT.url): Promise<string[]> {
  const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/tags`);
  if (!res.ok) throw new Error(String(res.status));
  const data = await res.json();
  return (data.models ?? []).map((m: { name: string }) => m.name);
}

// ---------- 공통: 스트림을 줄 단위로 ----------

async function* readLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) {
      yield buf.slice(0, i).replace(/\r$/, "");
      buf = buf.slice(i + 1);
    }
  }
  buf += decoder.decode();
  if (buf) yield buf;
}
