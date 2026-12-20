// The prebuilt GitHub Pages bundle of wasmacs (GNU Emacs on WebAssembly), at a pinned commit.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { $ } from "bun";

export const wasmacsRepo = "https://github.com/modeverv/wasmacs";
export const wasmacsCommit = "814bcfdc5e762039cdbb9820a4614db9ed2fd61e";

// The page of the editor, relative to the bundle
export const wasmacsApp = "app/xterm-atomics-pdump.html";

// Returns the bundle's directory, fetched into `cache` once per commit
export async function fetchWasmacs(cache: string): Promise<string> {
  const dir = join(cache, `wasmacs-${wasmacsCommit}`);
  const docs = join(dir, "docs");
  if (existsSync(join(docs, wasmacsApp))) return docs;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const git = $.cwd(dir);
  await git`git init -q`;
  await git`git remote add origin ${wasmacsRepo}`;
  await git`git sparse-checkout set --no-cone /docs/ /LICENSE /LICENSES/ /NOTICE.md`;
  await git`git fetch -q --depth 1 --filter=blob:none origin ${wasmacsCommit}`;
  await git`git checkout -q FETCH_HEAD`;
  return docs;
}

// Colours of the terminal around Emacs, from modus-operandi, the theme of toyboot4e-demo.el
const terminalStyle =
  "<style>:root{--vscode-terminal-background:#ffffff;--vscode-terminal-foreground:#000000;" +
  "--vscode-terminalCursor-foreground:#000000;--vscode-terminalCursor-background:#ffffff;" +
  "--vscode-terminal-selectionBackground:#bdbdbd}body{background:#ffffff}</style>";

// wasmacs takes no option for these, so the copy in `bundle` is patched: each edit must still apply
const patches: { file: string; from: string; to: string }[] = [
  {
    file: "app/src/xterm-emacs-terminal.js",
    from: "export const DEFAULT_XTERM_FONT_SIZE = 20;",
    to: "export const DEFAULT_XTERM_FONT_SIZE = 14;",
  },
  {
    file: "app/src/xterm-emacs-terminal.js",
    from: 'fontFamily: "monospace",',
    to: 'fontFamily: "ui-monospace, Menlo, Consolas, \\"DejaVu Sans Mono\\", monospace",',
  },
  { file: wasmacsApp, from: "</head>", to: `${terminalStyle}</head>` },
];

export function patchWasmacs(bundle: string) {
  for (const { file, from, to } of patches) {
    const path = join(bundle, file);
    const text = readFileSync(path, "utf8");
    const count = text.split(from).length - 1;
    if (count !== 1) throw new Error(`${file}: expected one ${JSON.stringify(from)}, found ${count}`);
    writeFileSync(path, text.replace(from, to));
  }
}
