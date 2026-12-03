import { tokenize } from "./tokenize";

export type Bm25Index = {
  docs: Map<string, number>[];
  lengths: number[];
  avgLen: number;
  df: Map<string, number>;
  k1: number;
  b: number;
};

export function buildBm25(texts: string[], k1 = 1.2, b = 0.75): Bm25Index {
  const docs = texts.map((t) => {
    const tf = new Map<string, number>();
    for (const tok of tokenize(t)) tf.set(tok, (tf.get(tok) ?? 0) + 1);
    return tf;
  });
  const lengths = docs.map((d) => [...d.values()].reduce((a, n) => a + n, 0));
  const df = new Map<string, number>();
  for (const d of docs) for (const tok of d.keys()) df.set(tok, (df.get(tok) ?? 0) + 1);
  const avgLen = lengths.reduce((a, n) => a + n, 0) / Math.max(1, lengths.length);
  return { docs, lengths, avgLen, df, k1, b };
}

export function scoreBm25(index: Bm25Index, query: string): number[] {
  const N = index.docs.length;
  const qTokens = [...new Set(tokenize(query))];
  return index.docs.map((tf, i) => {
    let s = 0;
    for (const q of qTokens) {
      const f = tf.get(q);
      if (!f) continue;
      const n = index.df.get(q) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      s += (idf * f * (index.k1 + 1)) / (f + index.k1 * (1 - index.b + (index.b * index.lengths[i]) / index.avgLen));
    }
    return s;
  });
}
