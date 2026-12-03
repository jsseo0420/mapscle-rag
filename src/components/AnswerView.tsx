import { Fragment, type ReactNode } from "react";
import { sourceHref } from "../app/links";
import { weakEvidence, type Turn } from "../app/turn";
import { splitCitations } from "../rag/citations";
import type { Source } from "../rag/prompt";

const SOURCE_LABEL: Record<Source["source"], string> = {
  mapscle: "맵슬 도감",
  fedb: "참고 자료 기반 재작성",
  group: "맵슬 도감 부위 목록",
};

/** **굵게** 만 처리하는 아주 작은 렌더러 */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>,
  );
}

export function AnswerText({ text, sources, onCite, streaming }: { text: string; sources: Source[]; onCite: (n: number) => void; streaming: boolean }) {
  const segs = splitCitations(text, sources);
  return (
    <div className={`whitespace-pre-wrap break-words leading-relaxed ${streaming ? "caret" : ""}`}>
      {segs.map((s, i) =>
        s.type === "text" ? (
          <Fragment key={i}>{inline(s.text)}</Fragment>
        ) : (
          <button
            key={i}
            type="button"
            onClick={() => onCite(s.n)}
            disabled={!s.valid}
            className={`mx-0.5 inline-flex h-5 min-w-5 -translate-y-0.5 items-center justify-center rounded px-1 align-middle text-[11px] font-bold ${
              s.valid ? "bg-accent-bg text-accent-strong" : "bg-line text-sub line-through"
            }`}
            aria-label={s.valid ? `근거 ${s.n} 보기` : `없는 근거 번호 ${s.n}`}
          >
            {s.n}
          </button>
        ),
      )}
    </div>
  );
}

export function SourceChips({ turn, onOpen }: { turn: Turn; onOpen: (n: number) => void }) {
  const cited = turn.result?.citations?.cited ?? [];
  const showAll = turn.result?.status !== "answered";
  const list = [...turn.sources].sort((a, b) => Number(cited.includes(b.n)) - Number(cited.includes(a.n)) || a.n - b.n);
  return (
    <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="출처">
      {list.map((s) => {
        const isCited = cited.includes(s.n);
        return (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onOpen(s.n)}
              className={`flex min-h-11 items-center gap-1 rounded-full border px-3 text-left text-xs ${
                isCited || showAll ? "border-ink/20 bg-white text-ink" : "border-dashed border-line bg-white text-sub"
              }`}
            >
              <span className="font-bold text-accent-strong">[{s.n}]</span>
              <span className="max-w-[11rem] truncate">
                {s.title} · {s.sectionKo}
              </span>
              {!isCited && !showAll && <span className="text-[10px]">참고만</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function AnswerView({
  turn,
  onCite,
  onEvidence,
  onExample,
  onSettings,
  footer,
}: {
  turn: Turn;
  onCite: (turn: Turn, n: number) => void;
  onEvidence: (turn: Turn) => void;
  onExample: (q: string) => void;
  onSettings: () => void;
  footer?: ReactNode;
}) {
  const r = turn.result;
  const warn = weakEvidence(turn);

  return (
    <article className="space-y-2">
      <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-night px-4 py-2.5 text-white">{turn.question}</p>

      <div className="max-w-full rounded-2xl rounded-bl-md border border-line bg-white px-4 py-3">
        {turn.phase === "searching" && <p className="text-sub">근거를 찾고 있어요…</p>}

        {r?.status === "refused" && r.refusal && (
          <div>
            <p className="font-bold">{r.refusal.title}</p>
            <p className="mt-1 text-sm text-sub">{r.refusal.message}</p>
            {r.refusal.nearest.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-bold text-sub">가장 가까운 자료</p>
                <ul className="mt-1 space-y-1 text-sm">
                  {r.refusal.nearest.map((n) => (
                    <li key={n.url + n.sectionKo}>
                      <a href={sourceHref(n.url)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-accent-strong underline underline-offset-2">
                        {n.title} · {n.sectionKo}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="mt-3 text-xs font-bold text-sub">이렇게 물어볼 수 있어요</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {r.refusal.examples.map((q) => (
                <button key={q} type="button" onClick={() => onExample(q)} className="min-h-11 rounded-full bg-surface px-3 text-sm">
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {r?.status === "evidence-only" && (
          <div>
            <p className="text-sm text-sub">
              AI 답변 엔진이 연결되지 않아 검색된 근거를 그대로 보여 줘요.{" "}
              <button type="button" onClick={onSettings} className="inline-flex min-h-11 items-center font-bold text-accent-strong underline underline-offset-2">
                엔진 설정하기
              </button>
            </p>
            <ol className="mt-3 space-y-3">
              {turn.sources.slice(0, 3).map((s) => (
                <li key={s.id} className="rounded-xl bg-surface p-3 text-sm">
                  <p className="font-bold">
                    <span className="text-accent-strong">[{s.n}]</span> {s.title} · {s.sectionKo}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-ink/90">{s.text.split("\n").slice(1).join("\n")}</p>
                  <a href={sourceHref(s.url, s.section)} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-11 items-center text-xs text-accent-strong underline underline-offset-2">
                    원문 보기 · {SOURCE_LABEL[s.source]}
                  </a>
                </li>
              ))}
            </ol>
          </div>
        )}

        {(turn.phase === "streaming" || r?.status === "answered" || r?.status === "aborted" || r?.status === "error") && (
          <>
            {turn.text ? (
              <AnswerText text={turn.text} sources={turn.sources} onCite={(n) => onCite(turn, n)} streaming={turn.phase === "streaming"} />
            ) : (
              turn.phase === "streaming" && <p className="caret text-sub">답변을 쓰고 있어요</p>
            )}
            {r?.status === "aborted" && <p className="mt-2 text-sm font-bold text-sub">답변을 멈췄어요.</p>}
            {r?.status === "error" && (
              <p role="alert" className="mt-2 text-sm font-bold text-accent-strong">
                {r.error}
              </p>
            )}
          </>
        )}

        {turn.sources.length > 0 && r?.status !== "evidence-only" && <SourceChips turn={turn} onOpen={(n) => onCite(turn, n)} />}

        {turn.phase === "done" && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
            {warn && <span className="rounded-full bg-warn-bg px-2 py-1 font-bold text-warn">⚠ {warn}</span>}
            <button type="button" onClick={() => onEvidence(turn)} className="order-1 ml-auto min-h-11 px-2 font-bold text-sub underline underline-offset-2">
              근거 보기
            </button>
            {footer}
          </div>
        )}
      </div>
      {turn.phase === "done" && r?.model && (
        <p className="pl-1 text-[11px] text-sub">
          {r.model} · {((r.ms ?? 0) / 1000).toFixed(1)}초
        </p>
      )}
    </article>
  );
}
