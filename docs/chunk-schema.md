# 청크 스키마와 ID 규칙

근거 자료를 **사실 단위 청크**로 나눈 규칙이다. 생성 결과는 `public/data/chunks.json`(청크)과 `public/data/vectors.bin`(벡터)이고, 타입은 [`src/rag/types.ts`](../src/rag/types.ts)에 있다.

## 만드는 순서

```bash
npm run data:snapshot   # MAPSCLE 원본 앱에서 도감 데이터를 읽어 data/source/mapscle.json 으로 고정 (원본은 읽기만)
npm run data:chunks     # 스냅샷 + data/extra-exercises.ko.json → public/data/chunks.json
npm run data:embed      # 같은 임베딩 모델로 벡터 계산 → public/data/vectors.bin, chunks.json에 model·dim·version 기록
```

`npm run data`는 뒤의 두 단계를 한 번에 실행한다. 스냅샷은 도감이 바뀌었을 때만 다시 뜬다.

## 청크 한 개

```json
{
  "id": "mapscle:lat-pulldown#steps",
  "url": "https://ai-agent-mainquest1-health.vercel.app/equipment/lat-pulldown",
  "title": "랫풀다운 머신",
  "section": "steps",
  "sectionKo": "운동 자세",
  "text": "랫풀다운 머신 · 운동 자세\n1) ...\n2) ...",
  "source": "mapscle",
  "license": "MAPSCLE 자체 저작물",
  "exercise": "lat-pulldown",
  "muscles": ["lats", "biceps", "rear-delt"],
  "groups": ["back"],
  "equipmentType": "machine"
}
```

| 필드 | 뜻 |
|---|---|
| `id` | 고유 ID. 아래 규칙. 평가 세트의 정답으로 쓰이므로 바꾸지 않는다 |
| `url` | 원문 주소. 출처 칩이 이 주소로 연결된다 |
| `title` | 운동 이름(또는 "등 운동" 같은 부위 이름) |
| `section` / `sectionKo` | 섹션 코드와 화면용 한국어 이름 |
| `text` | 검색·프롬프트에 들어가는 본문. **첫 줄은 항상 `제목 · 섹션`**이라 청크 하나만 봐도 무엇인지 안다 |
| `source` | `mapscle`(도감 원문) / `fedb`(참고 자료로 새로 쓴 운동) / `group`(도감에서 계산한 부위 목록) |
| `license` | 출처 칩·근거 모달에 표시할 라이선스 안내 |
| `exercise` | 운동 slug. 부위 목록 청크에는 없다 |
| `muscles` | 관련 근육 ID(주동근 + 보조근). 도감 15개 근육 ID만 쓴다 |
| `groups` | 부위 ID. 운동 청크는 **주동근 기준**이라 "등 운동" 필터가 보조근으로 흐려지지 않는다 |
| `equipmentType` | `machine` / `free-weight` / `bodyweight` |
| `referenceUrl` | (새로 쓴 운동만) 참고한 free-exercise-db 항목. 근거 보기에서 "참고 자료" 링크로 원문과 따로 보여 준다 |

## ID 규칙: `<source>:<key>#<section>`

| 형태 | 예 | 출처 URL |
|---|---|---|
| `mapscle:<slug>#<section>` | `mapscle:leg-press#cautions` | `https://ai-agent-mainquest1-health.vercel.app/equipment/<slug>` |
| `fedb:<slug>#<section>` | `fedb:barbell-squat#steps` | 이 저장소가 만든 원문 페이지 `https://jsseo0420.github.io/mapscle-rag/exercises/<slug>.html` (참고한 free-exercise-db 항목은 `referenceUrl`) |
| `group:<groupId>#list` | `group:back#list` | `https://ai-agent-mainquest1-health.vercel.app/equipment?group=<groupId>` |

- `slug`는 도감 규칙(소문자·하이픈)을 따른다. `fedb` slug: `barbell-squat`, `barbell-deadlift`, `pull-up`, `push-up`, `lunge`, `plank`.
- `groupId`: `chest`, `back`, `shoulders`, `arms`, `abs`, `legs`.
- 빌드 스크립트는 ID가 겹치면 실패한다.

## 섹션

| section | 내용 | 만드는 법 |
|---|---|---|
| `overview` | 영어 이름, 종류, 동작 종류, 주동근, 보조근, 운동 부위 | 도감 필드에서 생성. 동작 종류(프레스·플라이·당기기·스쿼트·힌지 등)는 운동 이름의 낱말로 정함 |
| `steps` | 운동 자세 (번호 목록) | 도감 `steps` |
| `cautions` | 주의사항 (하지 말아야 할 것) | 도감 `cautions` |
| `tips` | 요령 (이렇게 하면 더 좋다) | 도감 `tips` |
| `alternatives` | 같은 주동근을 쓰는 다른 운동 최대 6개 | 계산: 주동근이 하나라도 겹치는 운동 → 첫 주동근이 같으면 우선 → **동작 종류가 같으면 우선**(2026-12-03 사용자 피드백 반영) → 점수가 같으면 다른 기구 종류 우선 |
| `list` | 부위 근육, 그 부위를 주로 쓰는 운동, 보조로 쓰는 운동 | 계산: 주동근/보조근 기준 |

## 현재 빌드 (2026-12-03)

- 운동 47개(도감 41 + 새로 쓴 6) → 청크 **239개** (`mapscle` 203, `fedb` 30, `group` 6)
- 본문 길이: 최소 45자, 평균 124자, 최대 537자
- 임베딩: `Xenova/multilingual-e5-small` q8, 384차원, L2 정규화. 청크 앞에는 `passage: `, 질문 앞에는 `query: `를 붙인다([`src/rag/config.ts`](../src/rag/config.ts)).
- 벡터 파일 359KB, 청크 파일 약 180KB. 브라우저가 처음 받는 임베딩 모델 파일은 약 118MB(`model_quantized.onnx`).

## 새로 쓴 6개 운동 (`data/extra-exercises.ko.json`)

free-exercise-db(Unlicense)의 **정보**(주동근·동작 순서)만 참고해 도감 문체로 새로 썼다. 영어 원문 문장과 사진은 넣지 않았다. `npm run data:chunks`가 운동마다 원문 페이지(`public/exercises/<slug>.html`, 개요·자세·요령·주의사항·대체 운동 + 출처)를 함께 만들고, 청크 `url`은 이 페이지의 섹션 앵커로 연결된다. MAPSCLE 도감에 이 운동들이 추가되면 `url`만 도감 주소로 바꾸면 된다. 원 자료의 근육 분류는 도감 15개 근육으로 바꿨고, 원 자료에서 어색한 부분은 도감 기준으로 고쳤다(예: 데드리프트 주동근을 "허리"만이 아니라 둔근·햄스트링·척추기립근으로).
