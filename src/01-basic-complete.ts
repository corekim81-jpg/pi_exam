/**
 * 예제 01: 기본 complete() / stream() 사용법
 *
 * complete()  - 응답 전체를 한 번에 반환 (비스트리밍)
 * stream()    - 토큰 단위 스트리밍, AsyncIterable 이터레이터 반환
 *
 * 주의: UserMessage는 timestamp 필드가 필수입니다.
 */

import 'dotenv/config';
import { getModel, complete, stream, type Context } from '@earendil-works/pi-ai';

const model = getModel('anthropic', 'claude-haiku-4-5-20251001');

// ── 1. complete(): 응답 전체를 한 번에 받기 ─────────────────────────────────
async function runComplete() {
  console.log('\n=== [complete()] 비스트리밍 요청 ===\n');

  const context: Context = {
    systemPrompt: '당신은 친절한 한국어 어시스턴트입니다.',
    messages: [
      { role: 'user', content: '피타고라스 정리를 한 문장으로 설명해 주세요.', timestamp: Date.now() }
    ]
  };

  const response = await complete(model, context);

  for (const block of response.content) {
    if (block.type === 'text') {
      console.log('응답:', block.text);
    }
  }

  // stopReason: stop | length | toolUse | error | aborted
  console.log('\nstopReason:', response.stopReason);

  // 다음 요청을 위해 컨텍스트에 어시스턴트 응답 추가
  context.messages.push(response);
  context.messages.push({ role: 'user', content: '예시를 하나 들어 주세요.', timestamp: Date.now() });

  const followUp = await complete(model, context);
  for (const block of followUp.content) {
    if (block.type === 'text') {
      console.log('\n후속 응답:', block.text);
    }
  }
}

// ── 2. stream(): 토큰 단위로 스트리밍 ────────────────────────────────────────
async function runStream() {
  console.log('\n=== [stream()] 스트리밍 요청 ===\n');

  const context: Context = {
    messages: [
      { role: 'user', content: '1부터 5까지 각 숫자의 제곱을 나열해 주세요.', timestamp: Date.now() }
    ]
  };

  const s = stream(model, context);

  console.log('스트리밍 응답: ');

  for await (const event of s) {
    if (event.type === 'text_delta') {
      console.log(event.delta);
    }
    if (event.type === 'done') {
      console.log(`\n\n완료 이유: ${event.reason}`);
    }
  }

  const finalMsg = await s.result();
  console.log('최종 메시지 stopReason:', finalMsg.stopReason);
}

await runComplete();
await runStream();
