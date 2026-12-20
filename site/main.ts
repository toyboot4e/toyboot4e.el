// Seeds wasmacs's /home/user with the image that the build made from the packages' READMEs, and boots the editor in
// the iframe, running a package's Try it when its button is pressed.

type Package = { name: string; summary: string; media: string[]; after: string; url: string; requires: string[] };

const app = "./wasmacs/app/xterm-atomics-pdump.html?embed=1&options=parent";

// Where wasmacs's worker reads /home/user from, in wasmacs/app/src/emacs-atomics-pdump-worker.js
const idb = { name: "wasmacs-wasifs", version: 2, store: "snapshots", key: "wasmacs:user-filesystem.wasifs:v1" };

// What a requirement changes in the Emacs of a Try it
const notes: Record<string, string> = {
  evil: "Turns on Evil (Vim bindings)",
};

const byId = (id: string) => document.getElementById(id) as HTMLElement;
const statusLine = byId("status");
const title = byId("title");
const frame = byId("emacs") as HTMLIFrameElement;
const list = byId("packages");

function seedHome(bytes: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(idb.name, idb.version);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains(idb.store)) open.result.createObjectStore(idb.store);
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(idb.store, "readwrite");
      tx.objectStore(idb.store).put(bytes, idb.key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    };
  });
}

// Fetches gzipped `url`, showing how much has come
async function download(url: string, label: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${url}: ${res.status}`);
  const total = Number(res.headers.get("content-length")) || 0;
  const mb = (n: number) => (n / 1e6).toFixed(1);
  let received = 0;
  const progress = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.length;
      statusLine.textContent = total ? `${label} ${mb(received)} / ${mb(total)} MB` : `${label} ${mb(received)} MB`;
      controller.enqueue(chunk);
    },
  });
  const gunzip = new DecompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>;
  const body = res.body.pipeThrough(progress).pipeThrough(gunzip);
  return new Uint8Array(await new Response(body).arrayBuffer());
}

// The forms Emacs evaluates once it is up
let evals: string[] = [];

addEventListener("message", (event) => {
  if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
  if (event.data?.type === "wasmacs:options-request") {
    frame.contentWindow?.postMessage({ type: "wasmacs:options", extraEvals: evals }, location.origin);
  }
});

frame.addEventListener("load", () => {
  if (frame.src === "about:blank") return;
  statusLine.textContent = "";
  frame.focus();
});

// The image the build made; wasmacs saves /home/user over it whenever Emacs changes a file
let image: Uint8Array | undefined;
let generation = 0;

function blankFrame(): Promise<void> {
  return new Promise((resolve) => {
    frame.addEventListener("load", () => resolve(), { once: true });
    frame.src = "about:blank";
  });
}

// Every boot starts from the built image. The old editor is unloaded first, so that its last save of /home/user
// cannot land after the seed.
async function boot(form: string, name?: string) {
  if (!image) return;
  const mine = ++generation;
  title.textContent = name ? `${name}: Try it` : "GNU Emacs";
  statusLine.textContent = "Booting Emacs…";
  for (const li of list.children) li.classList.toggle("active", (li as HTMLElement).dataset.name === name);
  await blankFrame();
  if (mine !== generation) return;
  await seedHome(image);
  if (mine !== generation) return;
  evals = ['(load "~/.emacs.d/lisp/toyboot4e-demo" nil t)', form];
  frame.src = `${app}&t=${Date.now()}`;
}

function card(p: Package): HTMLLIElement {
  const li = document.createElement("li");
  li.dataset.name = p.name;
  li.innerHTML = `
    <header><h3><a></a></h3><button type="button">Try it</button></header>
    <div class="needs"></div>
    <p class="summary">${p.summary}</p>
    ${p.media.join("")}
    <p class="next"><b>Then</b>: ${p.after}</p>`;
  const link = li.querySelector("h3 a") as HTMLAnchorElement;
  link.href = p.url;
  link.textContent = p.name;
  const needs = li.querySelector(".needs") as HTMLElement;
  for (const r of p.requires) {
    const badge = document.createElement("span");
    badge.textContent = r;
    if (r === "evil") badge.className = "evil";
    if (notes[r]) badge.title = notes[r];
    needs.append(badge);
  }
  for (const r of p.requires.filter((r) => notes[r])) {
    const note = document.createElement("p");
    note.className = "note";
    note.textContent = notes[r];
    needs.after(note);
  }
  if (!p.requires.length) needs.remove();
  if (!p.after) li.querySelector(".next")?.remove();
  li.querySelector("button")?.addEventListener("click", () =>
    boot(`(toyboot4e-demo-try ${JSON.stringify(p.name)})`, p.name),
  );
  return li;
}

async function main() {
  const packages: Package[] = await (await fetch("./packages.json")).json();
  list.append(...packages.map(card));
  if (!crossOriginIsolated) {
    statusLine.textContent = "Reloading to enable SharedArrayBuffer…";
    return;
  }
  image = await download("./home.wasifs.gz", "Packages");
  await boot("(toyboot4e-demo-welcome)");
}

main();
