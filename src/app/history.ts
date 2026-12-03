// 답변 기록과 사람 피드백. 이 브라우저의 localStorage에만 저장하고, JSON으로 내보낼 수 있다.
// 화면 컴포넌트는 localStorage를 직접 만지지 않고 이 파일의 훅과 함수만 쓴다.
import { useCallback, useEffect, useState } from "react";
import type { CitationCheck } from "../rag/citations";
import type { JudgeResult } from "../rag/judge";
import type { AnswerStatus } from "../rag/pipeline";

export type Feedback = {
  thumb: "up" | "down" | null;
  /** 0 = 아직 안 매김 */
  stars: number;
  note: string;
  updatedAt: number;
};

export type HistoryRecord = {
  id: string;
  createdAt: number;
  question: string;
  status: AnswerStatus;
  engine: string;
  model?: string;
  ms?: number;
  answer: string;
  decision: string;
  sources: { n: number; id: string; url: string; title: string; sectionKo: string }[];
  citations?: CitationCheck;
  settings: { k: number; alpha: number; variant: string };
  judge?: JudgeResult | { status: "pending" };
  feedback?: Feedback;
};

const KEY = "mapscle-rag:history";
const MAX = 300;
const EVENT = "mapscle-rag:history-changed";

function read(): HistoryRecord[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
}

function write(list: HistoryRecord[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
  } catch {
    /* 저장 공간이 없으면 기록만 남기지 못하고 화면은 계속 동작 */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function saveRecord(r: HistoryRecord) {
  const list = read().filter((x) => x.id !== r.id);
  write([...list, r]);
}

export function patchRecord(id: string, patch: Partial<HistoryRecord>) {
  write(read().map((x) => (x.id === id ? { ...x, ...patch } : x)));
}

export function setFeedback(id: string, patch: Partial<Feedback>) {
  write(
    read().map((x) =>
      x.id === id
        ? { ...x, feedback: { thumb: null, stars: 0, note: "", ...x.feedback, ...patch, updatedAt: Date.now() } }
        : x,
    ),
  );
}

export function clearHistory() {
  write([]);
}

export function useHistory(): HistoryRecord[] {
  const [list, setList] = useState<HistoryRecord[]>(read);
  const refresh = useCallback(() => setList(read()), []);
  useEffect(() => {
    window.addEventListener(EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [refresh]);
  return list;
}

export function useRecord(id: string): HistoryRecord | undefined {
  return useHistory().find((r) => r.id === id);
}

/** 자동 판정과 사람 피드백이 어긋나는 정도 (클수록 위로) */
export function disagreement(r: HistoryRecord): number {
  const v = r.judge && r.judge.status === "ok" ? r.judge.verdict : undefined;
  const f = r.feedback;
  if (!v || !f || (!f.thumb && !f.stars)) return 0;
  const human = f.stars ? f.stars : f.thumb === "up" ? 5 : 1;
  return Math.abs(v.grounded - human);
}

export function exportJson(list: HistoryRecord[]) {
  const blob = new Blob(
    [JSON.stringify({ exportedAt: new Date().toISOString(), app: "mapscle-rag", records: list }, null, 2)],
    { type: "application/json" },
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `mapscle-rag-feedback-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
