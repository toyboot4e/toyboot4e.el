// Seeds wasmacs's /home/user with the image that the build made from the packages' READMEs, and boots the editor in
// the iframe, running a package's Try it when its button is pressed.

type Package = { name: string; summary: string; media: string[]; after: string; url: string };

const app = "./wasmacs/app/xterm-atomics-pdump.html?embed=1&options=parent";

// Where wasmacs's worker reads /home/user from, in wasmacs/app/src/emacs-atomics-pdump-worker.js
const idb = { name: "wasmacs-wasifs", version: 2, store: "snapshots", key: "wasmacs:user-filesystem.wasifs:v1" };

const statusLine = document.getElementById("status") as HTMLElement;
const frame = document.getElementById("emacs") as HTMLIFrameElement;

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

// The forms Emacs evaluates once it is up
let evals: string[] = [];

addEventListener("message", (event) => {
  if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
  if (event.data?.type === "wasmacs:options-request") {
    frame.contentWindow?.postMessage({ type: "wasmacs:options", extraEvals: evals }, location.origin);
  }
});

function boot(form: string) {
  evals = ['(load "~/.emacs.d/lisp/toyboot4e-demo" nil t)', form];
  frame.src = `${app}&t=${Date.now()}`;
  frame.focus();
}

async function listPackages() {
  const packages: Package[] = await (await fetch("./packages.json")).json();
  const list = document.getElementById("packages") as HTMLElement;
  for (const p of packages) {
    const item = document.createElement("article");
    item.innerHTML = `<h2><a href="${p.url}">${p.name}</a></h2><p>${p.summary}</p>${p.media.join("")}<p>${p.after}</p>`;
    const button = document.createElement("button");
    button.textContent = "Try it";
    button.title = "Restarts Emacs and runs the Try it of the README";
    button.addEventListener("click", () => boot(`(toyboot4e-demo-try ${JSON.stringify(p.name)})`));
    item.querySelector("h2")?.append(button);
    list.append(item);
  }
}

async function main() {
  listPackages();
  if (!crossOriginIsolated) {
    statusLine.textContent = "Reloading to enable SharedArrayBuffer…";
    return;
  }
  statusLine.textContent = "Loading the packages…";
  const image = new Uint8Array(await (await fetch("./home.wasifs")).arrayBuffer());
  await seedHome(image);
  statusLine.textContent = "";
  boot("(toyboot4e-demo-welcome)");
}

main();
