/**
 * 예제 15: 코딩 에이전트 (Coding Agent)
 *
 * 모델이 도구를 사용해 코드를 작성·실행·수정하는 자율 루프입니다.
 *
 * 도구:
 *  - write_file   : 워크스페이스에 파일 작성
 *  - read_file    : 워크스페이스에서 파일 읽기
 *  - execute_code : Node.js로 .js 파일 실행 (stdout/stderr 반환)
 *  - list_files   : 워크스페이스 파일 목록 조회
 *
 * 에이전트 루프:
 *   1. 모델이 코드 작성 (write_file)
 *   2. 실행 (execute_code) → 결과 확인
 *   3. 오류 시 수정 후 재실행 (자동 반복)
 *   4. 성공 시 최종 답변
 *
 * 실행: npx tsx src/15-coding-agent.ts
 */

import { config } from 'dotenv';
import { resolve, dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../.env') });

import {
  getModel,
  complete,
  validateToolCall,
  Type,
  type Context,
  type Tool,
} from '@earendil-works/pi-ai';
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync } from 'fs';
import { execSync } from 'child_process';
const WORKSPACE = resolve(__dirname, '../agent_workspace');
const MAX_ITERATIONS = 10;

if (!existsSync(WORKSPACE)) mkdirSync(WORKSPACE, { recursive: true });

// ── 도구 스키마 ──────────────────────────────────────────────────────────────

const writeFileTool: Tool = {
  name: 'write_file',
  description: '워크스페이스에 파일을 작성합니다. 코드를 새로 작성하거나 수정할 때 사용합니다.',
  parameters: Type.Object({
    filename: Type.String({ description: '파일 이름 (예: solution.js)' }),
    content: Type.String({ description: '파일의 전체 내용' }),
  }),
};

const readFileTool: Tool = {
  name: 'read_file',
  description: '워크스페이스에서 파일 내용을 읽습니다.',
  parameters: Type.Object({
    filename: Type.String({ description: '읽을 파일 이름' }),
  }),
};

const executeCodeTool: Tool = {
  name: 'execute_code',
  description: 'Node.js로 워크스페이스의 .js 파일을 실행합니다. stdout과 stderr를 반환합니다.',
  parameters: Type.Object({
    filename: Type.String({ description: '실행할 .js 파일 이름' }),
  }),
};

const listFilesTool: Tool = {
  name: 'list_files',
  description: '워크스페이스의 파일 목록을 반환합니다.',
  parameters: Type.Object({}),
};

const tools: Tool[] = [writeFileTool, readFileTool, executeCodeTool, listFilesTool];

// ── 도구 실행 ────────────────────────────────────────────────────────────────

function executeTool(name: string, args: Record<string, unknown>): string {
  if (name === 'write_file') {
    const { filename, content } = args as { filename: string; content: string };
    const safe = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    writeFileSync(join(WORKSPACE, safe), content, 'utf-8');
    return `파일 작성 완료: ${safe} (${content.length}자)`;
  }

  if (name === 'read_file') {
    const { filename } = args as { filename: string };
    const safe = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = join(WORKSPACE, safe);
    if (!existsSync(path)) return `오류: 파일 없음 — ${safe}`;
    return readFileSync(path, 'utf-8');
  }

  if (name === 'execute_code') {
    const { filename } = args as { filename: string };
    const safe = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = join(WORKSPACE, safe);
    if (!existsSync(path)) return `오류: 파일 없음 — ${safe}`;
    try {
      const stdout = execSync(`node "${path}"`, { timeout: 10_000, encoding: 'utf-8' });
      return `[성공]\n${stdout}`;
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      const out = e.stdout ? `stdout:\n${e.stdout}\n` : '';
      const errMsg = e.stderr ?? e.message ?? String(err);
      return `[오류]\n${out}stderr:\n${errMsg}`;
    }
  }

  if (name === 'list_files') {
    if (!existsSync(WORKSPACE)) return '(워크스페이스 없음)';
    const files = readdirSync(WORKSPACE);
    return files.length === 0 ? '(파일 없음)' : files.join('\n');
  }

  throw new Error(`알 수 없는 도구: ${name}`);
}

