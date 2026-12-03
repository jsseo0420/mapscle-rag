import { useState } from "react";
import { clearHistory, disagreement, exportJson, useHistory, type HistoryRecord } from "../app/history";
import { isGroundedAnswer } from "../rag/judge";
import { Sheet } from "./Sheet";

const STATUS_KO: Record<string, string> = {
  answered: "답변",
  refused: "규칙 거절",
  "evidence-only": "근거만",
  aborted: "멈춤",
  error: "오류",
};

function verdictOf(r: HistoryRecord) {
  return r.judge && r.judge.status === "ok" ? r.judge.verdict : undefined;
}

function avg(xs: number[]) {
  return xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : "-";
}

/** 기록 화면: 자동 판정과 사람 피드백을 나란히 보고 JSON으로 내보낸다 */
export function HistorySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const list = useHistory();
  const [confirmClear, setConfirmClear] = useState(false);
  const sorted = [...list].sort((a, b) => disagreement(b) - disagreement(a) || b.createdAt - a.createdAt);

  const answered = list.filter((r) => r.status === "answered");
  const judged = answered.map(verdictOf).filter((v): v is NonNullable<typeof v> => !!v);
  const grounded = answered.filter((r) => isGroundedAnswer(verdictOf(r), r.citations)).length;
  const rated = list.filter((r) => r.feedback?.stars);
  const thumbs = list.filter((r) => r.feedback?.thumb);
  const ups = thumbs.filter((r) => r.feedback?.thumb === "up").length;

  return (
    <Sheet open={open} title="답변 기록" onClose={onClose}>
      <div className="space-y-4 text-sm">
        <p className="text-xs text-sub">이 브라우저에만 저장돼요. 다른 사람의 기록은 보이지 않아요.</p>

        <dl className="grid grid-cols-2 gap-2">
          {[
            ["전체 질문", `${list.length}개`],
            ["근거 있는 답", answered.length ? `${grounded} / ${answered.length}` : "-"],
            ["평균 근거성 (자동)", avg(judged.map((v) => v.grounded))],
            ["평균 자연스러움 (자동)", avg(judged.map((v) => v.fluency))],
            ["평균 별점 (사람)", avg(rated.map((r) => r.feedback!.stars))],
            ["좋아요 비율 (사람)", thumbs.length ? `${Math.round((ups / thumbs.length) * 100)}%` : "-"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-surface p-3">
              <dt className="text-xs text-sub">{k}</dt>
              <dd className="mt-0.5 text-lg font-bold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-sub">
          "근거 있는 답" = 자동 근거성 4 이상이고 인용 번호가 모두 맞는 답. 자동 판정과 사람 평가가 많이 어긋나는 답을 위에 보여 줘요.
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!list.length}
            onClick={() => exportJson(list)}
            className="h-11 rounded-xl bg-accent px-4 font-bold text-on-accent disabled:bg-line disabled:text-sub"
          >
            JSON 내보내기
          </button>
          {confirmClear ? (
            <>
              <button
                type="button"
                onClick={() => {
                  clearHistory();
                  setConfirmClear(false);
                }}
                className="h-11 rounded-xl bg-night px-4 font-bold text-white"
              >
                {list.length}개 모두 지우기
              </button>
              <button type="button" onClick={() => setConfirmClear(false)} className="h-11 rounded-xl border border-line px-4">
                취소
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!list.length}
              onClick={() => setConfirmClear(true)}
              className="h-11 rounded-xl border border-line px-4 disabled:text-sub"
            >
              기록 지우기
            </button>
          )}
        </div>

        {list.length === 0 ? (
          <p className="rounded-xl bg-surface p-4 text-center text-sub">아직 기록이 없어요. 질문을 하면 여기에 쌓여요.</p>
        ) : (
          <ul className="space-y-2">
            {sorted.map((r) => {
              const v = verdictOf(r);
              const f = r.feedback;
              const d = disagreement(r);
              return (
                <li key={r.id} className={`rounded-xl border p-3 ${d >= 3 ? "border-accent bg-accent-bg" : "border-line"}`}>
                  <p className="font-bold">{r.question}</p>
                  <p className="mt-0.5 text-xs text-sub">
                    {new Date(r.createdAt).toLocaleString("ko-KR")} · {STATUS_KO[r.status]} · {r.model ?? r.engine}
                  </p>
                  {r.answer && <p className="mt-1 line-clamp-2 text-ink/80">{r.answer}</p>}
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-white p-2 ring-1 ring-line">
                      <p className="font-bold text-sub">자동 판정</p>
                      {v ? (
                        <p className="mt-0.5">
                          {v.refused ? (v.shouldRefuse ? "알맞은 거절" : "불필요한 거절?") : `근거 ${v.grounded} · 문장 ${v.fluency}`}
                          <br />
                          인용 {r.citations ? (r.citations.valid ? "유효" : "문제 있음") : "-"}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-sub">{r.judge?.status === "failed" ? "판정 실패" : r.judge?.status === "pending" ? "판정 중" : "없음"}</p>
                      )}
                    </div>
                    <div className="rounded-lg bg-white p-2 ring-1 ring-line">
                      <p className="font-bold text-sub">사람 피드백</p>
                      {f && (f.thumb || f.stars || f.note) ? (
                        <p className="mt-0.5">
                          {f.thumb === "up" ? "👍" : f.thumb === "down" ? "👎" : ""} {f.stars ? "★".repeat(f.stars) : ""}
                          {f.note && <span className="block text-sub">“{f.note}”</span>}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-sub">없음</p>
                      )}
                    </div>
                  </div>
                  {d >= 3 && <p className="mt-2 text-xs font-bold text-accent-strong">자동 판정과 사람 평가가 크게 달라요</p>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
