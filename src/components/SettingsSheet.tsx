import { useState } from "react";
import type { EngineChoice, Settings } from "../app/settings";
import { listOllamaModels } from "../rag/engines";
import { Sheet } from "./Sheet";

const ENGINES: { id: EngineChoice; name: string; desc: string }[] = [
  { id: "gemini", name: "Gemini", desc: "내 Gemini API 키로 답해요. 키는 이 브라우저에만 저장돼요." },
  { id: "ollama", name: "Ollama (내 컴퓨터)", desc: "내 PC에서 돌리는 무료 모델로 답해요. 설치와 OLLAMA_ORIGINS 설정이 필요해요." },
  { id: "none", name: "근거만 보기", desc: "AI 문장 없이 검색된 도감 내용과 출처만 보여 줘요." },
];

export function SettingsSheet({
  open,
  onClose,
  settings,
  update,
}: {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  update: (p: Partial<Settings>) => void;
}) {
  const [keyDraft, setKeyDraft] = useState("");
  const [ollamaState, setOllamaState] = useState<{ ok: boolean; text: string } | null>(null);

  async function checkOllama() {
    setOllamaState({ ok: true, text: "확인하고 있어요…" });
    try {
      const models = await listOllamaModels(settings.ollamaUrl);
      const has = models.includes(settings.ollamaModel) || models.includes(`${settings.ollamaModel}:latest`);
      setOllamaState(
        has
          ? { ok: true, text: `연결됐어요. ${settings.ollamaModel} 모델이 있어요.` }
          : {
              ok: false,
              text: `연결은 됐지만 ${settings.ollamaModel} 모델이 없어요. 터미널에서 ollama pull ${settings.ollamaModel}을 실행해 주세요. (있는 모델: ${models.join(", ") || "없음"})`,
            },
      );
    } catch {
      setOllamaState({
        ok: false,
        text: `연결하지 못했어요. Ollama를 켜고, OLLAMA_ORIGINS에 ${location.origin} 을 넣었는지 확인해 주세요. 자세한 방법은 README에 있어요.`,
      });
    }
  }

  return (
    <Sheet open={open} title="설정" onClose={onClose}>
      <div className="space-y-6 text-sm">
        <fieldset>
          <legend className="font-bold">답변 엔진</legend>
          <div className="mt-2 space-y-2">
            {ENGINES.map((e) => (
              <label
                key={e.id}
                className={`flex min-h-11 cursor-pointer gap-3 rounded-xl border p-3 ${settings.engine === e.id ? "border-accent bg-accent-bg" : "border-line"}`}
              >
                <input
                  type="radio"
                  name="engine"
                  className="mt-1 accent-[#ff4d2e]"
                  checked={settings.engine === e.id}
                  onChange={() => update({ engine: e.id })}
                />
                <span>
                  <span className="font-bold">{e.name}</span>
                  <span className="mt-0.5 block text-xs text-sub">{e.desc}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {settings.engine === "gemini" && (
          <section>
            <h3 className="font-bold">Gemini API 키</h3>
            {settings.geminiKey ? (
              <div className="mt-2 flex items-center gap-2">
                <p className="flex-1 text-sub">저장됨 (…{settings.geminiKey.slice(-4)})</p>
                <button type="button" onClick={() => update({ geminiKey: "" })} className="h-11 rounded-xl border border-line px-4">
                  키 지우기
                </button>
              </div>
            ) : (
              <form
                className="mt-2 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (keyDraft.trim()) update({ geminiKey: keyDraft.trim() });
                  setKeyDraft("");
                }}
              >
                <input
                  type="password"
                  autoComplete="off"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder="AIza로 시작하는 키"
                  className="h-11 min-w-0 flex-1 rounded-xl border border-line px-3"
                  aria-label="Gemini API 키"
                />
                <button type="submit" className="h-11 rounded-xl bg-accent px-4 font-bold text-on-accent">
                  저장
                </button>
              </form>
            )}
            <p className="mt-2 text-xs text-sub">
              키는{" "}
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="underline">
                Google AI Studio
              </a>
              에서 무료로 받을 수 있어요. 이 브라우저의 저장소에만 남고, 질문할 때 Google로만 보내요. 공용 PC에서는 쓰고 나서 지워 주세요.
            </p>
          </section>
        )}

        {settings.engine === "ollama" && (
          <section className="space-y-2">
            <h3 className="font-bold">Ollama 연결</h3>
            <label className="block">
              <span className="text-xs text-sub">주소</span>
              <input
                value={settings.ollamaUrl}
                onChange={(e) => update({ ollamaUrl: e.target.value })}
                className="mt-1 h-11 w-full rounded-xl border border-line px-3"
              />
            </label>
            <label className="block">
              <span className="text-xs text-sub">모델</span>
              <input
                value={settings.ollamaModel}
                onChange={(e) => update({ ollamaModel: e.target.value })}
                className="mt-1 h-11 w-full rounded-xl border border-line px-3"
              />
            </label>
            <button type="button" onClick={checkOllama} className="h-11 rounded-xl border border-line px-4 font-bold">
              연결 확인
            </button>
            {ollamaState && <p className={ollamaState.ok ? "text-ok" : "text-accent-strong"}>{ollamaState.text}</p>}
          </section>
        )}

        <details className="rounded-xl border border-line p-3">
          <summary className="min-h-6 cursor-pointer font-bold">고급 (실험용)</summary>
          <div className="mt-3 space-y-3">
            <label className="block">
              <span className="text-xs text-sub">근거 개수 (top-k): {settings.k}</span>
              <input type="range" min={3} max={8} value={settings.k} onChange={(e) => update({ k: Number(e.target.value) })} className="w-full accent-[#ff4d2e]" />
            </label>
            <label className="block">
              <span className="text-xs text-sub">코사인 비중 α: {settings.alpha.toFixed(2)} (나머지는 BM25)</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.alpha}
                onChange={(e) => update({ alpha: Number(e.target.value) })}
                className="w-full accent-[#ff4d2e]"
              />
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={settings.variant === "strict"}
                onChange={(e) => update({ variant: e.target.checked ? "strict" : "basic" })}
                className="accent-[#ff4d2e]"
              />
              엄격 인용 프롬프트 (모든 문장에 근거 번호)
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={settings.judge} onChange={(e) => update({ judge: e.target.checked })} className="accent-[#ff4d2e]" />
              답마다 자동 판정 (엔진을 한 번 더 불러요)
            </label>
          </div>
        </details>
      </div>
    </Sheet>
  );
}
