/**
 * 예제 02: 스트리밍 이벤트 세부 처리
 *
 * stream() 이터레이터에서 발생하는 모든 이벤트 타입을 다룹니다.
 *
 * 이벤트 순서:
 *   start
 *   → text_start / text_delta / text_end
 *   → thinking_start / thinking_delta / thinking_end  (추론 모델)
 *   → toolcall_start / toolcall_delta / toolcall_end  (도구 호출 시)
 *   → done | error
 *
 * 주의:
 *  - done.reason 는 "stop" | "length" | "toolUse" 만 가능합니다.
 *  - "aborted" / "error" 는 error 이벤트에서 처리합니다.
 */

import 'dotenv/config';
import { getModel, stream, type Context } from '@earendil-works/pi-ai';

const model = getModel('anthropic', 'claude-haiku-4-5-20251001');

async function run() {
  const context: Context = {
    systemPrompt: '당신은 도움이 되는 어시스턴트입니다.',
    messages: [
      {
        role: 'user',
        content: '세계에서 가장 긴 강 세 개를 순위별로 알려 주세요.',
        timestamp: Date.now()
      }
    ]
  };

  const s = stream(model, context);

  for await (const event of s) {
    switch (event.type) {
      // ── 스트림 시작 ─────────────────────────────────────────────────────
      case 'start':
        // partial에 responseId가 있을 수 있음 (모델에 따라 다름)
        console.log('[start] 스트림 시작, responseId:', event.partial.responseId ?? '없음');
        break;

      // ── 텍스트 블록 ─────────────────────────────────────────────────────
      case 'text_start':
        console.log(`[text_start] 블록 #${event.contentIndex} 시작`);
        break;

      case 'text_delta':
        // process.stdout.write 는 터미널에서만 보임.
        // IDE 출력 패널에서도 보이려면 console.log 사용 (토큰마다 줄바꿈 발생)
        console.log(event.delta);
        break;

      case 'text_end':
        console.log(`\n[text_end] 블록 #${event.contentIndex} 완료 — 전체 길이: ${event.content.length}자`);
        break;

      // ── 사고(Thinking) 블록 — 추론 모델에서만 발생 ──────────────────────
      case 'thinking_start':
        console.log('[thinking_start] 내부 추론 시작');
        break;

      case 'thinking_delta':
        console.log(`[thinking] ${event.delta}`);
        break;

      case 'thinking_end':
        console.log('\n[thinking_end] 내부 추론 완료');
        break;

      // ── 도구 호출 블록 ──────────────────────────────────────────────────
      // toolcall_start: partial.content 마지막 블록에서 toolCall 이름 확인
      case 'toolcall_start': {
        const lastBlock = event.partial.content.at(-1);
        const toolName = lastBlock?.type === 'toolCall' ? lastBlock.name : '알 수 없음';
        console.log(`\n[toolcall_start] 도구: ${toolName}`);
        break;
      }

      case 'toolcall_delta':
        console.log('.');
        break;

      case 'toolcall_end':
        // event.toolCall에 최종 인수가 있음
        console.log(`\n[toolcall_end] 도구: ${event.toolCall.name}`, event.toolCall.arguments);
        break;

      // ── 완료 — reason은 "stop" | "length" | "toolUse" ──────────────────
      case 'done':
        console.log(`\n[done] 완료 이유: ${event.reason}`);
        break;

      // ── 오류 (취소 포함) — reason은 "aborted" | "error" ─────────────────
      case 'error':
        console.error(`[error] ${event.reason}:`, event.error.errorMessage ?? '알 수 없는 오류');
        break;
    }
  }

  const finalMsg = await s.result();
  console.log('\n최종 stopReason:', finalMsg.stopReason);
}

await run();
