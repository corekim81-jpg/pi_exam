/**
 * 예제 07: Agent 클래스 & 이벤트 스트림
 *
 * @earendil-works/pi-agent-core 의 Agent 클래스를 사용합니다.
 * Agent는 대화 상태를 내부에 유지하며 이벤트를 구독해 UI를 업데이트합니다.
 *
 * 이벤트 흐름:
 *   agent_start → turn_start → message_start/update/end
 *               → tool_execution_start/update/end
 *               → turn_end → agent_end
 *
 * AgentTool vs Tool:
 *   - Tool (pi-ai)        : 스키마만 정의 { name, description, parameters }
 *   - AgentTool (pi-agent-core): Tool 확장 + label + execute(toolCallId, params, signal?)
 */

import 'dotenv/config';
import { getModel, Type } from '@earendil-works/pi-ai';
import { Agent } from '@earendil-works/pi-agent-core';
import type { AgentTool, AgentEvent } from '@earendil-works/pi-agent-core';

// ── AgentTool 정의 (execute 서명이 pi-ai Tool과 다름) ──────────────────────

const timeTool: AgentTool = {
  name: 'get_current_time',
  label: '현재 시각 조회',
  description: '현재 시각(한국 시간)을 반환합니다.',
  parameters: Type.Object({}),
  execute: async (_toolCallId, _params, _signal) => {
    const now = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
    console.log(`  [도구] get_current_time → ${now}`);
    return {
      content: [{ type: 'text' as const, text: `현재 한국 시간: ${now}` }],
      details: now
    };
  }
};

const echoTool: AgentTool = {
  name: 'echo',
  label: '텍스트 에코',
  description: '입력받은 텍스트를 그대로 반환합니다. 도구 호출 테스트용.',
  parameters: Type.Object({
    text: Type.String({ description: '반환할 텍스트' })
  }),
  execute: async (_toolCallId, params, _signal) => {
    const { text } = params as { text: string };
    console.log(`  [도구] echo → "${text}"`);
    return {
      content: [{ type: 'text' as const, text }],
      details: text
    };
  }
};

// ── Agent 생성 ───────────────────────────────────────────────────────────────
async function run() {
  const model = getModel('anthropic', 'claude-haiku-4-5-20251001');

  const agent = new Agent({
    initialState: {
      model,
      systemPrompt: '당신은 도움이 되는 어시스턴트입니다. 필요하면 도구를 사용하세요.',
      tools: [timeTool, echoTool]
    }
  });

  // ── 이벤트 구독 ─────────────────────────────────────────────────────────
  const unsubscribe = agent.subscribe(async (event: AgentEvent) => {
    switch (event.type) {
      case 'agent_start':
        console.log('\n[agent_start] 에이전트 시작');
        break;

      case 'turn_start':
        console.log('[turn_start] 새 LLM 턴 시작');
        break;

      case 'message_start':
        console.log('\n어시스턴트: ');
        break;

      case 'message_update':
        // assistantMessageEvent는 pi-ai의 AssistantMessageEvent 타입
        if (event.assistantMessageEvent.type === 'text_delta') {
          console.log(event.assistantMessageEvent.delta);
        }
        break;

      case 'message_end':
        console.log('\n');
        break;

      case 'tool_execution_start':
        console.log(`\n[tool_start] ${event.toolName}(${JSON.stringify(event.args)}) 실행 중...`);
        break;

      case 'tool_execution_update':
        console.log(`[tool_update] ${event.toolName}: 중간 결과 수신`);
        break;

      case 'tool_execution_end':
        console.log(`[tool_end] ${event.toolName} 완료 (isError: ${event.isError})`);
        break;

      case 'turn_end':
        console.log('[turn_end] 턴 완료\n');
        break;

      case 'agent_end':
        console.log('[agent_end] 에이전트 종료\n');
        break;
    }
  });

  // ── 프롬프트 전송 ────────────────────────────────────────────────────────
  console.log('--- 첫 번째 프롬프트 ---');
  console.log('사용자: 지금 몇 시인지 알려 주세요.\n');
  await agent.prompt('지금 몇 시인지 알려 주세요.');

  console.log('--- 두 번째 프롬프트 (컨텍스트 유지) ---');
  console.log('사용자: "안녕하세요"를 echo 도구로 돌려 주세요.\n');
  await agent.prompt('"안녕하세요"를 echo 도구로 돌려 주세요.');

  // ── 상태 확인 ──────────────────────────────────────────────────────────
  console.log('\n--- 현재 에이전트 상태 ---');
  console.log('총 메시지 수:', agent.state.messages.length);
  console.log('모델:', agent.state.model.id);
  console.log('실행 중:', agent.state.isStreaming);

  // ── 런타임 모델 전환 ────────────────────────────────────────────────────
  // console.log('\n--- 모델 전환 후 세 번째 프롬프트 ---');
  // try {
  //   agent.state.model = getModel('openai', 'gpt-4o-mini');
  //   console.log('모델 전환됨:', agent.state.model.id);
  // } catch {
  //   console.log('OpenAI 키 없음, 기존 모델 유지');
  // }

  console.log('사용자: 지금까지 대화를 한 줄로 요약해 주세요.\n');
  await agent.prompt('지금까지 대화를 한 줄로 요약해 주세요.');

  // ── 구독 해제 & 상태 초기화 ────────────────────────────────────────────
  unsubscribe();
  console.log('[구독 해제 완료]');

  agent.state.messages = [];
  console.log('메시지 초기화 후 메시지 수:', agent.state.messages.length);
}

await run();
