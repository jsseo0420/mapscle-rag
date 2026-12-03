import type { LoadProgress } from "../app/loader";

const mb = (b: number) => (b / 1024 / 1024).toFixed(1);

/** 첫 방문 다운로드 안내 (F8). 캐시가 있으면 짧게 "불러오는 중"만 보여 준다 */
export function DownloadCard({ progress, onRetry }: { progress: LoadProgress | null; onRetry: () => void }) {
  if (progress?.stage === "ready") return null;
  if (progress?.stage === "error") {
    return (
      <div role="alert" className="rounded-2xl border border-accent-soft bg-accent-bg p-4 text-sm">
        <p className="font-bold text-accent-strong">검색 모델을 불러오지 못했어요</p>
        <p className="mt-1 text-sub">인터넷 연결을 확인하고 다시 시도해 주세요. ({progress.error})</p>
        <button type="button" onClick={onRetry} className="mt-3 h-11 rounded-xl bg-accent px-4 font-bold text-on-accent">
          다시 시도
        </button>
      </div>
    );
  }
  const loaded = progress?.loaded ?? 0;
  const total = progress?.total ?? 0;
  const pct = total ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
  const cached = progress?.cached;

  return (
    <div className="rounded-2xl border border-line bg-surface p-4 text-sm" aria-live="polite">
      <p className="font-bold">{cached ? "검색 모델을 불러오고 있어요" : "처음 한 번만 검색 모델을 받아요"}</p>
      <p className="mt-1 text-sub">
        {cached
          ? "지난번에 받아 둔 파일을 쓰고 있어요."
          : "약 120MB예요. 받은 뒤에는 이 브라우저에 저장돼서 다음부터 바로 열려요. 모바일 데이터라면 와이파이를 권해요."}
      </p>
      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="다운로드 진행률"
      >
        <div className="h-full bg-accent transition-[width]" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-sub tabular-nums">
        {total ? `${mb(loaded)} / ${mb(total)}MB · ${pct}%` : "준비하고 있어요…"}
      </p>
    </div>
  );
}
