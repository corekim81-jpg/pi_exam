/**
 * 예제 09: 요청 취소 (AbortController)
 *
 * AbortController를 사용해 스트리밍 중인 요청을 취소합니다.
 * 취소된 후 부분 응답을 컨텍스트에 추가하여 대화를 재개합니다.
 *
 * 이벤트 구분:
 *  - done.reason  : "stop" | "length" | "toolUse"  (정상 완료)
 *  - error.reason : "aborted" | "error"             (취소/오류)
 */

import 'dotenv/config';
import { getModel, stream, type Context } from '@earendil-works/pi-ai';

const model = getModel('anthropic', 'claude-haiku-4-5-20251001');

// ── 1. 타임아웃 후 취소하고 재개 ────────────────────────────────────────────
async function runAbortAndResume() {
  console.log('\n=== [AbortController] 타임아웃 취소 & 재개 ===\n');

  const context: Context = {
    messages: [
      {
        role: 'user',
        content: '한국의 4대 명절을 각각 3문장씩 자세히 설명해 주세요.',
        timestamp: Date.now()
      }
    ]
  };

  const controller = new AbortController();

  // 1.5초 후 자동 취소
  const timeout = setTimeout(() => {
    console.log('\n\n⏱ 1.5초 타임아웃 — 요청 취소!');
    controller.abort();
  }, 1500);

  const s = stream(model, context, { signal: controller.signal });

  let charCount = 0;
  let wasAborted = false;

  console.log('응답: ');

  for await (const event of s) {
    if (event.type === 'text_delta') {
      console.log(event.delta);
      charCount += event.delta.length;
    }
    if (event.type === 'done') {
      // done 이벤트: "stop" | "length" | "toolUse"
      console.log(`\n완료 이유: ${event.reason}`);
    }
    if (event.type === 'error') {
      // error 이벤트: "aborted" | "error"
      if (event.reason === 'aborted') wasAborted = true;
      console.log(`\n${event.reason === 'aborted' ? '취소됨' : '오류'}: ${event.error.errorMessage ?? ''}`);
    }
  }

  clearTimeout(timeout);
  console.log(`\n수신된 글자 수: ${charCount}`);

  if (wasAborted) {
    // 부분 응답을 컨텍스트에 추가 (s.result()는 partial 메시지 반환)
    const partialMsg = await s.result();
    context.messages.push(partialMsg);
    context.messages.push({
      role: 'user',
      content: '계속 설명해 주세요.',
      timestamp: Date.now()
    });

    console.log('\n--- 재개 요청 ---\n');

    const s2 = stream(model, context);

    console.log('재개 응답: ');
    for await (const event of s2) {
      if (event.type === 'text_delta') console.log(event.delta);
      if (event.type === 'done') console.log(`\n완료: ${event.reason}`);
    }
  }
}

// ── 2. 즉시 취소 (요청 보내기 전 abort) ────────────────────────────────────
async function runImmediateAbort() {
  console.log('\n\n=== [AbortController] 즉시 취소 ===\n');

  const context: Context = {
    messages: [{ role: 'user', content: '안녕하세요?', timestamp: Date.now() }]
  };

  const controller = new AbortController();
  controller.abort();

  const s = stream(model, context, { signal: controller.signal });

  for await (const event of s) {
    if (event.type === 'done') console.log(`완료: ${event.reason}`);
    if (event.type === 'error') console.log(`${event.reason}`);
  }

  const result = await s.result();
  console.log('stopReason:', result.stopReason);
}

// await runAbortAndResume();
await runImmediateAbort();
