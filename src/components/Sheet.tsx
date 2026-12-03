import { useEffect, useRef, type ReactNode } from "react";

/** 아래에서 올라오는 시트. 바깥을 누르거나 Esc로 닫는다 */
export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-hidden rounded-t-2xl bg-white p-0 backdrop:bg-black/40 sm:mx-auto sm:mb-6 sm:max-w-lg sm:rounded-2xl"
    >
      {open && (
        <div className="flex max-h-[88dvh] flex-col">
          <div className="flex items-center justify-between border-b border-line px-4 py-2">
            <h2 className="text-base font-bold">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-xl text-sub hover:bg-surface"
              aria-label="닫기"
            >
              ✕
            </button>
          </div>
          <div className="overflow-y-auto px-4 pb-6 pt-3">{children}</div>
        </div>
      )}
    </dialog>
  );
}
