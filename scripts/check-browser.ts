#!/usr/bin/env bun

// Opens out/htdocs in headless Chrome, runs each package's Try it, and saves a screenshot of each in out/screenshots.
//
//   bun run check-browser [--headed]

import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Page } from "playwright-core";

const { values } = parseArgs({ options: { headed: { type: "boolean" } } });
const root = resolve(import.meta.dir, "..");
const shots = join(root, "out/screenshots");
mkdirSync(shots, { recursive: true });

const port = 8089;
const server = Bun.spawn(["bun", join(import.meta.dir, "serve.ts"), "--port", String(port), "--no-build"], {
  stderr: "inherit",
});

const screen = async (page: Page) => {
  const frame = page.frameLocator("#emacs");
  return (
    (await frame
      .locator(".xterm-rows")
      .textContent({ timeout: 1000 })
      .catch(() => "")) ?? ""
  );
};

async function waitFor(page: Page, re: RegExp, seconds: number) {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    if (re.test(await screen(page))) return;
    await Bun.sleep(500);
  }
  throw new Error(`timed out waiting for ${re}; the screen shows:\n${await screen(page)}`);
}

// The mode line of each Try it's Emacs once it is up
const expected: Record<string, RegExp> = {
  "evil-block-ghost": /<N>\s+\(Fundamental/,
  "magit-log-lanes": /\(Magit Log/,
  "magit-hook-output": /\(Magit/,
  "markdown-appear": /\(Markdown/,
};

// What to type after it is up, and what that shows: the instructions after each README's Try it block
const actions: Record<string, { keys: string[]; shows: RegExp }> = {
  "magit-hook-output": { keys: ["c", "c"], shows: /check 1/ },
};

let failed = false;
const browser = await chromium.launch({ channel: "chrome", headless: !values.headed });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on("pageerror", (e) => console.error(`page error: ${e.message}`));
  const t0 = Date.now();
  await page.goto(`http://localhost:${port}/`);
  await waitFor(page, /Pick a package/, 120);
  console.error(`welcome after ${Math.round((Date.now() - t0) / 1000)}s`);
  const names = await page.locator("#packages h3 a").allInnerTexts();
  for (const [i, name] of names.entries()) {
    const t1 = Date.now();
    await page.locator("#packages button").nth(i).click();
    try {
      await waitFor(page, expected[name] ?? /-UU/, 120);
      const action = actions[name];
      if (action) {
        // A click would also move point, as Emacs has the mouse
        await page.frameLocator("#emacs").locator(".xterm-helper-textarea").focus();
        for (const key of action.keys) await page.keyboard.press(key);
        await waitFor(page, action.shows, 60);
      }
      await Bun.sleep(1500);
      console.error(`${name}: ok after ${Math.round((Date.now() - t1) / 1000)}s`);
    } catch (e) {
      failed = true;
      console.error(`${name}: ${(e as Error).message}`);
    }
    await page.screenshot({ path: join(shots, `${name}.png`) });
  }
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