// ── 코딩 에이전트 루프 ────────────────────────────────────────────────────────

async function runCodingAgent(task: string) {
  console.log('\n========================================');
  console.log('  코딩 에이전트');
  console.log('========================================');
  console.log(`작업: ${task}`);
  console.log(`워크스페이스: ${WORKSPACE}\n`);

  const model = getModel('anthropic', 'claude-sonnet-4-6');

  const context: Context = {
    systemPrompt:
      '당신은 숙련된 Node.js 개발자 에이전트입니다.\n' +
      '주어진 코딩 작업을 도구를 활용해 스스로 해결합니다.\n\n' +
      '작업 방식:\n' +
      '1. write_file로 JavaScript 코드를 작성합니다.\n' +
      '2. execute_code로 실행하고 결과를 확인합니다.\n' +
      '3. 오류가 있으면 원인을 분석하고 write_file로 수정 후 다시 실행합니다.\n' +
      '4. 코드가 올바르게 동작하면 결과를 설명하며 종료합니다.\n\n' +
      '파일은 반드시 .js 확장자를 사용하세요.',
    messages: [{ role: 'user', content: task, timestamp: Date.now() }],
    tools,
  };

  for (let iter = 1; iter <= MAX_ITERATIONS; iter++) {
    console.log(`\n─── 이터레이션 ${iter} ─────────────────────────`);

    const response = await complete(model, context);
    context.messages.push(response);

    // 텍스트 블록 출력
    for (const block of response.content) {
      if (block.type === 'text' && block.text.trim()) {
        console.log(`\n에이전트:\n${block.text}`);
      }
    }

    // 에러 종료
    if (response.stopReason === 'error') {
      console.error(`\n✗ 오류 발생: ${(response as { errorMessage?: string }).errorMessage ?? '알 수 없는 오류'}`);
      break;
    }

    // 도구 호출 없으면 완료
    if (response.stopReason !== 'toolUse') {
      console.log('\n✓ 에이전트 완료');
      break;
    }

    // 도구 실행
    for (const block of response.content) {
      if (block.type !== 'toolCall') continue;

      const argsPreview = JSON.stringify(block.arguments).slice(0, 80);
      console.log(`\n[🔧 ${block.name}] ${argsPreview}${argsPreview.length >= 80 ? '...' : ''}`);

      let resultText: string;
      let isError = false;

      try {
        const args = validateToolCall(context.tools!, block) as Record<string, unknown>;
        resultText = executeTool(block.name, args);
      } catch (err) {
        resultText = err instanceof Error ? err.message : String(err);
        isError = true;
      }

      const preview = resultText.length > 300 ? resultText.slice(0, 300) + '\n...(이하 생략)' : resultText;
      console.log(`[결과]\n${preview}`);

      context.messages.push({
        role: 'toolResult',
        toolCallId: block.id,
        toolName: block.name,
        content: [{ type: 'text', text: resultText }],
        isError,
        timestamp: Date.now(),
      });
    }

    if (iter === MAX_ITERATIONS) {
      console.log('\n⚠ 최대 이터레이션 도달.');
    }
  }

  console.log('\n========================================\n');
}

// ── 실행할 작업 ──────────────────────────────────────────────────────────────

await runCodingAgent(
  '피보나치 수열의 첫 20개 항을 계산해서 출력하는 코드를 작성하고 실행해 주세요.'
);

// 다른 작업 예시 (주석 해제해서 사용):
// await runCodingAgent(
//   '1부터 100까지의 소수(prime number)를 모두 찾아 출력하는 코드를 작성하고 실행해 주세요.'
// );
// await runCodingAgent(
//   '버블 정렬 알고리즘으로 [64, 34, 25, 12, 22, 11, 90] 배열을 정렬하는 코드를 작성하고 실행해 주세요.'
// );
