# Pi 라이브러리 종합 예제 프로젝트

`@earendil-works/pi-ai` 및 `@earendil-works/pi-agent-core` 라이브러리의 주요 기능을 직접 실행하며 배울 수 있는 예제 모음입니다.

## 개요

[Pi](https://pi.dev/)는 OpenAI·Anthropic·Google 등 30개 이상의 LLM 프로바이더를 단일 API로 통합하는 에이전트 하네스(harness)입니다.  
이 프로젝트는 두 핵심 패키지의 기능을 예제 코드로 정리합니다.

| 패키지 | 역할 |
|---|---|
| `@earendil-works/pi-ai` | 멀티 프로바이더 LLM 호출, 스트리밍, 도구 호출, 비전, 이미지 생성 |
| `@earendil-works/pi-agent-core` | 상태 관리 에이전트, 이벤트 스트림, 도구 실행, 조종(steering) |

---

## 프로젝트 구조

```
pi_exam/
├── README.md                       ← 이 파일
├── package.json
├── tsconfig.json
├── .env.example                    ← API 키 환경 변수 예시
└── src/
    ├── 01-basic-complete.ts        ← complete() · stream() 기본 사용법
    ├── 02-streaming.ts             ← 스트리밍 이벤트 세부 처리
    ├── 03-tool-calling.ts          ← 도구 호출 (TypeBox 스키마)
    ├── 04-vision.ts                ← 이미지 입력 (비전 모델)
    ├── 05-thinking.ts              ← 추론/사고(Thinking) 모드
    ├── 06-cross-provider.ts        ← 멀티 프로바이더 핸드오프
    ├── 07-agent.ts                 ← Agent 클래스 & 이벤트 스트림
    ├── 08-context-serialization.ts ← 대화 컨텍스트 직렬화·복원
    ├── 09-abort-cancel.ts          ← AbortController로 요청 취소
    ├── 10-image-generation.ts      ← 이미지 생성 API
    ├── 11-faux-testing.ts          ← 가상(Faux) 프로바이더로 단위 테스트
    ├── 12-model-discovery.ts       ← 프로바이더·모델 탐색 API
    ├── 13-chatbot.ts               ← 도구 포함 대화형 챗봇 완성 예제
    └── 14-ollama.ts                ← 로컬 Ollama 서버 연동 (API 키 불필요)
```

---

## 빠른 시작

### 1. 의존성 설치

```bash
npm install
```

### 2. 환경 변수 설정

```bash
cp .env.example .env
```

`.env` 파일을 열어 사용할 프로바이더의 API 키를 입력합니다.

```env
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
GEMINI_API_KEY=AIza...
```

### 3. 개별 예제 실행

```bash
# 기본 complete 예제
npx tsx src/01-basic-complete.ts

# 스트리밍 예제
npx tsx src/02-streaming.ts

# 도구 호출 예제
npx tsx src/03-tool-calling.ts

# 대화형 챗봇 (가장 종합적인 예제)
npx tsx src/13-chatbot.ts
```

---

## 예제 설명

### 01 · 기본 complete / stream

`complete()`는 응답 전체를 한 번에 반환하고, `stream()`은 토큰 단위로 스트리밍합니다.  
두 방식의 차이와 `stopReason` 확인 방법을 보여 줍니다.

### 02 · 스트리밍 이벤트 세부 처리

`stream()` 이터레이터에서 발생하는 모든 이벤트 타입을 처리합니다.

| 이벤트 | 설명 |
|---|---|
| `start` | 스트림 시작, 초기 메시지 구조 수신 |
| `text_start / text_delta / text_end` | 텍스트 블록 스트리밍 |
| `thinking_start / thinking_delta / thinking_end` | 내부 추론 블록 |
| `toolcall_start / toolcall_delta / toolcall_end` | 도구 호출 인수 스트리밍 |
| `done` | 완료 (stop · length · toolUse · error · aborted) |
| `error` | 오류 발생 |

### 03 · 도구 호출 (Tool Calling)

TypeBox 스키마로 타입 안전한 도구를 정의하고, 모델이 도구를 호출할 때 결과를 `toolResult` 메시지로 반환하는 루프를 구현합니다.

```typescript
const weatherTool: Tool = {
  name: 'get_weather',
  description: '도시 이름으로 현재 날씨를 조회합니다',
  parameters: Type.Object({
    city: Type.String({ description: '도시 이름' }),
    units: StringEnum(['celsius', 'fahrenheit'])
  }),
  execute: async ({ city, units }) => { /* ... */ }
};
```

### 04 · 비전 (Vision)

이미지 파일을 base64로 인코딩하여 멀티모달 메시지에 첨부합니다.  
`model.input.includes('image')` 로 비전 지원 여부를 먼저 확인합니다.

### 05 · 추론 / 사고 (Thinking)

`reasoning` 플래그를 지원하는 모델에서 내부 사고 과정을 받아 출력합니다.  
Anthropic · OpenAI · Google 각각의 옵션 차이를 보여 줍니다.

### 06 · 크로스 프로바이더 핸드오프

Claude가 생성한 대화 컨텍스트를 그대로 GPT-4o 에 전달하여 이어 받는 예제입니다.  
`thinking` 블록은 `<thinking>` 태그 텍스트로 자동 변환됩니다.

### 07 · Agent 클래스

`@earendil-works/pi-agent-core`의 `Agent`를 사용해 상태를 유지하면서 여러 번 프롬프트를 보냅니다.  
이벤트(`agent_start`, `turn_start`, `message_update`, `tool_execution_end`, …)를 구독하는 방법을 보여 줍니다.

### 08 · 컨텍스트 직렬화

`Context` 객체를 JSON으로 직렬화하여 파일에 저장하고, 나중에 읽어 다른 모델로 대화를 이어가는 방법을 보여 줍니다.

### 09 · 요청 취소 (AbortController)

`AbortController`로 스트리밍 중인 요청을 취소하고 부분 응답을 컨텍스트에 추가하여 대화를 재개합니다.

### 10 · 이미지 생성

`getImageModel()` · `generateImages()` API로 텍스트 프롬프트에서 이미지를 생성하고 파일로 저장합니다.

### 11 · 가상 프로바이더 (Faux) 테스트

`registerFauxProvider()`로 실제 API 없이 단위 테스트를 작성합니다.  
스트리밍, 도구 호출, 사고 블록을 미리 설정한 응답으로 시뮬레이션합니다.

### 12 · 모델 탐색 API

`getProviders()` · `getModels()` · `getModel()`로 지원하는 모든 프로바이더와 모델을 탐색하고  
컨텍스트 윈도우 · 비전 지원 · 추론 지원 여부를 표 형태로 출력합니다.

### 13 · 대화형 챗봇 (종합 예제)

- 날씨, 계산기, 시간 조회 세 가지 도구 포함  
- 스트리밍 출력  
- 도구 실행 루프  
- 대화 히스토리 유지  
- 세션 파일 저장/불러오기  
- Ctrl+C 로 안전하게 종료  

### 14 · 로컬 Ollama 서버 연동

Pi에는 Ollama 기본 프로바이더가 없지만, Ollama는 **OpenAI 호환 API**를 제공합니다.  
`openai-completions` API 타입으로 커스텀 `Model` 객체를 생성하면 로컬 LLM을 Pi에서 직접 사용할 수 있습니다.

```typescript
const model: Model<'openai-completions'> = {
  id: 'qwen3:8b',
  name: 'Ollama / qwen3:8b',
  api: 'openai-completions',
  provider: 'ollama',
  baseUrl: 'http://192.168.0.42:11434/v1',   // Ollama OpenAI 호환 엔드포인트
  reasoning: false,
  input: ['text'],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 40960,
  maxTokens: 4096,
  compat: {
    supportsStore: false,
    supportsDeveloperRole: false,
    supportsReasoningEffort: false,
    maxTokensField: 'max_tokens',   // Ollama는 max_tokens 사용
    supportsStrictMode: false,
  },
};

// apiKey는 빈 문자열이 아닌 임의 문자열 전달 (Ollama는 인증 없음)
const s = stream(model, context, { apiKey: 'ollama' });
```

예제 내용:
1. Ollama REST API(`/api/tags`)로 설치 모델 목록 조회  
2. `qwen3:8b` 스트리밍 출력  
3. `llama3.1:latest` 멀티턴 대화  
4. 세 모델 동시 비교 (qwen3, llama3.1, gemma3)  
5. `qwen3:8b` 도구 호출 (계산기)  

**환경 변수:**

```env
OLLAMA_BASE_URL=http://192.168.0.42:11434   # 기본값, 변경 가능
```

실행:
```bash
npx tsx src/14-ollama.ts
# 또는
npm run 14
```

---

## 지원 프로바이더 (주요)

| 프로바이더 | 환경 변수 | 주요 모델 |
|---|---|---|
| Anthropic | `ANTHROPIC_API_KEY` | claude-sonnet-4-20250514 |
| OpenAI | `OPENAI_API_KEY` | gpt-4o, gpt-4o-mini |
| Google | `GEMINI_API_KEY` | gemini-2.0-flash |
| Groq | `GROQ_API_KEY` | llama-3.3-70b-versatile |
| DeepSeek | `DEEPSEEK_API_KEY` | deepseek-chat |
| Mistral | `MISTRAL_API_KEY` | mistral-large-latest |
| OpenRouter | `OPENROUTER_API_KEY` | (다양한 모델) |
| Ollama (로컬) | `OLLAMA_BASE_URL` (선택) | qwen3:8b, llama3.1, gemma3, … |

---

## 라이선스

MIT — [earendil-works/pi](https://github.com/earendil-works/pi)
