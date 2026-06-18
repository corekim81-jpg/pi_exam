/**
 * 예제 08: 컨텍스트 직렬화 & 복원
 *
 * Context 객체를 JSON으로 저장하고 나중에 불러와
 * 다른 모델로 대화를 이어가는 방법을 보여 줍니다.
 */

import 'dotenv/config';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { getModel, complete, type Context } from '@earendil-works/pi-ai';

const SESSION_FILE = 'session.json';

function saveContext(context: Context) {
  writeFileSync(SESSION_FILE, JSON.stringify(context, null, 2), 'utf-8');
  console.log(`\n💾 세션 저장됨: ${SESSION_FILE}`);
}

function loadContext(): Context | null {
  if (!existsSync(SESSION_FILE)) return null;
  const raw = readFileSync(SESSION_FILE, 'utf-8');
  return JSON.parse(raw) as Context;
}

// ── 세션 1: Claude로 대화 시작 ───────────────────────────────────────────
async function session1() {
  console.log('\n=== [세션 1] Claude로 대화 시작 ===\n');

  const model = getModel('anthropic', 'claude-haiku-4-5-20251001');

  const context: Context = {
    systemPrompt: '당신은 역사 전문가입니다.',
    messages: [
      { role: 'user', content: '조선왕조의 첫 번째 왕은 누구인가요?', timestamp: Date.now() }
    ]
  };

  const res1 = await complete(model, context);
  context.messages.push(res1);

  for (const block of res1.content) {
    if (block.type === 'text') console.log(`Claude: ${block.text}`);
  }

  context.messages.push({
    role: 'user',
    content: '그 왕이 조선을 건국한 연도는 언제인가요?',
    timestamp: Date.now()
  });

  const res2 = await complete(model, context);
  context.messages.push(res2);

  for (const block of res2.content) {
    if (block.type === 'text') console.log(`\nClaude: ${block.text}`);
  }

  saveContext(context);
  console.log(`총 메시지 수: ${context.messages.length}`);
}

// ── 세션 2: 저장된 컨텍스트로 GPT에서 이어 받기 ────────────────────────────
async function session2() {
  console.log('\n=== [세션 2] 저장된 컨텍스트로 GPT에서 이어 받기 ===\n');

  const context = loadContext();
  if (!context) {
    console.error('세션 파일이 없습니다. session1()을 먼저 실행하세요.');
    return;
  }

  console.log(`불러온 메시지 수: ${context.messages.length}`);

  //const model = getModel('openai', 'gpt-4o-mini');
  const model = getModel('anthropic', 'claude-haiku-4-5-20251001');

  context.messages.push({
    role: 'user',
    content: '조선의 수도는 어디였나요? 현재 지명도 알려 주세요.',
    timestamp: Date.now()
  });

  const response = await complete(model, context);

  for (const block of response.content) {
    if (block.type === 'text') console.log(`GPT: ${block.text}`);
  }

  context.messages.push(response);
  saveContext(context);
  console.log(`\n최종 메시지 수: ${context.messages.length}`);
}

// await session1();
await session2();
