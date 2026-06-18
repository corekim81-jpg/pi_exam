/**
 * 예제 10: 이미지 생성 (Image Generation)
 *
 * getImageModel() + generateImages() API로
 * 텍스트 프롬프트에서 이미지를 생성하고 파일로 저장합니다.
 *
 * 지원 프로바이더: OpenRouter (Flux, DALL-E 등)
 * 환경 변수: OPENROUTER_API_KEY
 */

import 'dotenv/config';
import { writeFileSync } from 'fs';
import { getImageModel, generateImages, getEnvApiKey } from '@earendil-works/pi-ai';

async function run() {
  console.log('\n=== [이미지 생성] ===\n');

  // ── API 키 사전 확인 ────────────────────────────────────────────────
  const apiKey = getEnvApiKey('openrouter');
  if (!apiKey) {
    console.log('⚠ OPENROUTER_API_KEY 가 설정되지 않았습니다.');
    console.log('  .env 파일에 OPENROUTER_API_KEY=sk-or-... 를 추가하세요.');
    console.log('  이미지 생성은 OpenRouter 키가 필요합니다. 예제를 건너뜁니다.\n');
    return;
  }

  // ── 이미지 모델 선택 (OpenRouter 사용) ─────────────────────────────────
  let imageModel;

  const candidates = [
    'black-forest-labs/flux.2-pro',
    'black-forest-labs/flux.2-max',
    'black-forest-labs/flux.2-flex'
  ] as const;

  for (const modelId of candidates) {
    try {
      imageModel = getImageModel('openrouter', modelId);
      console.log(`이미지 모델: ${imageModel.id}`);
      console.log(`입력 지원: ${imageModel.input.join(', ')}`);
      console.log(`출력 지원: ${imageModel.output.join(', ')}\n`);
      break;
    } catch {
      // 다음 모델 시도
    }
  }

  if (!imageModel) {
    console.log('⚠ 이미지 생성 모델을 찾을 수 없습니다. 예제를 건너뜁니다.\n');
    return;
  }

  // ── 이미지 생성 요청 ─────────────────────────────────────────────────
  const prompts = [
    '한국의 전통 한옥 마을, 봄 벚꽃, 수채화 스타일, 고해상도',
    '미래 도시의 야경, 네온 불빛, 사이버펑크 스타일'
  ];

  for (let i = 0; i < prompts.length; i++) {
    const prompt = prompts[i];
    console.log(`[${i + 1}] 생성 중: ${prompt}`);

    try {
      const result = await generateImages(imageModel, {
        input: [{ type: 'text', text: prompt }]
      });

      // stopReason 에러 체크 (API 키 유효하나 provider 거부 등)
      if (result.stopReason === 'error') {
        console.error(`   ⚠ 이미지 생성 실패: ${result.errorMessage ?? '알 수 없는 오류'}\n`);
        continue;
      }

      if (result.output.length === 0) {
        console.log('   ⚠ 결과 없음 (provider가 이미지를 반환하지 않음)\n');
        continue;
      }

      for (const block of result.output) {
        if (block.type === 'image') {
          const filename = `generated_${i + 1}.png`;
          const buffer = Buffer.from(block.data, 'base64');
          writeFileSync(filename, buffer);
          console.log(`   저장됨: ${filename} (${buffer.length.toLocaleString()} bytes)\n`);
        }
        if (block.type === 'text') {
          console.log(`   텍스트: ${block.text}\n`);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`   ⚠ 오류: ${msg}\n`);
      // 인증 오류면 나머지 시도 불필요
      if (msg.includes('401') || msg.includes('403') || msg.toLowerCase().includes('unauthorized')) {
        console.error('   API 키가 유효하지 않습니다. OPENROUTER_API_KEY를 확인하세요.\n');
        break;
      }
    }
  }

  // ── 모델 메타데이터 출력 ─────────────────────────────────────────────
  console.log('이미지 모델 정보:');
  console.log('  ID:   ', imageModel.id);
  console.log('  입력:', imageModel.input);
  console.log('  출력:', imageModel.output);
}

await run();
