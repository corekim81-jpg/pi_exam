/**
 * 예제 17: AgentHarness + 마크다운 파일 기반 에이전트
 *
 * pi-agent-core의 AgentHarness를 사용해
 * .md 파일로 정의된 프롬프트 템플릿과 스킬을 로드하고
 * 코딩 에이전트를 구성합니다.
 *
 * 디렉터리 구조:
 *   harness-demo/
 *     prompts/
 *       fibonacci.md   ← 프롬프트 템플릿 (인자 치환 지원)
 *       sort.md        ← 프롬프트 템플릿
 *     skills/
 *       code-writer/
 *         SKILL.md     ← 스킬 정의 (모델에게 전달되는 전문 지침)
 *
 * 주요 개념:
 *  - AgentHarness  : 세션·도구·이벤트를 통합 관리하는 고수준 에이전트
 *  - PromptTemplate: .md 파일에서 로드, $1 $2 같은 인자 치환 지원
 *  - Skill         : SKILL.md 파일에서 로드, 모델 시스템 프롬프트에 주입
 *  - InMemorySessionRepo : 메모리 기반 세션 저장소
 *  - NodeExecutionEnv    : 파일 시스템 및 셸 실행 환경
 *
 * 실행: npx tsx src/17-harness.ts
 */

import { config } from 'dotenv';
import { resolve, dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '../.env') });

import { getModel, getEnvApiKey, type Model } from '@earendil-works/pi-ai';
import {
  AgentHarness,
  InMemorySessionRepo,
  formatSkillsForSystemPrompt,
  type AgentTool,
  type AgentHarnessEvent,
  type Skill,
  type PromptTemplate,
} from '@earendil-works/pi-agent-core';
import { NodeExecutionEnv } from '@earendil-works/pi-agent-core/node';
import { Type } from '@earendil-works/pi-ai';
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync } from 'fs';
import { execSync } from 'child_process';
import { parse as parseYaml } from 'yaml';

// ── Windows 호환 MD 파일 로더 ─────────────────────────────────────────────────
// loadSkills() / loadPromptTemplates() 내부의 경로 처리 함수가
// Unix 슬래시만 지원해 Windows 절대경로에서 이름이 깨진다.
// fs 모듈로 직접 파싱해서 우회한다.

function parseFrontmatter(raw: string): { frontmatter: Record<string, unknown>; body: string } {
  const normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---')) return { frontmatter: {}, body: normalized };
  const end = normalized.indexOf('\n---', 3);
  if (end === -1) return { frontmatter: {}, body: normalized };
  return {
    frontmatter: (parseYaml(normalized.slice(4, end)) ?? {}) as Record<string, unknown>,
    body: normalized.slice(end + 4).trim(),
  };
}

function loadPromptTemplatesFromDir(promptsDir: string): PromptTemplate[] {
  if (!existsSync(promptsDir)) return [];
  return readdirSync(promptsDir)
    .filter(f => f.endsWith('.md'))
    .map(f => {
      const raw = readFileSync(join(promptsDir, f), 'utf-8');
      const { frontmatter, body } = parseFrontmatter(raw);
      return {
        name: f.replace(/\.md$/i, ''),
        description: typeof frontmatter.description === 'string' ? frontmatter.description : undefined,
        content: body,
      } satisfies PromptTemplate;
    });
}

