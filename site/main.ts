// Seeds wasmacs's /home/user with the image that the build made from the packages' READMEs, and boots the editor in
// the iframe, running a package's Try it when its button is pressed.

interface Package {
  name: string;
  summary: string;
  media: string[];
  after: string;
  // Why it has no Try it
  obstacle?: string;
  url: string;
  requires: string[];
}

const app = "./wasmacs/app/xterm-atomics-pdump.html?embed=1&options=parent";

// Where wasmacs's worker reads /home/user from, in wasmacs/app/src/emacs-atomics-pdump-worker.js
const idb = { name: "wasmacs-wasifs", version: 2, store: "snapshots", key: "wasmacs:user-filesystem.wasifs:v1" };

// What a requirement changes in the Emacs of a Try it
const notes: Record<string, string> = {
  evil: "Turns on Evil (Vim bindings)",
};

const bytesPerMb = 1_000_000;

function element<T extends Element>(selector: string, type: new () => T, root: ParentNode = document): T {
  const found = root.querySelector(selector);
  if (!(found instanceof type)) {
    throw new Error(`${selector} is no ${type.name}`);
  }
  return found;
}

const statusLine = element("#status", HTMLElement);
const title = element("#title", HTMLElement);
const frame = element("#emacs", HTMLIFrameElement);
const editor = element(".window", HTMLElement);
const list = element("#packages", HTMLElement);

function seedHome(bytes: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(idb.name, idb.version);
    open.onupgradeneeded = (): void => {
      if (!open.result.objectStoreNames.contains(idb.store)) {
        open.result.createObjectStore(idb.store);
      }
    };
    open.onerror = (): void => reject(open.error);
    open.onsuccess = (): void => {
      const db = open.result;
      const tx = db.transaction(idb.store, "readwrite");
      tx.objectStore(idb.store).put(bytes, idb.key);
      tx.oncomplete = (): void => {
        db.close();
        resolve();
      };
      tx.onerror = (): void => reject(tx.error);
    };
  });
}

function mb(bytes: number): string {
  return (bytes / bytesPerMb).toFixed(1);
}

// Fetches gzipped `url`, showing how much has come
async function download(url: string, label: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!(res.ok && res.body)) {
    throw new Error(`${url}: ${res.status}`);
  }
  const total = Number(res.headers.get("content-length")) || 0;
  let received = 0;
  const progress = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(
      chunk: Uint8Array<ArrayBuffer>,
      controller: TransformStreamDefaultController<Uint8Array<ArrayBuffer>>,
    ): void {
      received += chunk.length;
      statusLine.textContent = total ? `${label} ${mb(received)} / ${mb(total)} MB` : `${label} ${mb(received)} MB`;
      controller.enqueue(chunk);
    },
  });
  const body = res.body.pipeThrough(progress).pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(body).arrayBuffer());
}

// The forms Emacs evaluates once it is up
let evals: string[] = [];

addEventListener("message", (event) => {
  if (event.origin !== location.origin || event.source !== frame.contentWindow) {
    return;
  }
  if (event.data?.type === "wasmacs:options-request") {
    frame.contentWindow?.postMessage({ type: "wasmacs:options", extraEvals: evals }, location.origin);
  }
});

frame.addEventListener("load", () => {
  if (frame.src === "about:blank") {
    return;
  }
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

function showBooting(name?: string): void {
  title.textContent = name ? `${name}: Try it` : "GNU Emacs";
  statusLine.textContent = "Booting Emacs…";
  for (const li of list.children) {
    li.classList.toggle("active", li.getAttribute("data-name") === name);
  }
}

// Returns false if a later boot took over meanwhile
async function isSeeded(seed: Uint8Array, mine: number): Promise<boolean> {
  await blankFrame();
  if (mine !== generation) {
    return false;
  }
  await seedHome(seed);
  return mine === generation;
}

// Every boot starts from the built image. The old editor is unloaded first, so that its last save of /home/user
// cannot land after the seed.
async function boot(form: string, name?: string): Promise<void> {
  if (!image) {
    return;
  }
  generation += 1;
  const mine = generation;
  showBooting(name);
  if (await isSeeded(image, mine)) {
    evals = ['(load "~/.emacs.d/lisp/toyboot4e-demo" nil t)', form];
    frame.src = `${app}&t=${Date.now()}`;
  }
}

function badge(requirement: string): HTMLSpanElement {
  const span = document.createElement("span");
  span.textContent = requirement;
  if (requirement === "evil") {
    span.className = "evil";
  }
  span.title = notes[requirement] ?? "";
  return span;
}

function noteParagraph(note: string): HTMLParagraphElement {
  const p = document.createElement("p");
  p.className = "note";
  p.textContent = note;
  return p;
}

function fillNeeds(needs: HTMLElement, requirements: string[]): void {
  if (requirements.length === 0) {
    needs.remove();
    return;
  }
  needs.append(...requirements.map(badge));
  const noted = requirements.map((r) => notes[r]).filter((n): n is string => n !== undefined);
  needs.after(...noted.map(noteParagraph));
}

function cardElement(p: Package): HTMLLIElement {
  const li = document.createElement("li");
  li.setAttribute("data-name", p.name);
  li.innerHTML = `
    <header><h3><a></a></h3><button type="button">Try it</button></header>
    <div class="needs"></div>
    <p class="summary">${p.summary}</p>
    ${p.media.join("")}
    <p class="next"><b>Then</b>: ${p.after}</p>`;
  return li;
}

function wireTryIt(li: HTMLLIElement, p: Package): void {
  const button = element("button", HTMLButtonElement, li);
  const next = element(".next", HTMLElement, li);
  if (p.obstacle) {
    button.remove();
    next.textContent = p.obstacle;
    return;
  }
  if (!p.after) {
    next.remove();
  }
  button.addEventListener("click", () => {
    // On a narrow screen the list is below the editor
    editor.scrollIntoView({ block: "nearest" });
    boot(`(toyboot4e-demo-try ${JSON.stringify(p.name)})`, p.name);
  });
}

function card(p: Package): HTMLLIElement {
  const li = cardElement(p);
  const link = element("h3 a", HTMLAnchorElement, li);
  link.href = p.url;
  link.textContent = p.name;
  fillNeeds(element(".needs", HTMLElement, li), p.requires);
  wireTryIt(li, p);
  return li;
}

async function main(): Promise<void> {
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
