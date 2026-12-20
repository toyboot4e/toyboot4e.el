// Reads what the demo shows of a package from its README.org, so that the README stays the only place to maintain it.

import { group } from "./match.ts";

interface Section {
  heading: string;
  body: string[];
}

interface SrcBlock {
  before: string[];
  block: string;
  after: string[];
}

const headingLine = /^\*+ (?<heading>.*)$/u;
const blankLine = /\n\s*\n/u;
const endSrc = /^#\+end_src\b/iu;
const lineBreak = /\s*\n\s*/gu;
const elSuffix = /\.el$/u;
const htmlKeyword = /^#\+html:\s*/u;
const labelledLink = /\[\[(?<url>[^\]]+)\]\[(?<label>[^\]]+)\]\]/gu;
const bareLink = /\[\[(?<url>[^\]]+)\]\]/gu;
const verbatim = /(?<lead>^|[\s(])[=~](?<code>[^=~\n]+?)[=~](?=[\s.,;:!?)]|$)/gu;

function sections(org: string): Section[] {
  const out: Section[] = [];
  for (const line of org.split("\n")) {
    const heading = group(headingLine.exec(line), "heading");
    if (heading === undefined) {
      out.at(-1)?.body.push(line);
    } else {
      out.push({ heading: heading.trim(), body: [] });
    }
  }
  return out;
}

function paragraphs(lines: string[]): string[] {
  return lines
    .join("\n")
    .split(blankLine)
    .map((p) => p.trim())
    .filter(Boolean);
}

function srcBlock(lines: string[], lang: string): SrcBlock | undefined {
  const begin = new RegExp(`^#\\+begin_src ${lang}\\b`, "iu");
  const start = lines.findIndex((l) => begin.test(l));
  if (start === -1) {
    return undefined;
  }
  const end = lines.findIndex((l, i) => i > start && endSrc.test(l));
  if (end === -1) {
    throw new Error(`unterminated ${lang} block`);
  }
  return { before: lines.slice(0, start), block: lines.slice(start + 1, end).join("\n"), after: lines.slice(end + 1) };
}

function prose(lines: string[]): string {
  return paragraphs(lines.filter((l) => !l.startsWith("#+")))
    .map((p) => p.replace(lineBreak, " "))
    .join("\n\n");
}

function sectionBlock(name: string, sectionList: Section[], heading: string, lang: string): SrcBlock {
  const section = sectionList.find((s) => s.heading === heading);
  if (!section) {
    throw new Error(`${name}: no "${heading}" section`);
  }
  const block = srcBlock(section.body, lang);
  if (!block) {
    throw new Error(`${name}: no ${lang} block in ${heading}`);
  }
  return block;
}

function escapeHtml(s: string): string {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export interface Readme {
  name: string;
  summary: string;
  media: string[];
  install: string;
  tryIt: { before: string; block: string; after: string };
}

export function parseReadme(org: string): Readme {
  const [top, ...rest] = sections(org);
  if (!top) {
    throw new Error("no heading");
  }
  const install = sectionBlock(top.heading, rest, "Install", "emacs-lisp");
  const tryIt = sectionBlock(top.heading, rest, "Try it", "sh");
  return {
    name: top.heading.replace(elSuffix, ""),
    summary: paragraphs(top.body.filter((l) => !l.startsWith("#+")))[0]?.replace(lineBreak, " ") ?? "",
    media: top.body.filter((l) => l.startsWith("#+html:")).map((l) => l.replace(htmlKeyword, "")),
    install: install.block,
    tryIt: { before: prose(tryIt.before), block: tryIt.block, after: prose(tryIt.after) },
  };
}

// Org's inline markup, for a page
export function orgToHtml(text: string): string {
  return escapeHtml(text)
    .replace(labelledLink, '<a href="$<url>">$<label></a>')
    .replace(bareLink, '<a href="$<url>">$<url></a>')
    .replace(verbatim, "$<lead><code>$<code></code>");
}

// Org's inline markup, for a terminal
export function orgToAnsi(text: string): string {
  return text
    .replace(labelledLink, "$<label>")
    .replace(bareLink, "$<url>")
    .replace(verbatim, "$<lead>\x1b[1;36m$<code>\x1b[0m");
}
