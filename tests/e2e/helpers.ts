import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';

export const BASE = process.env.E2E_BASE ?? 'http://localhost:4191';

export function launch(): Promise<Browser> {
  return chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
}

/** Collects console errors/warnings, page errors and failed requests for a page. */
export function watch(page: Page, into: string[]): void {
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') into.push(`console.${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => into.push(`pageerror: ${e.message}`));
  page.on('response', (r) => {
    if (r.status() >= 400) into.push(`HTTP ${r.status()} ${r.url()}`);
  });
}

export async function freshContext(browser: Browser, width = 1920, height = 1080): Promise<BrowserContext> {
  return browser.newContext({ viewport: { width, height } });
}

export const phase = (page: Page) => page.evaluate(() => document.body.dataset.phase ?? '');

export async function waitPhase(page: Page, want: string, timeout = 60_000): Promise<void> {
  await page.waitForFunction((w) => document.body.dataset.phase === w, want, { timeout, polling: 'raf' });
}

export interface Snapshot {
  phase: string;
  mode: string;
  index: number;
  decisions: number;
  score: number;
  demoIndex: number;
  demoCount: number;
  nodes: number;
  chosenTiles: number;
  stampOn: boolean;
  resultHidden: boolean;
  letters: string;
  audio: string;
}

export const snapshot = (page: Page) =>
  page.evaluate(() => (window as unknown as { __shotcaller: { snapshot(): unknown } }).__shotcaller.snapshot()) as Promise<Snapshot>;
