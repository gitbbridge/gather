import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('onboarding includes a searchable cause banner library with upload and URL options', async () => {
  const picker = await readFile(new URL('../components/onboarding/banner-image-picker.tsx', import.meta.url), 'utf8');
  const onboarding = await readFile(new URL('../app/onboarding/onboarding-client.tsx', import.meta.url), 'utf8');
  assert.match(onboarding, /<BannerImagePicker/);
  assert.match(picker, /Children & youth/);
  assert.match(picker, /Search banner images/);
  assert.match(picker, /type="file"/);
  assert.match(picker, /Use an image URL/);
  assert.match(picker, /Image description/);
});

test('banner search and uploads remain server mediated', async () => {
  const search = await readFile(new URL('../app/api/banner-images/route.ts', import.meta.url), 'utf8');
  const upload = await readFile(new URL('../app/api/banner-images/upload/route.ts', import.meta.url), 'utf8');
  assert.match(search, /process\.env\.PEXELS_API_KEY/);
  assert.match(search, /orientation.*landscape/);
  assert.match(upload, /getAppUser\(\)/);
  assert.match(upload, /8 \* 1024 \* 1024/);
  assert.match(upload, /auction-images/);
});
