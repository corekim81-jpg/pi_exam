/**
 * 예제 04: 이미지 입력 (Vision)
 *
 * 이미지를 base64로 인코딩해 멀티모달 메시지에 첨부합니다.
 * model.input.includes('image') 로 비전 지원 여부를 확인합니다.
 *
 * 실행 전: sample.jpg 또는 sample.png 파일을 프로젝트 루트에 준비하거나
 *          스크립트에서 자동으로 다운로드합니다.
 */

import 'dotenv/config';
import { readFileSync, existsSync, writeFileSync } from 'fs';
import { getModel, complete, type Context } from '@earendil-works/pi-ai';

const model = getModel('anthropic', 'claude-haiku-4-5-20251001');

// 파일 매직 바이트로 실제 MIME 타입 감지
function detectMimeType(buf: Buffer): 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' {
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif';
  if (buf[4] === 0x57 && buf[5] === 0x45 && buf[6] === 0x42 && buf[7] === 0x50) return 'image/webp';
  return 'image/jpeg'; // fallback
}

async function downloadImage(savePath: string): Promise<void> {
  // Lorem Picsum — 리다이렉트·인증 없이 JPEG 이미지를 직접 반환
  const url = 'https://picsum.photos/seed/vision/640/480';
  console.log('샘플 이미지 다운로드 중...');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(savePath, buf);
  console.log(`저장됨: ${savePath} (${buf.length.toLocaleString()} bytes)\n`);
}

async function run() {
  if (!model.input.includes('image')) {
    console.error(`모델 ${model.id}은(는) 이미지 입력을 지원하지 않습니다.`);
    process.exit(1);
  }

  console.log(`모델: ${model.id} (비전 지원 ✓)\n`);

  const imagePath = 'sample.png';

  if (!existsSync(imagePath)) {
    try {
      await downloadImage(imagePath);
    } catch {
      console.log('다운로드 실패. 이미지 파일을 sample.png 이름으로 직접 준비해 주세요.');
      process.exit(1);
    }
  }

  const imageBuffer = readFileSync(imagePath);
  const mimeType = detectMimeType(imageBuffer);
  const base64Image = imageBuffer.toString('base64');

  console.log(`이미지 포맷: ${mimeType} (${imageBuffer.length.toLocaleString()} bytes)\n`);

  // ── 1. 이미지 설명 요청 ─────────────────────────────────────────────────
  console.log('=== [1] 이미지 설명 요청 ===\n');

  const context: Context = {
    messages: [
      {
        role: 'user',
        timestamp: Date.now(),
        content: [
          { type: 'image', data: base64Image, mimeType },
          { type: 'text', text: '이 이미지를 자세히 설명해 주세요. 무엇이 보이나요?' }
        ]
      }
    ]
  };

  const response = await complete(model, context);

  // 에러 체크
  if (response.stopReason === 'error') {
    console.error('API 오류:', response.errorMessage ?? '알 수 없는 오류');
    return;
  }

  for (const block of response.content) {
    if (block.type === 'text') {
      console.log('이미지 설명:\n', block.text);
    }
  }

  // ── 2. 후속 질문 (이미지 컨텍스트 유지) ─────────────────────────────────
  console.log('\n=== [2] 후속 질문 ===\n');

  context.messages.push(response);
  context.messages.push({
    role: 'user',
    content: '이 이미지에서 가장 두드러지는 색상은 무엇인가요?',
    timestamp: Date.now()
  });

  const followUp = await complete(model, context);

  if (followUp.stopReason === 'error') {
    console.error('API 오류:', followUp.errorMessage ?? '알 수 없는 오류');
    return;
  }

  for (const block of followUp.content) {
    if (block.type === 'text') {
      console.log('후속 답변:', block.text);
    }
  }
}

await run();
