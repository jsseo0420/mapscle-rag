# 맵슬 운동 도우미 (MAPSCLE RAG 챗봇)

헬스 입문자가 **기구 사용법·자세·주의사항**과 **부위별·대체 운동**을 물으면, [MAPSCLE(맵슬) 도감](https://ai-agent-mainquest1-health.vercel.app) 자료로만 답하고 답마다 원문 출처를 보여 주는 브라우저 RAG 챗봇입니다.

- 배포: https://jsseo0420.github.io/mapscle-rag/
- 기획: [PRD.md](PRD.md) · 청크 규칙: [docs/chunk-schema.md](docs/chunk-schema.md) · 평가: [eval/results.md](eval/results.md)

## 평가 문항별 근거 위치 (Main Quest 4)

| 평가 문항 | 충족 내용 | 근거 위치 |
|---|---|---|
| **1. 자기 도메인 RAG 챗봇 기획** | 문제 정의, 타겟 유저, 근거 자료 계획(자료·라이선스·처리 흐름), PRD 질문 ①~⑧, 비목표, 수용 기준 | [PRD.md](PRD.md) 0~4장, 10~11장 |
| **2. 근거 자료 수집·벡터스토어** | 출처 URL이 붙은 사실 단위 청크 239개, ID 규칙(`mapscle:lat-pulldown#steps`), multilingual-e5-small로 미리 계산한 정적 벡터, 브라우저에서 질문 임베딩, 첫 방문 진행률·캐시 | [docs/chunk-schema.md](docs/chunk-schema.md), [public/data/](public/data/), [scripts/build-chunks.ts](scripts/build-chunks.ts), [scripts/embed.ts](scripts/embed.ts) |
| **3. RAG 파이프라인** | 검색(코사인 + BM25 하이브리드) → 프롬프트 조립(청크 ID·URL·섹션 보존, 날짜 규칙) → 스트리밍 생성(멈추기) → 출처 칩·근거 보기 | [src/rag/search.ts](src/rag/search.ts), [prompt.ts](src/rag/prompt.ts), [engines.ts](src/rag/engines.ts), [pipeline.ts](src/rag/pipeline.ts) |
| └ 약한 근거 규칙 | 근거 약함 임계값, 범위 밖·통증·도감에 없는 운동·도감과 다른 기구는 LLM 호출 없이 안내 카드, "근거 약함·인용 없음" 경고 배지 | [src/rag/search.ts](src/rag/search.ts), [refusal.ts](src/rag/refusal.ts), [PRD.md](PRD.md) 5장 |
| **4. 답변 품질 판정·실험** | LLM-as-a-Judge(근거성과 자연스러움을 따로) + 규칙 판정(인용 유효성), 판정자 검증(근거 없는 문장 20개 심어 20/20 검출), 사람 피드백(👍👎·별점·메모)을 앱의 "기록" 화면에서 자동 판정과 나란히 보기·JSON 내보내기 | [src/rag/judge.ts](src/rag/judge.ts), [src/app/history.ts](src/app/history.ts), [eval/results.md](eval/results.md) 4·7절 |
| └ 루브릭·세팅별 성능 표 | 자기 루브릭, 검색 세팅 표(벡터/BM25/하이브리드 α·k·쿼리 확장), 엔진 × 프롬프트 9개 세팅 표, 실패 답변의 원인 단계 정리 | [eval/rubric.md](eval/rubric.md), [eval/results.md](eval/results.md) 1~5절 |
| **5. 배포·새로운 시도** | GitHub Pages 배포, 배포 주소에서 수용 기준 A1~A7 재확인 | 배포 주소(위), [eval/acceptance.md](eval/acceptance.md) |
| └ 확장 | Gemini vs Ollama(qwen3 4b·14b) 비교, 쿼리 확장·메타데이터 가산점, 근거 모달·검색 단계 공개·경고 배지, 모바일 반응형·첫 방문 다운로드 안내, 피드백으로 개선하는 사이클 2회(v1 → v2 → v3) | [eval/results.md](eval/results.md) 3·6·8절 |

- 엔진 비교는 평가 세트로 엔진별 성능을 나란히 잰 표로 했다. 앱 화면은 설정에서 엔진을 바꿔 쓰는 방식이다.
- 사람 피드백은 배포 사이트에서 받은 5건이라 표본이 작아, 일치율 대신 사례 분석과 개선 사이클로 연결했다.

## 어떻게 동작하나요

```
질문 ─▶ 질문 임베딩 (브라우저, multilingual-e5-small)
     ─▶ 질문 분석: 쿼리 확장 · 운동/부위/의도 감지 · 범위 밖 판별
     ─▶ 하이브리드 검색: 0.7×코사인 + 0.3×BM25 + 메타데이터 가산점 → 상위 5개
     ─▶ 판단: 통증·범위 밖·도감에 없는 운동·근거 약함이면 안내 카드 (LLM 호출 없음)
     ─▶ 프롬프트 조립: [n] 번호 + 청크 ID·URL·섹션 보존, 인용·거절 규칙
     ─▶ 생성: Gemini 또는 Ollama 스트리밍 (멈추기 가능)
     ─▶ 출처 칩 · 근거 보기(검색 단계·점수·원문 링크) · 자동 판정 배지 · 사람 피드백
```

| 폴더 | 내용 |
|---|---|
| `src/rag/` | 검색·프롬프트·엔진·인용·판정. React에 의존하지 않는 순수 TS (MAPSCLE로 옮길 부분) |
| `src/app/`, `src/components/` | 화면, 설정·기록 저장소(localStorage), 임베딩 워커 |
| `scripts/` | 도감 스냅샷 → 청크 → 벡터 생성, 터미널 질문 도구 |
| `data/` | 도감 스냅샷, 새로 쓴 운동 6개 |
| `public/data/` | 정적 벡터스토어 (`chunks.json`, `vectors.bin`) |
| `eval/` | 평가 세트(튜닝용 42 + 확인용 24), 루브릭, 실험 스크립트와 결과 |

## 처음 써 보기 (배포 주소)

1. https://jsseo0420.github.io/mapscle-rag/ 를 엽니다. 처음 한 번만 검색 모델(약 120MB)을 받고, 다음부터는 브라우저에 저장된 파일을 씁니다.
2. 엔진을 설정하지 않으면 **근거만 보기** 모드로, 검색된 도감 내용과 출처를 그대로 보여 줍니다.
3. AI 답변을 보려면 오른쪽 위 ⚙에서 엔진을 고릅니다.
   - **Gemini**: [Google AI Studio](https://aistudio.google.com/apikey)에서 받은 키를 넣습니다. 키는 그 브라우저의 localStorage에만 저장되고 Google로만 보냅니다.
   - **Ollama**: 아래처럼 내 PC에 Ollama를 켜 둡니다.

## Ollama로 쓰기 (내 PC, 무료)

1. [Ollama](https://ollama.com)를 설치하고 모델을 받습니다.

   ```bash
   ollama pull qwen3:4b-instruct   # 기본 (약 2.5GB)
   ollama pull qwen3:14b           # 선택: 더 좋은 답, 약 9GB, GPU 12GB 권장
   ```

   `qwen3:4b` 태그는 생각 과정을 항상 출력하는 모델이라 답에 영어 생각이 섞입니다. `qwen3:4b-instruct`를 쓰세요.

2. **CORS 설정 (`OLLAMA_ORIGINS`)**: 배포된 웹페이지가 내 PC의 Ollama(`http://localhost:11434`)를 부르려면, Ollama가 그 사이트 주소를 허용해야 합니다. 개발 서버(`http://localhost:5173`)는 기본으로 허용되므로 이 설정이 필요 없습니다.

   **Windows (PowerShell)**

   ```powershell
   [Environment]::SetEnvironmentVariable("OLLAMA_ORIGINS", "https://jsseo0420.github.io", "User")
   ```

   작업 표시줄 트레이의 Ollama를 **완전히 종료한 뒤 다시 실행**해야 적용됩니다.

   **macOS**

   ```bash
   launchctl setenv OLLAMA_ORIGINS "https://jsseo0420.github.io"
   ```

   Ollama 앱을 종료했다가 다시 엽니다.

   **Linux (systemd)**

   ```bash
   sudo systemctl edit ollama.service
   # [Service] 아래에 추가
   # Environment="OLLAMA_ORIGINS=https://jsseo0420.github.io"
   sudo systemctl daemon-reload && sudo systemctl restart ollama
   ```

   임시로 터미널에서만 쓰려면 `OLLAMA_ORIGINS=https://jsseo0420.github.io ollama serve` 처럼 실행해도 됩니다.

3. 앱의 ⚙ 설정에서 **Ollama**를 고르고 **연결 확인**을 누릅니다. "연결됐어요"가 나오면 끝입니다.

**연결이 안 될 때**
- 브라우저가 "로컬 네트워크의 기기에 접근"을 물으면 허용해 주세요.
- Chrome·Edge·Firefox는 https 페이지에서 `http://localhost` 호출을 허용하지만, Safari는 막습니다. Safari에서는 Gemini를 쓰세요.
- `curl http://localhost:11434/api/tags`로 Ollama가 켜져 있는지 확인하세요.

## 개발

```bash
npm install
npm run dev            # http://localhost:5173
npm run build          # 타입 검사 + 정적 빌드 (dist/)
```

### 근거 자료 다시 만들기

```bash
npm run data:snapshot  # MAPSCLE 원본 앱에서 도감 데이터 스냅샷 (원본은 읽기만, MAPSCLE_DIR로 경로 지정)
npm run data           # 청크 + 새로 쓴 운동 원문 페이지 + 벡터
```

### 터미널에서 질문 하나 돌려 보기

```bash
npm run ask -- "랫풀다운 자리 없으면 뭐 해?" --engine ollama --model qwen3:4b-instruct --strict
npm run ask -- "벤치프레스 할 때 조심할 거" --engine gemini
npm run ask -- "등 운동 뭐 있어?" --engine none     # 근거만 보기
```

Gemini를 쓰는 스크립트는 `.env.local`의 `GEMINI_API_KEY`를 읽습니다. [.env.example](.env.example)을 `.env.local`로 복사해 키를 넣으세요. `.env.local`은 커밋되지 않습니다. 배포된 웹앱에는 어떤 키도 들어 있지 않습니다.

### 평가

```bash
npm run eval:retrieval            # 검색 실험 (튜닝용 세트)
npm run eval:retrieval -- holdout # 검색 실험 (확인용 세트)
npm run eval:answers              # 엔진·프롬프트·검색 세팅별 답변 실험 + 판정 (오래 걸림, 캐시로 이어서 실행)
```

결과는 [eval/results.md](eval/results.md)에 정리되어 있습니다.

## 자료와 라이선스

- MAPSCLE 도감 운동 41개: 본인 저작물. 출처 칩이 도감 기구 상세 페이지로 연결됩니다.
- 기본 운동 6개(스쿼트·데드리프트·풀업·푸시업·런지·플랭크): [free-exercise-db](https://github.com/yuhonas/free-exercise-db)(Unlicense, 퍼블릭 도메인)의 정보만 참고해 한국어로 새로 썼습니다. 영어 원문과 사진은 쓰지 않았고, 원문 페이지는 `public/exercises/`에 있습니다.
- 임베딩 모델: [Xenova/multilingual-e5-small](https://huggingface.co/Xenova/multilingual-e5-small) (MIT)