function loadSkillsFromDir(skillsDir: string): Skill[] {
  if (!existsSync(skillsDir)) return [];

  const skills: Skill[] = [];
  for (const entry of readdirSync(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const skillMd = join(skillsDir, entry.name, 'SKILL.md');
    if (!existsSync(skillMd)) continue;

    const { frontmatter, body } = parseFrontmatter(readFileSync(skillMd, 'utf-8'));
    const description = typeof frontmatter.description === 'string' ? frontmatter.description : '';
    if (!description) continue;

    skills.push({
      name: entry.name,
      description,
      content: body,
      filePath: skillMd.replace(/\\/g, '/'),
    });
  }
  return skills;
}

// ── 경로 설정 ────────────────────────────────────────────────────────────────

const HARNESS_DIR  = resolve(__dirname, 'harness-demo');
const PROMPTS_DIR  = join(HARNESS_DIR, 'prompts');
const SKILLS_DIR   = join(HARNESS_DIR, 'skills');
const WORKSPACE    = resolve(__dirname, '../agent_workspace_harness');

if (!existsSync(WORKSPACE)) mkdirSync(WORKSPACE, { recursive: true });

// ── AgentTool 정의 (스키마 + execute 함수 포함) ───────────────────────────────

const writeFileTool: AgentTool = {
  name: 'write_file',
  description: '워크스페이스에 파일을 작성합니다.',
  parameters: Type.Object({
    filename: Type.String({ description: '파일 이름 (예: solution.js)' }),
    content:  Type.String({ description: '파일의 전체 내용' }),
  }),
  execute: async (_id, params) => {
    const { filename, content } = params as { filename: string; content: string };
    const safe = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    writeFileSync(join(WORKSPACE, safe), content, 'utf-8');
    const text = `파일 작성 완료: ${safe} (${content.length}자)`;
    return { content: [{ type: 'text' as const, text }] };
  },
};

const executeCodeTool: AgentTool = {
  name: 'execute_code',
  description: 'Node.js로 워크스페이스의 .js 파일을 실행합니다. stdout과 stderr를 반환합니다.',
  parameters: Type.Object({
    filename: Type.String({ description: '실행할 .js 파일 이름' }),
  }),
  execute: async (_id, params) => {
    const { filename } = params as { filename: string };
    const safe = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = join(WORKSPACE, safe);
    if (!existsSync(path)) {
      return {
        content: [{ type: 'text' as const, text: `오류: 파일 없음 — ${safe}` }],
        isError: true,
      };
    }
    try {
      const stdout = execSync(`node "${path}"`, { timeout: 10_000, encoding: 'utf-8' });
      return { content: [{ type: 'text' as const, text: `[성공]\n${stdout}` }] };
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      const out = e.stdout ? `stdout:\n${e.stdout}\n` : '';
      const msg = e.stderr ?? e.message ?? String(err);
      return {
        content: [{ type: 'text' as const, text: `[오류]\n${out}stderr:\n${msg}` }],
        isError: true,
      };
    }
  },
};

const listFilesTool: AgentTool = {
  name: 'list_files',
  description: '워크스페이스의 파일 목록을 반환합니다.',
  parameters: Type.Object({}),
  execute: async () => {
    const files = existsSync(WORKSPACE) ? readdirSync(WORKSPACE) : [];
    const text = files.length === 0 ? '(파일 없음)' : files.join('\n');
    return { content: [{ type: 'text' as const, text }] };
  },
};

const tools: AgentTool[] = [writeFileTool, executeCodeTool, listFilesTool];

// ── 이벤트 출력 헬퍼 ─────────────────────────────────────────────────────────

function printEvent(event: AgentHarnessEvent) {
  switch (event.type) {
    case 'agent_start':
      console.log('\n[에이전트 시작]');
      break;
    case 'turn_start':
      process.stdout.write('\n어시스턴트: ');
      break;
    case 'message_update':
      if (event.assistantMessageEvent.type === 'text_delta') {
        process.stdout.write(event.assistantMessageEvent.delta);
      }
      break;
    case 'message_end':
      process.stdout.write('\n');
      break;
    case 'tool_execution_start':
      console.log(`\n[🔧 ${event.toolName}] ${JSON.stringify(event.args).slice(0, 100)}`);
      break;
    case 'tool_execution_end':
      console.log(`[완료] isError: ${event.isError}`);
      break;
    case 'agent_end':
      console.log('\n[에이전트 종료]');
      break;
  }
}

// ── 하네스 초기화 ─────────────────────────────────────────────────────────────

async function createHarness(model: Model<string>) {
  // 1. 실행 환경 (파일시스템 + 셸)
  const env = new NodeExecutionEnv({ cwd: WORKSPACE });

  // 2. 세션 저장소 (메모리)
  const repo = new InMemorySessionRepo();
  const session = await repo.create();

  // 3. .md 파일에서 프롬프트 템플릿 로드 (Windows 호환 직접 파싱)
  const promptTemplates = loadPromptTemplatesFromDir(PROMPTS_DIR);
  console.log(`프롬프트 템플릿 로드: ${promptTemplates.map(t => t.name).join(', ')}`);

  // 4. SKILL.md 파일에서 스킬 로드 (Windows 호환 직접 파싱)
  const skills = loadSkillsFromDir(SKILLS_DIR);
  console.log(`스킬 로드: ${skills.map(s => s.name).join(', ')}`);

  // 5. AgentHarness 생성
  const harness = new AgentHarness({
    env,
    session,
    model,
    tools,
    resources: { promptTemplates, skills },

    // 시스템 프롬프트: 스킬 목록을 동적으로 포함
    systemPrompt: ({ resources }) => {
      const skillsBlock = formatSkillsForSystemPrompt(resources.skills ?? []);
      return [
        '당신은 숙련된 JavaScript/Node.js 코딩 에이전트입니다.',
        '도구를 사용해 코드를 작성하고 실행하며 작업을 완료합니다.',
        '',
        skillsBlock,
      ].filter(Boolean).join('\n');
    },

    // API 키 제공
    getApiKeyAndHeaders: async (m) => {
      const apiKey = getEnvApiKey(m.provider);
      return apiKey ? { apiKey } : undefined;
    },
  });

  // 6. 이벤트 구독
  harness.subscribe(printEvent);

  return { harness, promptTemplates, skills };
}

// ── 실행 ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('========================================');
  console.log('  예제 17: AgentHarness + MD 파일 기반 에이전트');
  console.log('========================================\n');

  const model = getModel('anthropic', 'claude-sonnet-4-6');
  const { harness, promptTemplates } = await createHarness(model);

  // ── 1. 직접 프롬프트 ────────────────────────────────────────────────────
  console.log('\n─── [1] 직접 프롬프트 ───────────────────────');
  console.log('사용자: 1부터 10까지의 합을 계산하는 코드를 작성하고 실행해 주세요.\n');
  await harness.prompt('1부터 10까지의 합을 계산하는 코드를 작성하고 실행해 주세요.');

  // ── 2. 프롬프트 템플릿 사용 ($1 인자 치환) ────────────────────────────
  console.log('\n─── [2] 프롬프트 템플릿: fibonacci ──────────');
  const fibTemplate = promptTemplates.find(t => t.name === 'fibonacci');
  if (fibTemplate) {
    // $1 → '15' 로 치환되어 전송됨
    await harness.promptFromTemplate('fibonacci', ['15']);
  }

  // ── 3. 프롬프트 템플릿: sort ($1, $2 인자) ────────────────────────────
  console.log('\n─── [3] 프롬프트 템플릿: sort ───────────────');
  await harness.promptFromTemplate('sort', [
    '버블 정렬',
    '[64, 34, 25, 12, 22, 11, 90]',
  ]);

  // ── 4. 스킬 직접 호출 ────────────────────────────────────────────────
  console.log('\n─── [4] 스킬 직접 호출: code-writer ─────────');
  await harness.skill('code-writer', '소수(prime number)를 1부터 50까지 모두 찾아 출력하는 코드를 작성하고 실행해 주세요.');

  // ── 세션 메시지 수 확인 ───────────────────────────────────────────────
  console.log('\n========================================');
  console.log('모든 작업 완료');
  console.log(`워크스페이스: ${WORKSPACE}`);
  console.log('========================================\n');
}

await main();
