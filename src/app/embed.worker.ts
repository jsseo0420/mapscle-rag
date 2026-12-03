// 질문 임베딩을 화면 스레드 밖에서 돌린다. 모델 파일은 transformers.js가 브라우저 Cache Storage에 저장해
// 두 번째 방문부터는 내려받지 않는다.
import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { EMBED_DTYPE, EMBED_MODEL, QUERY_PREFIX } from "../rag/config";

env.allowLocalModels = false;
env.useBrowserCache = true;

export type WorkerIn = { type: "load" } | { type: "embed"; id: number; text: string };
export type WorkerOut =
  | { type: "progress"; file: string; loaded: number; total: number }
  | { type: "ready"; ms: number }
  | { type: "vector"; id: number; vector: Float32Array }
  | { type: "error"; id?: number; message: string };

let extractor: Promise<FeatureExtractionPipeline> | null = null;
const post = (m: WorkerOut, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

function load() {
  if (!extractor) {
    const t0 = performance.now();
    extractor = pipeline("feature-extraction", EMBED_MODEL, {
      dtype: EMBED_DTYPE,
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status === "progress" && p.file) post({ type: "progress", file: p.file, loaded: p.loaded ?? 0, total: p.total ?? 0 });
      },
    }) as Promise<FeatureExtractionPipeline>;
    extractor.then(
      () => post({ type: "ready", ms: performance.now() - t0 }),
      (e) => {
        extractor = null;
        post({ type: "error", message: String(e?.message ?? e) });
      },
    );
  }
  return extractor;
}

self.onmessage = async (ev: MessageEvent<WorkerIn>) => {
  const msg = ev.data;
  if (msg.type === "load") {
    load();
    return;
  }
  try {
    const ex = await load();
    const out = await ex(QUERY_PREFIX + msg.text, { pooling: "mean", normalize: true });
    const vector = new Float32Array(out.data as Float32Array);
    post({ type: "vector", id: msg.id, vector }, [vector.buffer]);
  } catch (e) {
    post({ type: "error", id: msg.id, message: String((e as Error)?.message ?? e) });
  }
};
