// 첫 방문 다운로드: 청크·벡터 파일과 임베딩 모델을 받으며 진행률을 알린다.
import { EMBED_MODEL } from "../rag/config";
import { createStore, type Store } from "../rag/search";
import type { ChunkFile } from "../rag/types";
import type { WorkerIn, WorkerOut } from "./embed.worker";

export type LoadProgress = {
  /** 받은 바이트 / 전체 바이트 (모델 + 자료) */
  loaded: number;
  total: number;
  /** 이전 방문에서 모델을 이미 받아 두었는지 */
  cached: boolean;
  stage: "data" | "model" | "ready" | "error";
  error?: string;
};

export type Rag = {
  store: Store;
  meta: { version: string; model: string; builtAt: string; dataDate: string };
  embed: (text: string) => Promise<Float32Array>;
};

const BASE = import.meta.env.BASE_URL;
const EXPECTED_MODEL_BYTES = 120 * 1024 * 1024;

async function fetchWithProgress(url: string, onBytes: (loaded: number, total: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${url} 응답 ${res.status}`);
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    onBytes(loaded, total || loaded);
  }
  const out = new Uint8Array(loaded);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out.buffer;
}

/** 모델 파일이 이미 브라우저 캐시에 있는지 */
export async function isModelCached(): Promise<boolean> {
  try {
    if (!("caches" in self)) return false;
    const cache = await caches.open("transformers-cache");
    const keys = await cache.keys();
    return keys.some((k) => k.url.includes(EMBED_MODEL) && k.url.endsWith(".onnx"));
  } catch {
    return false;
  }
}

export async function loadRag(onProgress: (p: LoadProgress) => void): Promise<Rag> {
  const cached = await isModelCached();
  const files = new Map<string, { loaded: number; total: number }>();
  const report = (stage: LoadProgress["stage"]) => {
    let loaded = 0;
    let total = 0;
    let modelSeen = false;
    for (const [name, f] of files) {
      loaded += f.loaded;
      total += f.total;
      if (name.startsWith("model:")) modelSeen = true;
    }
    // 모델 크기를 알기 전에는 예상 크기(약 120MB)를 더해 진행률이 먼저 100%가 되지 않게 한다
    if (!cached && !modelSeen && stage !== "ready") total += EXPECTED_MODEL_BYTES;
    // 압축 전송 등으로 받은 바이트가 예상보다 클 수 있어 100%를 넘지 않게 맞춘다
    onProgress({ loaded: Math.min(loaded, total), total, cached, stage });
  };

  // 1) 임베딩 모델은 워커에서 받기 시작 (자료와 동시에)
  const worker = new Worker(new URL("./embed.worker.ts", import.meta.url), { type: "module" });
  let nextId = 1;
  const waiting = new Map<number, { resolve: (v: Float32Array) => void; reject: (e: Error) => void }>();
  let resolveReady!: () => void;
  let rejectReady!: (e: Error) => void;
  const ready = new Promise<void>((res, rej) => {
    resolveReady = res;
    rejectReady = rej;
  });
  worker.onmessage = (ev: MessageEvent<WorkerOut>) => {
    const m = ev.data;
    if (m.type === "progress") {
      files.set(`model:${m.file}`, { loaded: m.loaded, total: m.total });
      report("model");
    } else if (m.type === "ready") resolveReady();
    else if (m.type === "vector") {
      waiting.get(m.id)?.resolve(m.vector);
      waiting.delete(m.id);
    } else if (m.type === "error") {
      if (m.id) {
        waiting.get(m.id)?.reject(new Error(m.message));
        waiting.delete(m.id);
      } else rejectReady(new Error(m.message));
    }
  };
  worker.postMessage({ type: "load" } satisfies WorkerIn);

  // 2) 청크·벡터
  const chunkBuf = await fetchWithProgress(`${BASE}data/chunks.json`, (l, t) => {
    files.set("chunks", { loaded: l, total: t });
    report("data");
  });
  const file: ChunkFile & { dtype: string } = JSON.parse(new TextDecoder().decode(chunkBuf));
  const vecBuf = await fetchWithProgress(`${BASE}data/vectors.bin?v=${file.version}`, (l, t) => {
    files.set("vectors", { loaded: l, total: t });
    report("data");
  });
  const store = createStore(file.chunks, new Float32Array(vecBuf), file.dim);

  try {
    await ready;
  } catch (e) {
    onProgress({ loaded: 0, total: 0, cached, stage: "error", error: (e as Error).message });
    throw e;
  }
  report("ready");

  return {
    store,
    meta: { version: file.version, model: file.model, builtAt: file.builtAt, dataDate: file.dataDate ?? file.builtAt.slice(0, 10) },
    embed: (text) =>
      new Promise((resolve, reject) => {
        const id = nextId++;
        waiting.set(id, { resolve, reject });
        worker.postMessage({ type: "embed", id, text } satisfies WorkerIn);
      }),
  };
}
