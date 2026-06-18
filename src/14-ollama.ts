/**
 * 예제 14: 로컬 Ollama 서버 연동
 *
 * Pi의 openai-completions API를 사용해 로컬 Ollama 서버와 통신합니다.
 * Ollama는 OpenAI 호환 API를 제공하므로 커스텀 Model 객체로 연동 가능합니다.
 *
 * 사전 조건:
 *  - .env 에 OLLAMA_BASE_URL=http://192.168.0.42:11434 설정 (기본값 사용 가능)
 *  - Ollama 서버가 실행 중이어야 합니다.
 *
 * 실행: npx tsx src/14-ollama.ts
 */

import 'dotenv/config';
import {
  stream,
  complete,
  validateToolCall,
  Type,
  type Model,
  type Context,
  type Tool,
} from '@earendil-works/pi-ai';

const OLLAMA_BASE = process.env.OLLAMA_BASE_URL ?? 'http://192.168.0.42:11434';
const OLLAMA_V1_URL = `${OLLAMA_BASE}/v1`;
// Ollama는 인증이 없지만 Pi(내부적으로 OpenAI SDK)는 빈 문자열을 거부함
const OLLAMA_API_KEY = 'ollama';
const STREAM_OPTS = { apiKey: OLLAMA_API_KEY };

// ── Ollama 커스텀 Model 생성 헬퍼 ────────────────────────────────────────────
function ollamaModel(
  modelId: string,
  opts: { contextWindow?: number; maxTokens?: number; input?: ('text' | 'image')[] } = {}
): Model<'openai-completions'> {
  return {
    id: modelId,
    name: `Ollama / ${modelId}`,
    api: 'openai-completions',
    provider: 'ollama',
    baseUrl: OLLAMA_V1_URL,
    reasoning: false,
    input: opts.input ?? ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: opts.contextWindow ?? 8192,
    maxTokens: opts.maxTokens ?? 4096,
    compat: {
      supportsStore: false,           // Ollama 미지원
      supportsDeveloperRole: false,   // 표준 'system' 역할 사용
      supportsReasoningEffort: false,
      supportsUsageInStreaming: true, // 최신 Ollama 지원
      maxTokensField: 'max_tokens',  // Ollama는 max_tokens 사용
      supportsStrictMode: false,      // 일부 모델 미지원
    },
  };
}

