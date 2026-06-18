/**
 * 예제 11: 가상(Faux) 프로바이더로 단위 테스트
 *
 * registerFauxProvider()를 사용하면 실제 API 없이도
 * 스트리밍, 도구 호출, 사고 블록을 시뮬레이션할 수 있습니다.
 *
 * 주의:
 *  - Tool (pi-ai)는 스키마만 정의합니다. execute 함수는 포함되지 않습니다.
 *  - 도구 실행 로직은 애플리케이션이 직접 구현합니다.
 *  - ToolResultMessage는 toolCallId 기준으로 개별 메시지입니다.
 */

import 'dotenv/config';
import {
  registerFauxProvider,
  fauxAssistantMessage,
  fauxText,
  fauxThinking,
  fauxToolCall,
  complete,
  stream,
  validateToolCall,
  Type,
  StringEnum,
  type Context,
  type Tool
} from '@earendil-works/pi-ai';

// ── 1. 기본 텍스트 응답 테스트 ───────────────────────────────────────────
async function testBasicText() {
  console.log('\n=== [Faux] 기본 텍스트 응답 ===\n');

  const registration = registerFauxProvider({ tokensPerSecond: 100 });

  registration.setResponses([
    fauxAssistantMessage([
      fauxText('안녕하세요! 저는 가상 어시스턴트입니다.')
    ], { stopReason: 'stop' })
  ]);

  const model = registration.getModel();
  const context: Context = {
    messages: [{ role: 'user', content: '안녕하세요?', timestamp: Date.now() }]
  };

  const response = await complete(model, context);

  for (const block of response.content) {
    if (block.type === 'text') {
      console.log('응답:', block.text);
      console.assert(
        block.text === '안녕하세요! 저는 가상 어시스턴트입니다.',
        '텍스트 응답 불일치!'
      );
    }
  }

  console.log('✓ 기본 텍스트 테스트 통과');
  registration.unregister();
}

// ── 2. 도구 호출 시뮬레이션 ──────────────────────────────────────────────
async function testToolCalling() {
  console.log('\n=== [Faux] 도구 호출 시뮬레이션 ===\n');

  // Tool은 스키마만 정의 (execute 없음)
  const weatherTool: Tool = {
    name: 'get_weather',
    description: '날씨 조회',
    parameters: Type.Object({
      city: Type.String(),
      units: StringEnum(['celsius', 'fahrenheit'])
    })
  };

  // 도구 실행 로직은 애플리케이션이 직접 구현
  async function executeWeather(city: string): Promise<string> {
    return `${city}: 맑음, 22°C`;
  }

  const registration = registerFauxProvider();

  registration.setResponses([
    // 1차: 도구 호출
    fauxAssistantMessage([
      fauxToolCall('get_weather', { city: '서울', units: 'celsius' })
    ], { stopReason: 'toolUse' }),
    // 2차: 도구 결과 후 최종 텍스트
    fauxAssistantMessage([
      fauxText('서울 날씨는 맑고 22°C입니다.')
    ], { stopReason: 'stop' })
  ]);

  const model = registration.getModel();
  const context: Context = {
    messages: [{ role: 'user', content: '서울 날씨 알려 주세요.', timestamp: Date.now() }],
    tools: [weatherTool]
  };

  while (true) {
    const response = await complete(model, context);
    context.messages.push(response);

    if (response.stopReason !== 'toolUse') {
      for (const block of response.content) {
        if (block.type === 'text') {
          console.log('최종 응답:', block.text);
          console.assert(block.text.includes('서울'), '서울 언급 없음!');
        }
      }
      break;
    }

    // 도구 호출 처리: 개별 ToolResultMessage
    for (const block of response.content) {
      if (block.type !== 'toolCall') continue;

      const args = validateToolCall(context.tools!, block) as { city: string };
      const result = await executeWeather(args.city);
      console.log(`도구 실행: ${block.name}(city=${args.city}) → ${result}`);

      context.messages.push({
        role: 'toolResult',
        toolCallId: block.id,
        toolName: block.name,
        content: [{ type: 'text', text: result }],
        isError: false,
        timestamp: Date.now()
      });
    }
  }

  console.log('✓ 도구 호출 테스트 통과');
  registration.unregister();
}

// ── 3. 사고 블록 시뮬레이션 ──────────────────────────────────────────────
async function testThinking() {
  console.log('\n=== [Faux] 사고 블록 시뮬레이션 ===\n');

  const registration = registerFauxProvider({ tokensPerSecond: 200 });

  registration.setResponses([
    fauxAssistantMessage([
      fauxThinking('2 + 2를 계산합니다. 답은 4입니다.'),
      fauxText('2 더하기 2는 4입니다.')
    ], { stopReason: 'stop' })
  ]);

  const model = registration.getModel();
  const context: Context = {
    messages: [{ role: 'user', content: '2 + 2는?', timestamp: Date.now() }]
  };

  const s = stream(model, context);
  let thinkingText = '';
  let responseText = '';

  for await (const event of s) {
    if (event.type === 'thinking_delta') thinkingText += event.delta;
    if (event.type === 'text_delta') responseText += event.delta;
  }

  console.log('사고 내용:', thinkingText);
  console.log('최종 응답:', responseText);

  console.assert(thinkingText.includes('4'), '사고에 답 없음!');
  console.assert(responseText.includes('4'), '응답에 답 없음!');

  console.log('✓ 사고 블록 테스트 통과');
  registration.unregister();
}

// ── 4. 스트리밍 토큰 속도 제어 ──────────────────────────────────────────
async function testStreamSpeed() {
  console.log('\n=== [Faux] 스트리밍 속도 제어 ===\n');

  const registration = registerFauxProvider({ tokensPerSecond: 50 });

  registration.setResponses([
    fauxAssistantMessage([
      fauxText('이것은 느린 스트리밍 테스트입니다. 각 토큰이 천천히 도착합니다.')
    ], { stopReason: 'stop' })
  ]);

  const model = registration.getModel();
  const context: Context = {
    messages: [{ role: 'user', content: '느리게 응답해 주세요.', timestamp: Date.now() }]
  };

  const start = Date.now();
  const s = stream(model, context);

  console.log('스트리밍: ');
  for await (const event of s) {
    if (event.type === 'text_delta') console.log(event.delta);
  }

  console.log(`\n소요 시간: ${Date.now() - start}ms`);
  console.log('✓ 스트리밍 속도 테스트 완료');

  registration.unregister();
}

// await testBasicText();
// await testToolCalling();
// await testThinking();
await testStreamSpeed();

console.log('\n모든 테스트 완료!');
