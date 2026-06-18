/**
 * 예제 03: 도구 호출 (Tool Calling)
 *
 * TypeBox 스키마로 도구를 정의하고, 모델이 도구를 호출하면
 * 실행 후 결과를 ToolResultMessage로 돌려주는 루프를 구현합니다.
 *
 * 구분:
 *  - Tool (pi-ai)       : { name, description, parameters } 스키마만 정의
 *  - AgentTool (pi-agent-core): Tool 확장 + execute 함수 포함
 *
 * pi-ai의 complete/stream 루프에서는 Tool 스키마만 모델에 전달하고,
 * 실제 실행 로직은 애플리케이션이 직접 구현합니다.
 */

import 'dotenv/config';
import {
  getModel,
  complete,
  validateToolCall,
  Type,
  StringEnum,
  type Context,
  type Tool
} from '@earendil-works/pi-ai';

const model = getModel('anthropic', 'claude-haiku-4-5-20251001');

// ── 도구 스키마 정의 (Tool from pi-ai는 스키마만 포함) ───────────────────────

const getWeatherTool: Tool = {
  name: 'get_weather',
  description: '도시 이름으로 현재 날씨(온도, 상태)를 가져옵니다.',
  parameters: Type.Object({
    city: Type.String({ description: '조회할 도시 이름 (한국어 또는 영어)' }),
    units: StringEnum(['celsius', 'fahrenheit'], { default: 'celsius' })
  })
};

const calculatorTool: Tool = {
  name: 'calculator',
  description: '기본 사칙연산을 계산합니다.',
  parameters: Type.Object({
    expression: Type.String({ description: '계산할 수식 (예: "2 + 3 * 4")' })
  })
};

// ── 도구 실행 함수 (애플리케이션 책임) ───────────────────────────────────────
async function executeTool(name: string, args: Record<string, unknown>): Promise<string> {
  if (name === 'get_weather') {
    const { city, units = 'celsius' } = args as { city: string; units?: string };
    const db: Record<string, { temp: number; condition: string }> = {
      서울: { temp: 22, condition: '맑음' },
      부산: { temp: 25, condition: '구름 조금' },
      도쿄: { temp: 28, condition: '흐림' },
      Seoul: { temp: 22, condition: '맑음' }
    };
    const data = db[city] ?? { temp: 20, condition: '데이터 없음' };
    const isFahrenheit = units === 'fahrenheit';
    const temp = isFahrenheit ? Math.round(data.temp * 9 / 5 + 32) : data.temp;
    const unit = isFahrenheit ? '°F' : '°C';
    return `${city} 날씨: ${temp}${unit}, ${data.condition}`;
  }

  if (name === 'calculator') {
    const { expression } = args as { expression: string };
    const safe = expression.replace(/[^0-9+\-*/().\s]/g, '');
    const result: number = Function(`'use strict'; return (${safe})`)() as number;
    return `${expression} = ${result}`;
  }

  throw new Error(`알 수 없는 도구: ${name}`);
}

// ── 도구 호출 루프 ───────────────────────────────────────────────────────────
async function runWithTools(userMessage: string) {
  console.log(`\n사용자: ${userMessage}\n`);

  const context: Context = {
    systemPrompt: '당신은 도움이 되는 어시스턴트입니다. 필요하다면 도구를 사용하세요.',
    messages: [
      { role: 'user', content: userMessage, timestamp: Date.now() }
    ],
    tools: [getWeatherTool, calculatorTool]
  };

  while (true) {
    const response = await complete(model, context);
    context.messages.push(response);

    if (response.stopReason !== 'toolUse') {
      for (const block of response.content) {
        if (block.type === 'text') {
          console.log(`\n어시스턴트: ${block.text}`);
        }
      }
      break;
    }

    // 각 toolCall에 대해 개별 ToolResultMessage 추가
    for (const block of response.content) {
      if (block.type !== 'toolCall') continue;

      console.log(`\n[도구 호출] ${block.name}(${JSON.stringify(block.arguments)})`);

      let resultText: string;
      let isError = false;

      try {
        const validatedArgs = validateToolCall(context.tools!, block);
        resultText = await executeTool(block.name, validatedArgs as Record<string, unknown>);
      } catch (err) {
        resultText = err instanceof Error ? err.message : String(err);
        isError = true;
      }

      console.log(`[도구 결과] ${resultText}`);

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
}

await runWithTools('서울과 도쿄의 날씨를 알려 주세요.');
await runWithTools('(123 + 456) * 7 을 계산하고, 서울 날씨도 알려 주세요.');
