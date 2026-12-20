// Reads what the demo shows of a package from its README.org, so that the README stays the only place to maintain it.

export type Readme = {
  name: string;
  summary: string;
  media: string[];
  install: string;
  tryIt: { before: string; block: string; after: string };
};

type Section = { heading: string; body: string[] };

function sections(org: string): Section[] {
  const out: Section[] = [];
  for (const line of org.split("\n")) {
    const m = line.match(/^\*+ (.*)$/);
    if (m) out.push({ heading: m[1].trim(), body: [] });
    else out.at(-1)?.body.push(line);
  }
  return out;
}

function paragraphs(lines: string[]): string[] {
  return lines
    .join("\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function srcBlock(lines: string[], lang: string): { before: string[]; block: string; after: string[] } | undefined {
  const start = lines.findIndex((l) => new RegExp(`^#\\+begin_src ${lang}\\b`, "i").test(l));
  if (start < 0) return undefined;
  const end = lines.findIndex((l, i) => i > start && /^#\+end_src\b/i.test(l));
  if (end < 0) throw new Error(`unterminated ${lang} block`);
  return { before: lines.slice(0, start), block: lines.slice(start + 1, end).join("\n"), after: lines.slice(end + 1) };
}

function prose(lines: string[]): string {
  return paragraphs(lines.filter((l) => !l.startsWith("#+")))
    .map((p) => p.replace(/\s*\n\s*/g, " "))
    .join("\n\n");
}

export function parseReadme(org: string): Readme {
  const [top, ...rest] = sections(org);
  if (!top) throw new Error("no heading");
  const find = (heading: string) => {
    const s = rest.find((s) => s.heading === heading);
    if (!s) throw new Error(`${top.heading}: no "${heading}" section`);
    return s.body;
  };
  const install = srcBlock(find("Install"), "emacs-lisp");
  const tryIt = srcBlock(find("Try it"), "sh");
  if (!install) throw new Error(`${top.heading}: no emacs-lisp block in Install`);
  if (!tryIt) throw new Error(`${top.heading}: no sh block in Try it`);
  return {
    name: top.heading.replace(/\.el$/, ""),
    summary: paragraphs(top.body.filter((l) => !l.startsWith("#+")))[0]?.replace(/\s*\n\s*/g, " ") ?? "",
    media: top.body.filter((l) => l.startsWith("#+html:")).map((l) => l.replace(/^#\+html:\s*/, "")),
    install: install.block,
    tryIt: { before: prose(tryIt.before), block: tryIt.block, after: prose(tryIt.after) },
  };
}

// Org's inline markup, for a page
export function orgToHtml(text: string): string {
  const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return escapeHtml(text)
    .replace(/\[\[([^\]]+)\]\[([^\]]+)\]\]/g, (_, url, label) => `<a href="${url}">${label}</a>`)
    .replace(/\[\[([^\]]+)\]\]/g, (_, url) => `<a href="${url}">${url}</a>`)
    .replace(/(^|[\s(])[=~]([^=~\n]+?)[=~](?=[\s.,;:!?)]|$)/g, "$1<code>$2</code>");
}

// Org's inline markup, for a terminal
export function orgToAnsi(text: string): string {
  return text
    .replace(/\[\[([^\]]+)\]\[([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/(^|[\s(])[=~]([^=~\n]+?)[=~](?=[\s.,;:!?)]|$)/g, "$1\x1b[1;36m$2\x1b[0m");
}
