#!/usr/bin/env bun

// Opens out/htdocs in headless Chrome, runs each package's Try it, and saves a screenshot of each in out/screenshots.
//
//   bun run check-browser [--headed]

import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { Subprocess } from "bun";
import { type Browser, chromium, type Page } from "playwright-core";

const msPerSecond = 1000;
const pollMs = 500;
const screenTimeoutMs = 1000;
const bootSeconds = 120;
const actionSeconds = 60;
// Lets the screen settle before its screenshot
const settleMs = 1500;
const port = 8089;

// The mode line of each Try it's Emacs once it is up
const expected: Record<string, RegExp> = {
  "evil-block-ghost": /<N>\s+\(Fundamental/u,
  "magit-log-lanes": /\(Magit Log/u,
  "magit-hook-output": /\(Magit/u,
  "markdown-appear": /\(Markdown/u,
};
const anyModeLine = /-UU/u;
const welcome = /Pick a package/u;

// What to type after it is up, and what that shows: the instructions after each README's Try it block
const actions: Record<string, { keys: string[]; shows: RegExp }> = {
  "magit-hook-output": { keys: ["c", "c"], shows: /check 1/u },
};

const { values } = parseArgs({ options: { headed: { type: "boolean" } } });
const root = resolve(import.meta.dir, "..");
const shots = join(root, "out/screenshots");
mkdirSync(shots, { recursive: true });

function seconds(since: number): number {
  return Math.round((Date.now() - since) / msPerSecond);
}

async function screen(page: Page): Promise<string> {
  const rows = page.frameLocator("#emacs").locator(".xterm-rows");
  return (await rows.textContent({ timeout: screenTimeoutMs }).catch(() => "")) ?? "";
}

async function waitFor(page: Page, re: RegExp, timeoutSeconds: number): Promise<void> {
  const until = Date.now() + timeoutSeconds * msPerSecond;
  while (Date.now() < until) {
    // biome-ignore lint/performance/noAwaitInLoops: polls the screen
    if (re.test(await screen(page))) {
      return;
    }
    await Bun.sleep(pollMs);
  }
  throw new Error(`timed out waiting for ${re}; the screen shows:\n${await screen(page)}`);
}

async function press(page: Page, keys: string[]): Promise<void> {
  // A click would also move point, as Emacs has the mouse
  await page.frameLocator("#emacs").locator(".xterm-helper-textarea").focus();
  for (const key of keys) {
    // biome-ignore lint/performance/noAwaitInLoops: keys go in order
    await page.keyboard.press(key);
  }
}

async function tryPackage(page: Page, name: string): Promise<void> {
  await page.locator(`#packages li[data-name="${name}"] button`).click();
  await waitFor(page, expected[name] ?? anyModeLine, bootSeconds);
  const action = actions[name];
  if (action) {
    await press(page, action.keys);
    await waitFor(page, action.shows, actionSeconds);
  }
  await Bun.sleep(settleMs);
}

async function isTryItOk(page: Page, name: string): Promise<boolean> {
  const start = Date.now();
  try {
    await tryPackage(page, name);
    console.error(`${name}: ok after ${seconds(start)}s`);
    return true;
  } catch (error) {
    console.error(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  } finally {
    await page.screenshot({ path: join(shots, `${name}.png`) });
  }
}

async function isEveryTryItOk(page: Page): Promise<boolean> {
  const start = Date.now();
  await page.goto(`http://localhost:${port}/`);
  await waitFor(page, welcome, bootSeconds);
  console.error(`welcome after ${seconds(start)}s`);
  const names = await page.locator("#packages li:has(button) h3 a").allInnerTexts();
  let isOk = true;
  for (const name of names) {
    // biome-ignore lint/performance/noAwaitInLoops: the packages share one Emacs
    isOk = (await isTryItOk(page, name)) && isOk;
  }
  return isOk;
}

const server: Subprocess = Bun.spawn(["bun", join(import.meta.dir, "serve.ts"), "--port", String(port), "--no-build"], {
  stderr: "inherit",
});
const browser: Browser = await chromium.launch({ channel: "chrome", headless: !values.headed });
let isOk = false;
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on("pageerror", (e) => console.error(`page error: ${e.message}`));
  isOk = await isEveryTryItOk(page);
} finally {
  await browser.close();
  server.kill();
}
process.exit(isOk ? 0 : 1);
