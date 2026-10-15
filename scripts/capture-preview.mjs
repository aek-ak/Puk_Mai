import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

await mkdir('artifacts', { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
for (const [name, viewport] of [['desktop', { width: 1440, height: 1000 }], ['mobile', { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport });
  await page.goto('http://127.0.0.1:8000');
  await page.getByRole('heading', { name: 'วันนี้ทำแปลงไหน' }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `artifacts/preview-${name}.png`, fullPage: true });
  await page.close();
}
await browser.close();
