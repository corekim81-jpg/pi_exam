/**
 * 예제 13: 대화형 챗봇 (종합 예제)
 *
 * 다음 기능을 모두 포함하는 CLI 챗봇입니다:
 *  - 스트리밍 출력
 *  - 도구 호출 루프 (날씨, 계산기, 시간 조회)
 *  - 대화 히스토리 유지
 *  - 세션 파일 저장/불러오기
 *  - 런타임 모델 전환 (/model 명령)
 *  - Ctrl+C 로 안전하게 종료
 *
 * 실행: npx tsx src/13-chatbot.ts
 */

import { config } from 'dotenv';
import { resolve } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../.env') });
import * as readline from 'readline';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import {
  getModel,
  stream,
  validateToolCall,
  Type,
  StringEnum,
  type Context,
  type Tool,
  type Model
} from '@earendil-works/pi-ai';

const SESSION_FILE = 'chatbot_session.json';

// ── 도구 스키마 (Tool = 스키마만, execute 없음) ──────────────────────────────

const weatherTool: Tool = {
  name: 'get_weather',
  description: '도시 이름으로 현재 날씨를 조회합니다.',
  parameters: Type.Object({
    city: Type.String({ description: '도시 이름 (한국어 또는 영어)' }),
    units: StringEnum(['celsius', 'fahrenheit'], { default: 'celsius' })
  })
};

const calculatorTool: Tool = {
  name: 'calculator',
  description: '수학 수식을 계산합니다. (예: 3 * (2 + 4))',
  parameters: Type.Object({
    expression: Type.String({ description: '계산할 수식' })
  })
};

const timeTool: Tool = {
  name: 'get_time',
  description: '현재 날짜와 시간을 반환합니다.',
  parameters: Type.Object({
    timezone: Type.Optional(Type.String({ description: '타임존 (예: Asia/Seoul, UTC)' }))
  })
};

const tools: Tool[] = [weatherTool, calculatorTool, timeTool];

// ── 도구 실행 함수 ────────────────────────────────────────────────────────────
async function runTool(name: string, args: Record<string, unknown>): Promise<string> {
  if (name === 'get_weather') {
    const { city, units = 'celsius' } = args as { city: string; units?: string };
    const db: Record<string, { temp: number; cond: string }> = {
      서울: { temp: 22, cond: '맑음' }, 부산: { temp: 25, cond: '구름 조금' },
      제주: { temp: 27, cond: '비 조금' }, 도쿄: { temp: 28, cond: '흐림' }
    };
    const d = db[city] ?? { temp: 20, cond: '데이터 없음' };
    const t = units === 'fahrenheit' ? Math.round(d.temp * 9 / 5 + 32) : d.temp;
    const u = units === 'fahrenheit' ? '°F' : '°C';
    return `${city} 날씨: ${t}${u}, ${d.cond}`;
  }
  if (name === 'calculator') {
    const { expression } = args as { expression: string };
    const safe = expression.replace(/[^0-9+\-*/().\s]/g, '');
    const result: number = Function(`'use strict'; return (${safe})`)() as number;
    return `${expression} = ${result}`;
  }
  if (name === 'get_time') {
    const { timezone = 'Asia/Seoul' } = args as { timezone?: string };
    const now = new Date().toLocaleString('ko-KR', { timeZone: timezone });
    return `현재 시각 (${timezone}): ${now}`;
  }
  throw new Error(`알 수 없는 도구: ${name}`);
}

// ── 챗봇 클래스 ───────────────────────────────────────────────────────────────
class Chatbot {
  private context: Context;
  private model: Model<string>;
  private rl: readline.Interface;

  constructor() {
    this.model = getModel('anthropic', 'claude-haiku-4-5-20251001');
    this.context = this.loadSession() ?? {
      systemPrompt:
        '당신은 친절하고 유능한 한국어 어시스턴트입니다. ' +
        '날씨, 계산, 시간 조회 도구를 사용할 수 있습니다. 답변은 간결하게 해 주세요.',
      messages: [],
      tools
    };
    this.rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  }

  private saveSession() {
    // tools는 함수를 포함하므로 직렬화에서 제외
    const { tools: _t, ...rest } = this.context;
    writeFileSync(SESSION_FILE, JSON.stringify(rest, null, 2), 'utf-8');
    console.log(`\n💾 세션 저장됨: ${SESSION_FILE}`);
  }

