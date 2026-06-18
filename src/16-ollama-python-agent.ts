/**
 * 예제 16: Ollama 기반 파이썬 코딩 에이전트
 *
 * 로컬 Ollama 모델(qwen3:8b)이 도구를 사용해
 * 파이썬 코드를 작성·실행·수정하는 자율 루프입니다.
 *
 * 도구:
 *  - write_file     : 워크스페이스에 .py 파일 작성
 *  - read_file      : 워크스페이스에서 파일 읽기
 *  - execute_python : Python으로 .py 파일 실행 (stdout/stderr 반환)
 *  - list_files     : 워크스페이스 파일 목록 조회
 *
 * 사전 조건:
 *  - Ollama 서버 실행 중 (기본: http://192.168.0.42:11434)
 *  - qwen3:8b 모델 설치 (`ollama pull qwen3:8b`)
 *  - Python 설치 (`python --version` 또는 `python3 --version`)
 *
 * 실행: npx tsx src/16-ollama-python-agent.ts
 */

import 'dotenv/config';
import {
  stream,
  complete,
  validateToolCall,
  Type,
  type Model,
  type Context,
  type Tool,
} from '@earendil-works/pi-ai';
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync } from 'fs';
import { execSync, spawnSync } from 'child_process';
import { join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const WORKSPACE = resolve(__dirname, '../agent_workspace_py');
const MAX_ITERATIONS = 10;

const OLLAMA_BASE = process.env.OLLAMA_BASE_URL ?? 'http://192.168.0.42:11434';
const OLLAMA_V1_URL = `${OLLAMA_BASE}/v1`;
const STREAM_OPTS = { apiKey: 'ollama' };

if (!existsSync(WORKSPACE)) mkdirSync(WORKSPACE, { recursive: true });

// ── Ollama 모델 헬퍼 ─────────────────────────────────────────────────────────

function ollamaModel(modelId: string): Model<'openai-completions'> {
  return {
    id: modelId,
    name: `Ollama / ${modelId}`,
    api: 'openai-completions',
    provider: 'ollama',
    baseUrl: OLLAMA_V1_URL,
    reasoning: false,
    input: ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 40960,
    maxTokens: 2048,
    compat: {
      supportsStore: false,
      supportsDeveloperRole: false,
      supportsReasoningEffort: false,
      supportsUsageInStreaming: true,
      maxTokensField: 'max_tokens',
      supportsStrictMode: false,
    },
  };
}

// ── Python 실행 명령어 탐지 ──────────────────────────────────────────────────

function detectPython(): string {
  for (const cmd of ['python', 'python3', 'py']) {
    const result = spawnSync(cmd, ['--version'], { encoding: 'utf-8' });
    if (result.status === 0) return cmd;
  }
  throw new Error('Python을 찾을 수 없습니다. Python을 설치하거나 PATH를 확인해 주세요.');
}

const PYTHON_CMD = detectPython();
console.log(`Python 명령어: ${PYTHON_CMD}`);

// ── 도구 스키마 ──────────────────────────────────────────────────────────────

const writeFileTool: Tool = {
  name: 'write_file',
  description: 'Write a Python file to the workspace. Use this to create or update code.',
  parameters: Type.Object({
    filename: Type.String({ description: 'File name, must end with .py (e.g. solution.py)' }),
    content: Type.String({ description: 'Full content of the file' }),
  }),
};

const readFileTool: Tool = {
  name: 'read_file',
  description: 'Read the content of a file in the workspace.',
  parameters: Type.Object({
    filename: Type.String({ description: 'Name of the file to read' }),
  }),
};

const executePythonTool: Tool = {
  name: 'execute_python',
  description: 'Execute a .py file in the workspace using Python. Returns stdout and stderr.',
  parameters: Type.Object({
    filename: Type.String({ description: 'Name of the .py file to execute' }),
  }),
};

const listFilesTool: Tool = {
  name: 'list_files',
  description: 'List all files in the workspace.',
  parameters: Type.Object({}),
};

const tools: Tool[] = [writeFileTool, readFileTool, executePythonTool, listFilesTool];

// ── 도구 실행 ────────────────────────────────────────────────────────────────

function executeTool(name: string, args: Record<string, unknown>): string {
  if (name === 'write_file') {
    const { filename, content } = args as { filename: string; content: string };
    const safe = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    writeFileSync(join(WORKSPACE, safe), content, 'utf-8');
    return `File written: ${safe} (${content.length} chars)`;
  }

  if (name === 'read_file') {
    const { filename } = args as { filename: string };
    const safe = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = join(WORKSPACE, safe);
    if (!existsSync(path)) return `Error: file not found — ${safe}`;
    return readFileSync(path, 'utf-8');
  }

  if (name === 'execute_python') {
    const { filename } = args as { filename: string };
    const safe = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = join(WORKSPACE, safe);
    if (!existsSync(path)) return `Error: file not found — ${safe}`;
    try {
      const stdout = execSync(`${PYTHON_CMD} "${path}"`, { timeout: 15_000, encoding: 'utf-8' });
      return `[success]\n${stdout}`;
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      const out = e.stdout ? `stdout:\n${e.stdout}\n` : '';
      const errMsg = e.stderr ?? e.message ?? String(err);
      return `[error]\n${out}stderr:\n${errMsg}`;
    }
  }

  if (name === 'list_files') {
    if (!existsSync(WORKSPACE)) return '(workspace empty)';
    const files = readdirSync(WORKSPACE);
    return files.length === 0 ? '(no files)' : files.join('\n');
  }

  throw new Error(`Unknown tool: ${name}`);
}

// ── 에이전트 루프 ────────────────────────────────────────────────────────────

async function runPythonAgent(task: string, modelId = 'qwen3:8b') {
  console.log('\n========================================');
  console.log('  Ollama 파이썬 코딩 에이전트');
  console.log('========================================');
  console.log(`모델    : ${modelId}`);
  console.log(`작업    : ${task}`);
  console.log(`서버    : ${OLLAMA_BASE}`);
  console.log(`워크스페이스: ${WORKSPACE}\n`);

  const model = ollamaModel(modelId);

  const context: Context = {
    // Ollama 모델은 영어 시스템 프롬프트에서 tool calling 안정성이 높음
    systemPrompt:
      'You are a Python coding agent. Solve the given task using tools.\n\n' +
      'Workflow:\n' +
      '1. Use write_file to create a .py file with your solution.\n' +
      '2. Use execute_python to run it and check the output.\n' +
      '3. If there is an error, fix the code with write_file and run again.\n' +
      '4. When the code runs successfully, explain the result and finish.\n\n' +
      'Rules:\n' +
      '- Always use .py extension for filenames.\n' +
      '- Do not ask for confirmation, just act.\n' +
      '- Use only Python standard library (no pip installs).',
    messages: [{ role: 'user', content: task, timestamp: Date.now() }],
    tools,
  };

  for (let iter = 1; iter <= MAX_ITERATIONS; iter++) {
    console.log(`\n─── 이터레이션 ${iter} ─────────────────────────`);

    // 스트리밍으로 모델 응답 출력
    process.stdout.write('\n에이전트: ');
    const s = stream(model, context, STREAM_OPTS);
    for await (const event of s) {
      if (event.type === 'text_delta') process.stdout.write(event.delta);
      if (event.type === 'toolcall_start') {
        const last = event.partial.content.at(-1);
        const toolName = last?.type === 'toolCall' ? last.name : '도구';
        process.stdout.write(`\n[🔧 ${toolName} 호출 중...]\n`);
      }
    }

    const response = await s.result();
    context.messages.push(response);

    // 에러 종료
    if (response.stopReason === 'error') {
      console.error(`\n✗ 오류: ${(response as { errorMessage?: string }).errorMessage ?? '알 수 없는 오류'}`);
      break;
    }

    // 도구 호출 없으면 완료
    if (response.stopReason !== 'toolUse') {
      console.log('\n\n✓ 에이전트 완료');
      break;
    }

    // 도구 실행
    for (const block of response.content) {
      if (block.type !== 'toolCall') continue;

      const argsPreview = JSON.stringify(block.arguments).slice(0, 100);
      console.log(`\n[🔧 ${block.name}] ${argsPreview}${argsPreview.length >= 100 ? '...' : ''}`);

      let resultText: string;
      let isError = false;

      try {
        const args = validateToolCall(context.tools!, block) as Record<string, unknown>;
        resultText = executeTool(block.name, args);
      } catch (err) {
        resultText = err instanceof Error ? err.message : String(err);
        isError = true;
      }

      const preview = resultText.length > 400
        ? resultText.slice(0, 400) + '\n...(이하 생략)'
        : resultText;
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

await runPythonAgent(
  'Write Python code that calculates and prints the first 20 Fibonacci numbers.'
);

// 다른 작업 예시 (주석 해제해서 사용):
// await runPythonAgent(
//   'Write Python code that finds all prime numbers between 1 and 100 and prints them.'
// );
// await runPythonAgent(
//   'Write Python code that implements bubble sort for [64, 34, 25, 12, 22, 11, 90] and prints each step.'
// );
// await runPythonAgent(
//   'Write Python code that reads a list of numbers from user input and calculates mean, median, and standard deviation.',
//   'llama3.1:latest'  // 다른 모델 사용 예
// );
