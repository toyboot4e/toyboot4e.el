// biome-ignore-all lint/suspicious/noTemplateCurlyInString: the patches quote wasmacs's templates
// The prebuilt GitHub Pages bundle of wasmacs (GNU Emacs on WebAssembly), at a pinned commit.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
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

const worker = "app/src/emacs-atomics-pdump-worker.js";
const artifacts = "artifacts/emacs-browser-atomics-pdump";

// Served gzipped, since Cloudflare compresses no application/octet-stream: the Lisp of Emacs and its dump
const gzipped = (bundle: string) => [
  ...readdirSync(join(bundle, artifacts, "temacs.data.parts"))
    .filter((f) => f.startsWith("part-"))
    .map((f) => join(artifacts, "temacs.data.parts", f)),
  join(artifacts, "bootstrap-emacs.pdmp"),
];

const unzip = (response: string) =>
  `new Response(${response}.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()`;

// wasmacs takes no option for these, so the copy in `bundle` is patched: each edit must still apply as many times
const patches: { file: string; from: string; to: string; count?: number }[] = [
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
  // Each boot fetched every artifact anew, past the browser's cache: they change only with the commit
  {
    file: worker,
    from: "const ARTIFACT_CACHE_BUST = Date.now().toString(36);",
    to: `const ARTIFACT_CACHE_BUST = "${wasmacsCommit.slice(0, 12)}";`,
  },
  { file: worker, from: '{ cache: "no-store" }', to: "{}", count: 3 },
  {
    file: wasmacsApp,
    from: 'new Worker("./src/emacs-atomics-pdump-worker.js?v=" + Date.now())',
    to: `new Worker("./src/emacs-atomics-pdump-worker.js?v=${wasmacsCommit.slice(0, 12)}")`,
  },
  {
    file: worker,
    from: "const partUrl = new URL(`${packageUrl.pathname}.parts/${part.name}`, packageUrl);",
    to: "const partUrl = new URL(`${packageUrl.pathname}.parts/${part.name}.gz`, packageUrl);",
  },
  {
    file: worker,
    from: "const buffer = await response.arrayBuffer();",
    to: `const buffer = await ${unzip("response")};`,
  },
  {
    file: wasmacsApp,
    from: 'const resp = await fetch(`${BUNDLED_PDMP_URL}?v=${Date.now()}`, { cache: "no-store" });',
    to: `const resp = await fetch(\`\${BUNDLED_PDMP_URL}.gz?v=${wasmacsCommit.slice(0, 12)}\`);`,
  },
  {
    file: wasmacsApp,
    from: "const bytes = new Uint8Array(await resp.arrayBuffer());\n  pdmpEl.textContent",
    to: `const bytes = new Uint8Array(await ${unzip("resp")});\n  pdmpEl.textContent`,
  },
];

export function patchWasmacs(bundle: string) {
  for (const { file, from, to, count = 1 } of patches) {
    const path = join(bundle, file);
    const text = readFileSync(path, "utf8");
    const found = text.split(from).length - 1;
    if (found !== count) throw new Error(`${file}: expected ${count} of ${JSON.stringify(from)}, found ${found}`);
    writeFileSync(path, text.replaceAll(from, to));
  }
  for (const file of gzipped(bundle)) {
    const path = join(bundle, file);
    writeFileSync(`${path}.gz`, gzipSync(readFileSync(path), { level: 9 }));
    rmSync(path);
  }
}
