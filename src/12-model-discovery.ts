/**
 * 예제 12: 모델 탐색 API (Model Discovery)
 *
 * getProviders() · getModels() · getModel() 을 사용해
 * 지원하는 모든 프로바이더와 모델을 탐색합니다.
 */

import 'dotenv/config';
import { getProviders, getModels, getModel, getEnvApiKey } from '@earendil-works/pi-ai';

// ── 1. 모든 프로바이더 나열 ───────────────────────────────────────────────────
function listProviders() {
  console.log('\n=== [프로바이더 목록] ===\n');

  const providers = getProviders();
  console.log(`총 ${providers.length}개 프로바이더:\n`);

  for (const provider of providers) {
    const hasKey = getEnvApiKey(provider) ? '✓ 키 있음' : '✗ 키 없음';
    console.log(`  ${provider.padEnd(25)} ${hasKey}`);
  }
}

// ── 2. 특정 프로바이더의 모델 목록 ─────────────────────────────────────────
function listModelsForProvider(providerName: string) {
  console.log(`\n=== [${providerName} 모델 목록] ===\n`);

  try {
    const models = getModels(providerName as Parameters<typeof getModels>[0]);
    console.log(`총 ${models.length}개 모델:\n`);

    // 표 헤더
    console.log(
      '모델 ID'.padEnd(45) +
      '컨텍스트'.padEnd(12) +
      '비전'.padEnd(8) +
      '추론'.padEnd(8) +
      '출력(K)'
    );
    console.log('-'.repeat(90));

    for (const m of models) {
      const ctx = m.contextWindow
        ? `${(m.contextWindow / 1000).toFixed(0)}K`
        : '?';
      const vision = m.input.includes('image') ? '✓' : '-';
      const reasoning = m.reasoning ? '✓' : '-';
      const maxTok = m.maxTokens
        ? `${(m.maxTokens / 1000).toFixed(0)}K`
        : '?';

      console.log(
        m.id.padEnd(45) +
        ctx.padEnd(12) +
        vision.padEnd(8) +
        reasoning.padEnd(8) +
        maxTok
      );
    }
  } catch (err) {
    console.log(`오류: ${err instanceof Error ? err.message : err}`);
  }
}

// ── 3. 비전 지원 모델만 필터링 ───────────────────────────────────────────────
function listVisionModels() {
  console.log('\n=== [비전(이미지 입력) 지원 모델] ===\n');

  const providers = getProviders();
  const visionModels: Array<{ provider: string; id: string; ctx: string }> = [];

  for (const provider of providers) {
    try {
      const models = getModels(provider as Parameters<typeof getModels>[0]);
      for (const m of models) {
        if (m.input.includes('image')) {
          visionModels.push({
            provider,
            id: m.id,
            ctx: m.contextWindow ? `${(m.contextWindow / 1000).toFixed(0)}K` : '?'
          });
        }
      }
    } catch {
      // 일부 프로바이더는 모델 목록 조회 불가
    }
  }

  console.log(`총 ${visionModels.length}개 비전 모델:\n`);
  for (const m of visionModels) {
    console.log(`  ${m.provider.padEnd(20)} ${m.id.padEnd(45)} ctx: ${m.ctx}`);
  }
}

// ── 4. 추론(Reasoning) 지원 모델 필터링 ─────────────────────────────────────
function listReasoningModels() {
  console.log('\n=== [추론(Thinking/Reasoning) 지원 모델] ===\n');

  const providers = getProviders();
  const reasoningModels: Array<{ provider: string; id: string }> = [];

  for (const provider of providers) {
    try {
      const models = getModels(provider as Parameters<typeof getModels>[0]);
      for (const m of models) {
        if (m.reasoning) {
          reasoningModels.push({ provider, id: m.id });
        }
      }
    } catch {
      // skip
    }
  }

  console.log(`총 ${reasoningModels.length}개 추론 모델:\n`);
  for (const m of reasoningModels) {
    console.log(`  ${m.provider.padEnd(20)} ${m.id}`);
  }
}

// ── 5. 특정 모델 상세 정보 ───────────────────────────────────────────────────
function showModelDetail(provider: string, modelId: string) {
  console.log(`\n=== [모델 상세] ${provider} / ${modelId} ===\n`);

  try {
    const m = getModel(
      provider as Parameters<typeof getModel>[0],
      modelId as Parameters<typeof getModel>[1]
    );

    console.log('  ID          :', m.id);
    console.log('  이름        :', m.name ?? '(없음)');
    console.log('  API 타입    :', m.api);
    console.log('  컨텍스트    :', m.contextWindow?.toLocaleString() ?? '알 수 없음', 'tokens');
    console.log('  최대 출력   :', m.maxTokens?.toLocaleString() ?? '알 수 없음', 'tokens');
    console.log('  입력 타입   :', m.input.join(', '));
    console.log('  추론 지원   :', m.reasoning ? '예' : '아니오');
    if (m.cost) {
      console.log('  비용 (1M tokens):');
      console.log('    입력    :', `$${m.cost.input}`);
      console.log('    출력    :', `$${m.cost.output}`);
      if (m.cost.cacheRead != null)
        console.log('    캐시 읽기:', `$${m.cost.cacheRead}`);
    }
  } catch (err) {
    console.log(`오류: ${err instanceof Error ? err.message : err}`);
  }
}

// ── 실행 ────────────────────────────────────────────────────────────────────
listProviders();
listModelsForProvider('anthropic');
listVisionModels();
listReasoningModels();
showModelDetail('anthropic', 'claude-haiku-4-5-20251001');
showModelDetail('openai', 'gpt-4o-mini');
