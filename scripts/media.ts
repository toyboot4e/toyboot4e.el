// The pictures of the READMEs, downloaded into the site: a cross-origin isolated page can't show GitHub's attachments.

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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

// Rewrites the src of `html` to copies in `dir`, which `prefix` reaches from the page
export async function localizeMedia(html: string, dir: string, prefix: string): Promise<string> {
  mkdirSync(dir, { recursive: true });
  const urls = [...new Set([...html.matchAll(/\ssrc="(https?:\/\/[^"]+)"/g)].map((m) => m[1]))];
  let out = html;
  for (const url of urls) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    const ext = extensions[type];
    if (!ext) throw new Error(`${url}: unexpected content type ${type}`);
    const name = `${createHash("sha256").update(url).digest("hex").slice(0, 16)}.${ext}`;
    writeFileSync(join(dir, name), new Uint8Array(await res.arrayBuffer()));
    out = out.replaceAll(`src="${url}"`, `src="${prefix}${name}"`);
  }
  return out;
}