// ── 0. Ollama 설치 모델 목록 조회 (Ollama REST API) ──────────────────────────
async function listModels() {
  console.log(`\n=== [Ollama] 설치된 모델 목록 (${OLLAMA_BASE}) ===\n`);
  try {
    const res = await fetch(`${OLLAMA_BASE}/api/tags`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json() as {
      models: { name: string; size: number; modified_at: string }[]
    };
    if (data.models.length === 0) {
      console.log('  (설치된 모델 없음)');
    } else {
      console.log('  이름'.padEnd(35) + '크기');
      console.log('  ' + '-'.repeat(50));
      for (const m of data.models) {
        const gb = (m.size / 1024 / 1024 / 1024).toFixed(1);
        console.log(`  ${m.name.padEnd(33)} ${gb} GB`);
      }
    }
  } catch (err) {
    console.log(`  ⚠ Ollama 서버에 연결할 수 없습니다: ${err instanceof Error ? err.message : err}`);
    console.log(`    OLLAMA_BASE_URL 환경 변수를 확인해 주세요. (현재: ${OLLAMA_BASE})`);
  }
  console.log();
}

// ── 1. 기본 스트리밍 ──────────────────────────────────────────────────────────
async function runStreaming() {
  console.log('=== [Ollama] 스트리밍 — qwen3:8b ===\n');

  const model = ollamaModel('qwen3:8b', { contextWindow: 40960, maxTokens: 1024 });
  const context: Context = {
    systemPrompt: '당신은 간결한 한국어 어시스턴트입니다. 답변은 2~3문장으로 짧게 해 주세요.',
    messages: [
      { role: 'user', content: '서울의 특징을 알려 주세요.', timestamp: Date.now() }
    ]
  };

  process.stdout.write('응답: ');
  const s = stream(model, context, STREAM_OPTS);
  for await (const event of s) {
    if (event.type === 'text_delta') process.stdout.write(event.delta);
    if (event.type === 'error') console.error(`\n오류: ${event.reason}`);
  }
  const msg = await s.result();
  console.log(`\n(입력 ${msg.usage.input}토큰 / 출력 ${msg.usage.output}토큰)\n`);
}

// ── 2. 멀티턴 대화 ────────────────────────────────────────────────────────────
async function runMultiTurn() {
  console.log('=== [Ollama] 멀티턴 대화 — llama3.1:latest ===\n');

  const model = ollamaModel('llama3.1:latest', { contextWindow: 131072, maxTokens: 512 });
  const context: Context = {
    systemPrompt: '당신은 간결한 한국어 어시스턴트입니다.',
    messages: []
  };

  const turns = [
    '숫자 1, 2, 3을 알려 주세요.',
    '그 숫자들의 합은?',
    '합을 2배 하면?',
  ];

  for (const userText of turns) {
    context.messages.push({ role: 'user', content: userText, timestamp: Date.now() });
    process.stdout.write(`사용자: ${userText}\n어시스턴트: `);

    const s = stream(model, context, STREAM_OPTS);
    for await (const event of s) {
      if (event.type === 'text_delta') process.stdout.write(event.delta);
    }
    const reply = await s.result();
    context.messages.push(reply);
    console.log('\n');
  }
}

// ── 3. 모델 비교 ─────────────────────────────────────────────────────────────
async function runModelComparison() {
  console.log('=== [Ollama] 모델 비교 ===\n');

  const question = '인공지능이란 무엇인가요? 한 문장으로만 답해 주세요.';
  const candidates = ['qwen3:8b', 'llama3.1:latest', 'gemma3:latest'];

  for (const modelId of candidates) {
    const model = ollamaModel(modelId, { maxTokens: 200 });
    const context: Context = {
      messages: [{ role: 'user', content: question, timestamp: Date.now() }]
    };

    try {
      process.stdout.write(`[${modelId}]\n  `);
      const s = stream(model, context, STREAM_OPTS);
      for await (const event of s) {
        if (event.type === 'text_delta') process.stdout.write(event.delta);
      }
      console.log('\n');
    } catch (err) {
      console.log(`  오류: ${err instanceof Error ? err.message : err}\n`);
    }
  }
}

// ── 4. 도구 호출 — qwen3:8b ───────────────────────────────────────────────────
async function runToolCalling() {
  console.log('=== [Ollama] 도구 호출 — qwen3:8b ===\n');

  const calcTool: Tool = {
    name: 'calculate',
    description: '수학 수식을 계산하여 숫자 결과를 반환합니다.',
    parameters: Type.Object({
      expression: Type.String({ description: '계산할 수식 (예: 2 + 3 * 4)' })
    })
  };

  const model = ollamaModel('qwen3:8b', { contextWindow: 40960, maxTokens: 512 });
  const context: Context = {
    systemPrompt: 'You are a math assistant. Use the calculate tool for arithmetic.',
    messages: [
      { role: 'user', content: '123 곱하기 456을 계산해 주세요.', timestamp: Date.now() }
    ],
    tools: [calcTool]
  };

  let iterations = 0;
  while (iterations++ < 5) {
    const response = await complete(model, context, STREAM_OPTS);
    context.messages.push(response);

    if (response.stopReason !== 'toolUse') {
      for (const block of response.content) {
        if (block.type === 'text') console.log('최종 답변:', block.text);
      }
      break;
    }

    for (const block of response.content) {
      if (block.type !== 'toolCall') continue;
      console.log(`도구 호출: ${block.name}(${JSON.stringify(block.arguments)})`);

      let resultText: string;
      let isError = false;
      try {
        const args = validateToolCall(context.tools!, block) as { expression: string };
        const safe = args.expression.replace(/[^0-9+\-*/().\s]/g, '');
        // eslint-disable-next-line no-new-func
        const result = Function(`'use strict'; return (${safe})`)();
        resultText = `${args.expression} = ${result}`;
        console.log('결과:', resultText);
      } catch (err) {
        resultText = err instanceof Error ? err.message : String(err);
        isError = true;
        console.log('도구 오류:', resultText);
      }

      context.messages.push({
        role: 'toolResult',
        toolCallId: block.id,
        toolName: block.name,
        content: [{ type: 'text', text: resultText }],
        isError,
        timestamp: Date.now()
      });
    }
  }
  console.log();
}

// await listModels();
// await runStreaming();
await runMultiTurn();
await runModelComparison();
// await runToolCalling();

console.log('모든 Ollama 예제 완료!');
