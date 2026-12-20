// The pictures of the READMEs, downloaded into the site: a cross-origin isolated page can't show GitHub's attachments.

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { group } from "./match.ts";

const extensions: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

const remoteSrc = /\ssrc="(?<url>https?:\/\/[^"]+)"/gu;

// Hex digits of the URL's hash that name its copy
const nameLength = 16;

// Downloads `url` into `dir` and returns the copy's name
async function download(url: string, dir: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`${url}: ${res.status}`);
  }
  const type = (res.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
  const ext = extensions[type];
  if (!ext) {
    throw new Error(`${url}: unexpected content type ${type}`);
  }
  const name = `${createHash("sha256").update(url).digest("hex").slice(0, nameLength)}.${ext}`;
  writeFileSync(join(dir, name), new Uint8Array(await res.arrayBuffer()));
  return name;
}

// Rewrites the src of `html` to copies in `dir`, which `prefix` reaches from the page
export async function localizeMedia(html: string, dir: string, prefix: string): Promise<string> {
  mkdirSync(dir, { recursive: true });
  const urls = [...new Set([...html.matchAll(remoteSrc)].map((m) => group(m, "url") ?? ""))];
  const names = await Promise.all(urls.map((url) => download(url, dir)));
  const copies = new Map(urls.map((url, i) => [url, `${prefix}${names[i] ?? ""}`]));
  return html.replace(remoteSrc, (src: string, url: string) => src.replace(url, copies.get(url) ?? url));
}
