/**
 * 예제 05: 추론 / 사고 (Thinking / Reasoning)
 *
 * 내부 추론(thinking) 블록을 지원하는 모델에서
 * 사고 과정을 받아 출력하는 방법을 보여 줍니다.
 *
 * Anthropic: thinkingEnabled + thinkingBudgetTokens
 * OpenAI:    reasoningEffort ('low' | 'medium' | 'high')
 * Google:    thinking.enabled + thinking.budgetTokens
 */

import 'dotenv/config';
import { getModel, complete, stream, completeSimple, type Context } from '@earendil-works/pi-ai';

// ── 1. Anthropic Claude — extended thinking ───────────────────────────────
async function runAnthropicThinking() {
  const model = getModel('anthropic', 'claude-sonnet-4-5');

  if (!model.reasoning) {
    console.log(`[건너뜀] ${model.id}은(는) 추론 모드를 지원하지 않습니다.`);
    return;
  }

  console.log(`\n=== [Anthropic Thinking] ${model.id} ===\n`);

  const context: Context = {
    messages: [
      {
        role: 'user',
        content: '다음 수학 문제를 단계적으로 풀어 주세요: 방정식 x² - 5x + 6 = 0 의 해를 구하세요.',
        timestamp: Date.now()
      }
    ]
  };

  // completeSimple: 추론 강도를 문자열로 지정하는 단순 인터페이스
  const response = await completeSimple(model, context, { reasoning: 'medium' });

  for (const block of response.content) {
    if (block.type === 'thinking') {
      console.log('💭 [내부 사고 과정]\n', block.thinking, '\n');
    }
    if (block.type === 'text') {
      console.log('📝 [최종 답변]\n', block.text);
    }
  }
}

// ── 2. Anthropic — 스트리밍으로 thinking 실시간 수신 ─────────────────────
async function runAnthropicThinkingStream() {
  const model = getModel('anthropic', 'claude-sonnet-4-5');

  if (!model.reasoning) return;

  console.log(`\n=== [Anthropic Thinking Stream] ${model.id} ===\n`);

  const context: Context = {
    messages: [
      {
        role: 'user',
        content: '1+1+1+...+1 (100개)의 합을 구하세요. 반드시 사고 과정을 보여 주세요.',
        timestamp: Date.now()
      }
    ]
  };

  const s = stream(model, context, {
    thinkingEnabled: true,
    thinkingBudgetTokens: 2000
  });

  let inThinking = false;

  for await (const event of s) {
    switch (event.type) {
      case 'thinking_start':
        inThinking = true;
        console.log('\n💭 [사고 시작]\n');
        break;
      case 'thinking_delta':
        if (inThinking) console.log(event.delta);
        break;
      case 'thinking_end':
        inThinking = false;
        console.log('\n[사고 완료]\n\n');
        break;
      case 'text_delta':
        console.log(event.delta);
        break;
      case 'done':
        console.log(`\n\n완료: ${event.reason}`);
        break;
      case 'error':
        console.error(`오류: ${event.reason}`, event.error.errorMessage);
        break;
    }
  }
}

// ── 3. OpenAI — reasoning effort ─────────────────────────────────────────
async function runOpenAIReasoning() {
  let model;
  try {
    model = getModel('openai', 'o4-mini');
  } catch {
    console.log('\n[건너뜀] OpenAI 추론 모델을 찾을 수 없습니다.');
    return;
  }

  if (!model.reasoning) {
    console.log(`[건너뜀] ${model.id}은(는) 추론 모드를 지원하지 않습니다.`);
    return;
  }

  console.log(`\n=== [OpenAI Reasoning] ${model.id} ===\n`);

  const context: Context = {
    messages: [
      {
        role: 'user',
        content: '피보나치 수열의 10번째 항을 계산하세요.',
        timestamp: Date.now()
      }
    ]
  };

  const response = await complete(model, context, {
    reasoningEffort: 'medium'
  });

  for (const block of response.content) {
    if (block.type === 'text') {
      console.log('답변:', block.text);
    }
  }
}

// await runAnthropicThinking();
await runAnthropicThinkingStream();
// await runOpenAIReasoning();
