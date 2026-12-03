// 설정 저장소. 모든 값은 이 브라우저의 localStorage에만 저장한다(서버로 보내지 않음).
// 화면 컴포넌트는 localStorage를 직접 만지지 않고 이 파일의 함수만 쓴다.
import { useCallback, useState } from "react";
import { createGemini, createOllama, GEMINI_MODELS, OLLAMA_DEFAULT, type Engine } from "../rag/engines";
import type { PromptVariant } from "../rag/prompt";
import { DEFAULT_SEARCH } from "../rag/search";

export type EngineChoice = "gemini" | "ollama" | "none";

export type Settings = {
  engine: EngineChoice;
  geminiKey: string;
  ollamaUrl: string;
  ollamaModel: string;
  variant: PromptVariant;
  k: number;
  alpha: number;
  judge: boolean;
};

const KEY = "mapscle-rag:settings";

export const DEFAULT_SETTINGS: Settings = {
  engine: "none",
  geminiKey: "",
  ollamaUrl: OLLAMA_DEFAULT.url,
  ollamaModel: OLLAMA_DEFAULT.model,
  variant: "strict",
  k: DEFAULT_SEARCH.k,
  alpha: DEFAULT_SEARCH.alpha,
  judge: true,
};

function read(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function write(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* 사생활 보호 모드 등에서는 저장하지 못해도 화면은 그대로 동작 */
  }
}

export function useSettings() {
  const [settings, setState] = useState<Settings>(read);
  const update = useCallback((patch: Partial<Settings>) => {
    setState((prev) => {
      const next = { ...prev, ...patch };
      write(next);
      return next;
    });
  }, []);
  return [settings, update] as const;
}

/** 설정으로 엔진을 만든다. 쓸 수 없으면 null(근거만 보기) */
export function engineFrom(s: Settings): Engine | null {
  if (s.engine === "gemini" && s.geminiKey.trim()) return createGemini(s.geminiKey.trim());
  if (s.engine === "ollama") return createOllama(s.ollamaUrl, s.ollamaModel);
  return null;
}

export function engineLabel(s: Settings): string {
  if (s.engine === "gemini") return s.geminiKey.trim() ? "Gemini" : "Gemini (키 없음)";
  if (s.engine === "ollama") return `Ollama · ${s.ollamaModel}`;
  return "근거만 보기";
}

/** 판정용 엔진. Gemini는 무료 한도를 아끼려고 가벼운 모델을 먼저 쓴다 */
export function judgeEngineFrom(s: Settings): Engine | null {
  if (s.engine === "gemini" && s.geminiKey.trim())
    return createGemini(s.geminiKey.trim(), [GEMINI_MODELS.fallback, GEMINI_MODELS.primary]);
  if (s.engine === "ollama") return createOllama(s.ollamaUrl, s.ollamaModel);
  return null;
}
