import { useCallback, useEffect, useRef, useState } from "react";
import { loadRag, type LoadProgress, type Rag } from "./app/loader";
import { patchRecord, saveRecord } from "./app/history";
import { engineFrom, engineLabel, judgeEngineFrom, useSettings, type Settings } from "./app/settings";
import type { Turn } from "./app/turn";
import { AnswerView } from "./components/AnswerView";
import { DownloadCard } from "./components/DownloadCard";
import { EvidenceSheet } from "./components/EvidenceSheet";
import { HistorySheet } from "./components/HistorySheet";
import { SettingsSheet } from "./components/SettingsSheet";
import { FeedbackBar, JudgeBadges } from "./components/Verdict";
import { judge } from "./rag/judge";
import type { AskResult } from "./rag/pipeline";
import { ask } from "./rag/pipeline";
import { EXAMPLE_QUESTIONS } from "./rag/refusal";
import { DEFAULT_SEARCH } from "./rag/search";

export default function App() {
  const [settings, update] = useSettings();
  const [progress, setProgress] = useState<LoadProgress | null>(null);
  const [rag, setRag] = useState<Rag | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [evidence, setEvidence] = useState<{ turn: Turn; focus: number | null } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const loadStarted = useRef(false);

  const startLoad = useCallback(() => {
    setProgress(null);
    loadRag(setProgress).then(setRag, () => {});
  }, []);
  useEffect(() => {
    if (loadStarted.current) return; // StrictMode 개발 모드에서 두 번 받지 않게
    loadStarted.current = true;
    startLoad();
  }, [startLoad]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [turns]);

  const patchTurn = (id: string, p: Partial<Turn> | ((t: Turn) => Partial<Turn>)) =>
    setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, ...(typeof p === "function" ? p(t) : p) } : t)));

  /** 기록에 남기고, 설정이 켜져 있으면 자동 판정을 돌린다 (답변과 별개로 진행) */
  function record(id: string, r: AskResult, s: Settings) {
    if (r.status === "evidence-only") return;
    const judgeEngine = s.judge ? judgeEngineFrom(s) : null;
    const willJudge = r.status === "refused" || (r.status === "answered" && !!judgeEngine);
    saveRecord({
      id,
      createdAt: Date.now(),
      question: r.question,
      status: r.status,
      engine: engineLabel(s),
      model: r.model,
      ms: r.ms,
      answer: r.status === "refused" && r.refusal ? `${r.refusal.title}. ${r.refusal.message}` : r.text,
      decision: r.search.decision.kind + ("reason" in r.search.decision ? `/${r.search.decision.reason}` : ""),
      sources: r.sources.map(({ n, id, url, title, sectionKo }) => ({ n, id, url, title, sectionKo })),
      citations: r.citations,
      settings: { k: s.k, alpha: s.alpha, variant: s.variant },
      judge: willJudge ? { status: "pending" } : undefined,
    });
    if (willJudge)
      judge(judgeEngine, r).then((j) => patchRecord(id, { judge: j ?? undefined }));
  }

  async function send(question: string) {
    const q = question.trim();
    if (!q || !rag || busy) return;
    setInput("");
    setBusy(true);
    const id = crypto.randomUUID();
    const engine = engineFrom(settings);
    setTurns((ts) => [
      ...ts,
      { id, question: q, phase: "searching", text: "", sources: [], engineLabel: engineLabel(settings), createdAt: Date.now() },
    ]);
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const qv = await rag.embed(q);
      const result = await ask(rag.store, q, qv, engine, {
        search: { ...DEFAULT_SEARCH, k: settings.k, alpha: settings.alpha },
        variant: settings.variant,
        dataDate: rag.meta.dataDate,
        signal: ac.signal,
        onSearch: (search, sources) => patchTurn(id, { search, sources, phase: "streaming" }),
        onToken: (t) => patchTurn(id, (cur) => ({ text: cur.text + t })),
      });
      patchTurn(id, { phase: "done", result, text: result.text, sources: result.sources, search: result.search });
      record(id, result, settings);
    } catch (e) {
      patchTurn(id, (cur) => ({
        phase: "done",
        result: cur.search
          ? { question: q, status: "error", search: cur.search, sources: cur.sources, text: cur.text, error: `답을 만들지 못했어요. 다시 시도해 주세요. (${(e as Error).message})` }
          : undefined,
      }));
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  const ready = !!rag;
  const needsEngine = settings.engine === "none" || (settings.engine === "gemini" && !settings.geminiKey);

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col">
      <header className="flex items-center gap-2 border-b border-night-line bg-night px-4 py-2 text-white">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-bold">
            <span className="text-accent">MAPSCLE</span> 운동 도우미
          </h1>
          <p className="truncate text-xs text-night-sub">도감 자료로만 답하고 출처를 보여 줘요</p>
        </div>
        <button
          type="button"
          onClick={() => setHistoryOpen(true)}
          className="flex h-11 items-center rounded-full bg-night-2 px-3 text-xs"
        >
          기록
        </button>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="flex h-11 items-center gap-1 rounded-full bg-night-2 px-3 text-xs"
          aria-label={`답변 엔진: ${engineLabel(settings)}. 설정 열기`}
        >
          <span className={`h-2 w-2 rounded-full ${needsEngine ? "bg-night-sub" : "bg-accent"}`} />
          <span className="max-w-[4.5rem] truncate sm:max-w-[7.5rem]">{engineLabel(settings)}</span>
          <span aria-hidden>⚙</span>
        </button>
      </header>

      <main className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        <DownloadCard progress={progress} onRetry={startLoad} />

        {turns.length === 0 && (
          <section className="space-y-4">
            <div className="rounded-2xl bg-surface p-4 text-sm">
              <p className="font-bold">무엇을 물어볼 수 있나요?</p>
              <ul className="mt-2 space-y-1">
                <li>✅ 기구 사용법·자세·주의사항 (도감 운동 47개)</li>
                <li>✅ 부위별 운동, 기구 자리가 없을 때 대체 운동</li>
                <li className="text-sub">✕ 무게·횟수·세트 처방, 식단, 통증 진단, 근육 해부학</li>
              </ul>
            </div>
            <div>
              <p className="text-xs font-bold text-sub">이렇게 물어보세요</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {[...EXAMPLE_QUESTIONS, "허리 아픈데 데드리프트 해도 돼?"].map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={!ready || busy}
                    onClick={() => send(q)}
                    className="min-h-11 rounded-full border border-line bg-white px-4 text-sm disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
            {needsEngine && (
              <p className="text-xs text-sub">
                지금은 AI 답변 없이 근거만 보여 줘요.{" "}
                <button type="button" onClick={() => setSettingsOpen(true)} className="inline-flex min-h-11 items-center font-bold text-accent-strong underline underline-offset-2">
                  Gemini 키나 Ollama 연결하기
                </button>
              </p>
            )}
          </section>
        )}

        {turns.map((t) => (
          <AnswerView
            key={t.id}
            turn={t}
            onCite={(turn, n) => setEvidence({ turn, focus: n })}
            onEvidence={(turn) => setEvidence({ turn, focus: null })}
            onExample={send}
            onSettings={() => setSettingsOpen(true)}
            footer={
              t.result && t.result.status !== "evidence-only" ? (
                <>
                  <JudgeBadges id={t.id} />
                  <FeedbackBar id={t.id} />
                </>
              ) : undefined
            }
          />
        ))}
        <div ref={bottomRef} />
      </main>

      <form
        className="flex items-end gap-2 border-t border-line bg-white px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(input);
            }
          }}
          rows={1}
          maxLength={300}
          placeholder={ready ? "기구나 운동을 물어보세요" : "검색 모델을 준비하고 있어요…"}
          aria-label="질문"
          className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-line bg-surface px-4 py-2.5 text-[16px] leading-6 outline-none focus:border-ink/40"
        />
        {busy ? (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="h-11 shrink-0 rounded-2xl bg-night px-4 font-bold text-white"
          >
            멈추기
          </button>
        ) : (
          <button
            type="submit"
            disabled={!ready || !input.trim()}
            className="h-11 shrink-0 rounded-2xl bg-accent px-4 font-bold text-on-accent disabled:bg-line disabled:text-sub"
          >
            보내기
          </button>
        )}
      </form>

      <SettingsSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} settings={settings} update={update} />
      <HistorySheet open={historyOpen} onClose={() => setHistoryOpen(false)} />
      <EvidenceSheet turn={evidence?.turn ?? null} focus={evidence?.focus ?? null} onClose={() => setEvidence(null)} />
    </div>
  );
}
