import { useState } from "react";
import { setFeedback, useRecord } from "../app/history";

function scoreTone(n: number) {
  return n >= 4 ? "bg-ok-bg text-ok" : n === 3 ? "bg-warn-bg text-warn" : "bg-accent-bg text-accent-strong";
}

/** 답 옆 판정 배지 (F5). 근거성과 자연스러움을 따로 보여 준다 */
export function JudgeBadges({ id }: { id: string }) {
  const r = useRecord(id);
  const j = r?.judge;
  const [open, setOpen] = useState(false);
  if (!j) return null;
  if (j.status === "pending") return <span className="rounded-full bg-surface px-2 py-1 text-sub">판정하고 있어요…</span>;
  if (j.status === "failed")
    return (
      <span className="rounded-full bg-line px-2 py-1 font-bold text-sub" title={j.error}>
        판정 실패
      </span>
    );
  const v = j.verdict;
  return (
    <>
      {v.refused ? (
        <span className={`rounded-full px-2 py-1 font-bold ${v.shouldRefuse ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn"}`}>
          {v.shouldRefuse ? "알맞은 거절" : "불필요한 거절?"}
        </span>
      ) : (
        <>
          <span className={`rounded-full px-2 py-1 font-bold ${scoreTone(v.grounded)}`} title="답의 내용이 근거에 있는 정도">
            근거 {v.grounded}/5
          </span>
          <span className="rounded-full bg-surface px-2 py-1 font-bold text-ink" title="문장이 자연스러운 정도 (근거와 무관)">
            문장 {v.fluency}/5
          </span>
          {v.shouldRefuse && <span className="rounded-full bg-warn-bg px-2 py-1 font-bold text-warn">거절했어야 함?</span>}
        </>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} className="min-h-11 px-1 text-sub underline underline-offset-2" aria-expanded={open}>
        {j.by === "rule" ? "규칙 판정" : "판정 이유"}
      </button>
      {open && (
        <p className="order-1 w-full rounded-lg bg-surface p-2 text-sub">
          {v.reason}
          {v.unsupportedClaims.length > 0 && (
            <>
              <br />
              근거에 없는 문장: {v.unsupportedClaims.map((c) => `“${c}”`).join(", ")}
            </>
          )}
          {j.by === "llm" && <span className="block pt-1 text-[11px]">판정 모델: {j.model}</span>}
        </p>
      )}
    </>
  );
}

/** 사람 피드백 (F6): 좋아요/싫어요 + 별점 + 메모 */
export function FeedbackBar({ id }: { id: string }) {
  const r = useRecord(id);
  const f = r?.feedback;
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState(f?.note ?? "");
  if (!r) return null;

  return (
    <div className="order-2 mt-1 w-full border-t border-line pt-2">
      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-sub">이 답이 도움이 됐나요?</span>
        {(["up", "down"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={f?.thumb === t}
            aria-label={t === "up" ? "좋아요" : "싫어요"}
            onClick={() => setFeedback(id, { thumb: f?.thumb === t ? null : t })}
            className={`flex h-11 w-11 items-center justify-center rounded-full text-lg ${f?.thumb === t ? "bg-accent-bg" : "hover:bg-surface"}`}
          >
            {t === "up" ? "👍" : "👎"}
          </button>
        ))}
        <span className="ml-1 flex" role="radiogroup" aria-label="별점">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={f?.stars === n}
              aria-label={`별 ${n}개`}
              onClick={() => setFeedback(id, { stars: f?.stars === n ? 0 : n })}
              className={`flex h-11 w-8 items-center justify-center text-xl ${(f?.stars ?? 0) >= n ? "text-accent" : "text-line"}`}
            >
              ★
            </button>
          ))}
        </span>
        <button type="button" onClick={() => setNoteOpen((o) => !o)} className="min-h-11 px-2 text-sub underline underline-offset-2">
          {f?.note ? "메모 고치기" : "메모"}
        </button>
      </div>
      {noteOpen && (
        <form
          className="mt-1 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setFeedback(id, { note: note.trim() });
            setNoteOpen(false);
          }}
        >
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder="예: 대체 운동이 하나 빠졌어요"
            className="h-11 min-w-0 flex-1 rounded-xl border border-line px-3 text-[16px]"
            aria-label="피드백 메모"
          />
          <button type="submit" className="h-11 rounded-xl bg-night px-3 font-bold text-white">
            저장
          </button>
        </form>
      )}
    </div>
  );
}
