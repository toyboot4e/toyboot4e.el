// Builds the user image that wasmacs mounts at /home/user: the packages byte-compiled by Emacs 30, the Try it block
// of each README, the Lisp that runs them, and a repository with merges to run them in.

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { $ } from "bun";
import { group } from "./match.ts";
import { github, obstacle, readLock } from "./packages.ts";
import { parseReadme, type Readme } from "./readme.ts";

type Step = { commit: string } | { branch: string } | { switch: string } | { merge: string } | { delete: string };

const packageRequires = /^;+\s*Package-Requires:\s*(?<deps>.*)$/mu;
const dependency = /\((?<name>[\w.+-]+)\s+"[^"]*"\)/gu;
const packageInstall = /\(package-install\s+'(?<name>[\w.+-]+)\)/gu;
const emacsEval = /(?:^|\s)emacs\s[^\n]*--eval\b/u;
const continuedLine = /\\\n/gu;
const nonWord = /\W+/gu;

// The history of the demo repository, whose merges the Try its show
const history: Step[] = [
  { commit: "Start the project" },
  { commit: "Add a parser" },
  { branch: "feature/lexer" },
  { commit: "Lex numbers" },
  { switch: "main" },
  { commit: "Fix a typo" },
  { branch: "feature/repl" },
  { commit: "Add a REPL" },
  { switch: "feature/lexer" },
  { commit: "Lex strings" },
  { switch: "main" },
  { merge: "feature/lexer" },
  { commit: "Document the parser" },
  { switch: "feature/repl" },
  { commit: "Keep the REPL history" },
  { switch: "main" },
  { merge: "feature/repl" },
  { delete: "feature/lexer" },
  { branch: "feature/docs" },
  { commit: "Draft the manual" },
  { switch: "main" },
];

function env(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set: run in the dev shell`);
  }
  return value;
}

// The environment of a git that reads no configuration of the user's
function gitEnv(config: string, extra: Record<string, string> = {}): Record<string, string | undefined> {
  return { ...process.env, GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: "1", ...extra };
}

function git(cwd: string, config = "/dev/null"): $ {
  return $.cwd(cwd).env(gitEnv(config));
}

function stepArgs(step: Exclude<Step, { commit: string }>): string[] {
  if ("branch" in step) {
    return ["switch", "-q", "-c", step.branch];
  }
  if ("switch" in step) {
    return ["switch", "-q", step.switch];
  }
  if ("merge" in step) {
    return ["merge", "-q", "--no-ff", "-m", `Merge ${step.merge}`, step.merge];
  }
  return ["branch", "-q", "-D", step.delete];
}

async function runStep(sh: $, dir: string, step: Step, day: number): Promise<void> {
  const date = `2026-01-${String(day).padStart(2, "0")}T12:00:00`;
  const dated = gitEnv("/dev/null", { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
  if ("commit" in step) {
    const file = `notes/${step.commit.toLowerCase().replace(nonWord, "-")}.txt`;
    writeFileSync(join(dir, file), `${step.commit}\n`);
    await sh`git add ${file}`;
    await sh`git commit -q -m ${step.commit}`.env(dated);
  } else {
    await sh`git ${stepArgs(step)}`.env(dated);
  }
}

async function demoRepo(dir: string): Promise<void> {
  mkdirSync(join(dir, "notes"), { recursive: true });
  const sh = git(dir);
  await sh`git init -q -b main`;
  await sh`git config user.name Demo`;
  await sh`git config user.email demo@example.com`;
  for (const [i, step] of history.entries()) {
    // biome-ignore lint/performance/noAwaitInLoops: each step builds on the history of the last
    await runStep(sh, dir, step, i + 1);
  }
}

// The package at `commit`, or as committed in its clone under `source`
async function checkOut(name: string, commit: string, checkout: string, source?: string): Promise<void> {
  if (source) {
    const clone = pathToFileURL(join(source, `${name}.el`)).href;
    await git(dirname(checkout))`git clone -q --depth 1 ${clone} ${checkout}`;
    return;
  }
  mkdirSync(checkout);
  const sh = git(checkout);
  await sh`git init -q -b main`;
  await sh`git fetch -q --depth 1 ${github(name)} ${commit}`;
  await sh`git reset -q --hard FETCH_HEAD`;
}

async function clonePackage(
  [name, commit]: [string, string],
  work: string,
  home: string,
  source?: string,
): Promise<Demo> {
  const checkout = join(work, "src", `${name}.el`);
  await checkOut(name, commit, checkout, source);
  const insteadOf = `url.${checkout}.insteadOf`;
  await git(work, join(work, "gitconfig"))`git config --global ${insteadOf} ${github(name)}`;
  const readme = parseReadme(readFileSync(join(checkout, "README.org"), "utf8"));
  const el = readFileSync(join(checkout, `${name}.el`), "utf8");
  if (obstacle(name) === undefined) {
    checkTryIt(readme);
    writeFileSync(join(home, ".toyboot4e", `${name}.sh`), `${readme.tryIt.block}\n`);
  }
  return { ...readme, requires: requires(el, readme.tryIt.block) };
}

// package-vc-install fetches from the clones, so that the image has the state the READMEs were read from
async function clonePackages(lock: Map<string, string>, work: string, home: string, source?: string): Promise<Demo[]> {
  mkdirSync(join(work, "src"), { recursive: true });
  mkdirSync(join(home, ".toyboot4e"), { recursive: true });
  writeFileSync(join(work, "gitconfig"), "");
  const demos: Demo[] = [];
  for (const pin of lock) {
    // biome-ignore lint/performance/noAwaitInLoops: the clones write to one git config file
    demos.push(await clonePackage(pin, work, home, source));
  }
  return demos;
}

async function installPackages(packages: string[], work: string, home: string): Promise<void> {
  const emacs = env("WASMACS_EMACS");
  const install = join(import.meta.dir, "../home/install.el");
  const elpa = join(home, ".emacs.d/elpa");
  const urls = packages.filter((name) => obstacle(name) === undefined).map(github);
  await $`${emacs} --batch -l ${install} ${elpa} ${urls}`.env(gitEnv(join(work, "gitconfig")));
  const demo = join(home, ".emacs.d/lisp/toyboot4e-demo.el");
  mkdirSync(dirname(demo), { recursive: true });
  cpSync(join(import.meta.dir, "../home/toyboot4e-demo.el"), demo);
  await $`${emacs} --batch -f batch-byte-compile ${demo}`;
}

async function setUpGit(home: string): Promise<void> {
  await demoRepo(join(home, "demo"));
  // wasmacs's git has no templates, so a new repository would lack the hooks directory that a Try it writes to
  mkdirSync(join(home, ".git-templates/hooks"), { recursive: true });
  writeFileSync(
    join(home, ".gitconfig"),
    "[init]\n\ttemplateDir = /home/user/.git-templates\n[user]\n\tname = Demo\n\temail = demo@example.com\n",
  );
}

export type Demo = Readme & { requires: string[] };

// The packages that a package needs to run its Try it: those of its Package-Requires header but Emacs, and those that
// the Try it block installs
export function requires(source: string, tryBlock: string): string[] {
  const header = group(source.match(packageRequires), "deps") ?? "";
  const deps = [...header.matchAll(dependency)].map((m) => group(m, "name"));
  const installed = [...tryBlock.matchAll(packageInstall)].map((m) => group(m, "name"));
  return [...new Set([...deps, ...installed])].filter((d): d is string => d !== undefined && d !== "emacs");
}

export function checkTryIt(readme: Readme): void {
  if (!emacsEval.test(readme.tryIt.block.replace(continuedLine, " "))) {
    throw new Error(`${readme.name}: its Try it block runs no emacs with --eval`);
  }
}

// Writes the user image to `imagePath` and returns what the page shows of each package. `source` is a directory of
// NAME.el clones whose committed state is taken instead of the commits of packages.lock.json.
export async function buildHome(workDir: string, imagePath: string, source?: string): Promise<Demo[]> {
  const work = resolve(workDir);
  const home = join(work, "root/home/user");
  rmSync(work, { recursive: true, force: true });
  const lock = readLock();
  const demos = await clonePackages(lock, work, home, source);
  await installPackages([...lock.keys()], work, home);
  await setUpGit(home);
  const tar = env("GNU_TAR");
  await $`${tar} --format=gnu --sort=name --owner=1000 --group=1000 --numeric-owner --mtime=@0 -C ${join(work, "root")} -cf ${resolve(imagePath)} home/user`;
  return demos;
}