  private loadSession(): Context | null {
    if (!existsSync(SESSION_FILE)) return null;
    try {
      const saved = JSON.parse(readFileSync(SESSION_FILE, 'utf-8')) as Omit<Context, 'tools'>;
      console.log(`\n📂 이전 세션 불러옴 (메시지 ${saved.messages.length}개)`);
      return { ...saved, tools };
    } catch {
      return null;
    }
  }

  private handleCommand(input: string): boolean {
    const cmd = input.trim().toLowerCase();

    if (cmd === '/exit' || cmd === '/quit') {
      this.saveSession();
      console.log('\n챗봇을 종료합니다.\n');
      this.rl.close();
      process.exit(0);
    }
    if (cmd === '/clear') {
      this.context.messages = [];
      console.log('대화 히스토리 초기화.\n');
      return true;
    }
    if (cmd === '/save') { this.saveSession(); return true; }
    if (cmd === '/history') {
      console.log(`\n--- 대화 히스토리 (${this.context.messages.length}개) ---`);
      this.context.messages.forEach((m, i) => {
        if (m.role === 'user') {
          const text = typeof m.content === 'string' ? m.content : '(멀티모달)';
          console.log(`[${i}] 사용자: ${text.slice(0, 60)}`);
        } else if (m.role === 'assistant') {
          const first = m.content.find(b => b.type === 'text') as { type: string; text: string } | undefined;
          console.log(`[${i}] 어시스턴트: ${(first?.text ?? '').slice(0, 60)}...`);
        } else if (m.role === 'toolResult') {
          console.log(`[${i}] 도구결과 [${m.toolName}]`);
        }
      });
      console.log();
      return true;
    }
    if (cmd.startsWith('/model ')) {
      const parts = cmd.slice(7).trim().split('/');
      if (parts.length === 2) {
        try {
          this.model = getModel(
            parts[0] as Parameters<typeof getModel>[0],
            parts[1] as Parameters<typeof getModel>[1]
          );
          console.log(`\n모델 전환됨: ${this.model.id}\n`);
        } catch {
          console.log(`\n모델을 찾을 수 없습니다: ${parts.join('/')}\n`);
        }
      } else {
        console.log('\n사용법: /model <프로바이더>/<모델ID>\n');
      }
      return true;
    }
    if (cmd === '/help') {
      console.log('\n명령어: /clear /save /history /model <p>/<m> /exit\n');
      return true;
    }
    return false;
  }

  private async sendMessage(userInput: string) {
    this.context.messages.push({ role: 'user', content: userInput, timestamp: Date.now() });

    while (true) {
      console.log('\n어시스턴트: ');

      const s = stream(this.model, this.context);

      for await (const event of s) {
        if (event.type === 'text_delta') console.log(event.delta);
        if (event.type === 'toolcall_start') {
          const last = event.partial.content.at(-1);
          const name = last?.type === 'toolCall' ? last.name : '도구';
          console.log(`\n[🔧 ${name} 호출 중...]`);
        }
        if (event.type === 'error') console.error(`\n오류: ${event.reason}`);
      }

      const finalMsg = await s.result();
      this.context.messages.push(finalMsg);

      if (finalMsg.stopReason !== 'toolUse') {
        console.log('\n\n');
        break;
      }

      for (const block of finalMsg.content) {
        if (block.type !== 'toolCall') continue;

        let resultText: string;
        let isError = false;

        try {
          const args = validateToolCall(this.context.tools!, block) as Record<string, unknown>;
          resultText = await runTool(block.name, args);
          console.log(`\n[도구] ${block.name} → ${resultText}`);
        } catch (err) {
          resultText = err instanceof Error ? err.message : String(err);
          isError = true;
          console.log(`\n[도구 오류] ${block.name}: ${resultText}`);
        }

        this.context.messages.push({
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

  async start() {
    console.log('\n========================================');
    console.log('  Pi 챗봇 — 종합 예제');
    console.log('========================================');
    console.log(`모델: ${this.model.id}`);
    console.log('도구: 날씨, 계산기, 시간 조회');
    console.log('/help 로 명령어 목록 확인');
    console.log('========================================\n');

    const ask = () => {
      this.rl.question('사용자: ', async (input) => {
        const trimmed = input.trim();
        if (!trimmed) { ask(); return; }
        if (!this.handleCommand(trimmed)) await this.sendMessage(trimmed);
        ask();
      });
    };

    this.rl.on('SIGINT', () => {
      console.log('\n\nCtrl+C — 종료합니다.');
      this.saveSession();
      process.exit(0);
    });

    ask();
  }
}

const bot = new Chatbot();
await bot.start();
