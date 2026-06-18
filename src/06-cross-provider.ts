/**
 * 예제 06: 크로스 프로바이더 핸드오프 (Cross-Provider Handoff)
 *
 * Claude가 생성한 대화 컨텍스트를 그대로 GPT-4o 에 전달합니다.
 * Pi는 메시지 포맷을 자동으로 변환하므로 코드 변경 없이 전환됩니다.
 *
 * thinking 블록은 <thinking>...</thinking> 텍스트로 자동 변환됩니다.
 */

import 'dotenv/config';
import { getModel, complete, type Context } from '@earendil-works/pi-ai';

async function run() {
  // ── 1단계: Claude로 첫 번째 응답 생성 ─────────────────────────────────
  const claude = getModel('anthropic', 'claude-haiku-4-5-20251001');

  const context: Context = {
    systemPrompt: '당신은 수학 교사입니다. 간결하게 답하세요.',
    messages: [
      {
        role: 'user',
        content: '이차방정식의 근의 공식을 설명해 주세요.',
        timestamp: Date.now()
      }
    ]
  };

  console.log(`\n[1단계] ${claude.id} 로 응답 생성 중...\n`);

  const claudeResponse = await complete(claude, context);
  context.messages.push(claudeResponse);

  for (const block of claudeResponse.content) {
    if (block.type === 'text') {
      console.log(`Claude 답변:\n${block.text}\n`);
    }
  }

  // ── 2단계: 같은 컨텍스트로 GPT-4o 에 후속 질문 ──────────────────────
  const gpt = getModel('openai', 'gpt-4o-mini');

  context.messages.push({
    role: 'user',
    content: '방금 설명한 공식을 사용해서 x² - 5x + 6 = 0 을 풀어 주세요.',
    timestamp: Date.now()
  });

  console.log(`[2단계] ${gpt.id} 로 핸드오프...\n`);

  const gptResponse = await complete(gpt, context);

  for (const block of gptResponse.content) {
    if (block.type === 'text') {
      console.log(`GPT 답변:\n${block.text}\n`);
    }
  }

  // ── 3단계: 다시 Claude로 검증 ─────────────────────────────────────────
  context.messages.push(gptResponse);
  context.messages.push({
    role: 'user',
    content: '위 풀이가 맞는지 검토해 주세요.',
    timestamp: Date.now()
  });

  console.log(`[3단계] ${claude.id} 로 검증...\n`);

  const verifyResponse = await complete(claude, context);

  for (const block of verifyResponse.content) {
    if (block.type === 'text') {
      console.log(`Claude 검증:\n${block.text}\n`);
    }
  }

  console.log(`총 메시지 수: ${context.messages.length}`);
}

await run();
