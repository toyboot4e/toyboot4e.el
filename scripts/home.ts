// Builds the user image that wasmacs mounts at /home/user: the packages byte-compiled by Emacs 30, the Try it block
// of each README, the Lisp that runs them, and a repository with merges to run them in.

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { $ } from "bun";
import { group } from "./match.ts";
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

function github(name: string): string {
  return `https://github.com/toyboot4e/${name}.el`;
}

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

function origin(name: string, source?: string): string {
  if (!source) {
    return github(name);
  }
  const clone = join(source, `${name}.el`);
  return `file://${clone}`;
}

async function clonePackage(name: string, work: string, home: string, source?: string): Promise<Demo> {
  const checkout = join(work, "src", `${name}.el`);
  await git(work)`git clone -q --depth 1 ${origin(name, source)} ${checkout}`;
  const insteadOf = `url.${checkout}.insteadOf`;
  await git(work, join(work, "gitconfig"))`git config --global ${insteadOf} ${github(name)}`;
  const readme = parseReadme(readFileSync(join(checkout, "README.org"), "utf8"));
  checkTryIt(readme);
  const el = readFileSync(join(checkout, `${name}.el`), "utf8");
  writeFileSync(join(home, ".toyboot4e", `${name}.sh`), `${readme.tryIt.block}\n`);
  return { ...readme, requires: requires(el, readme.tryIt.block) };
}

// package-vc-install fetches from the clones, so that the image has the state the READMEs were read from
async function clonePackages(work: string, home: string, source?: string): Promise<Demo[]> {
  mkdirSync(join(work, "src"), { recursive: true });
  mkdirSync(join(home, ".toyboot4e"), { recursive: true });
  writeFileSync(join(work, "gitconfig"), "");
  const demos: Demo[] = [];
  for (const name of packages) {
    // biome-ignore lint/performance/noAwaitInLoops: the clones write to one git config file
    demos.push(await clonePackage(name, work, home, source));
  }
  return demos;
}

async function installPackages(work: string, home: string): Promise<void> {
  const emacs = env("WASMACS_EMACS");
  const install = join(import.meta.dir, "../home/install.el");
  const elpa = join(home, ".emacs.d/elpa");
  await $`${emacs} --batch -l ${install} ${elpa} ${packages.map(github)}`.env(gitEnv(join(work, "gitconfig")));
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

// The packages whose Try it works without network
export const packages: string[] = ["evil-block-ghost", "magit-log-lanes", "magit-hook-output", "markdown-appear"];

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
// NAME.el clones whose committed state is taken instead of GitHub.
export async function buildHome(workDir: string, imagePath: string, source?: string): Promise<Demo[]> {
  const work = resolve(workDir);
  const home = join(work, "root/home/user");
  rmSync(work, { recursive: true, force: true });
  const demos = await clonePackages(work, home, source);
  await installPackages(work, home);
  await setUpGit(home);
  const tar = env("GNU_TAR");
  await $`${tar} --format=gnu --sort=name --owner=1000 --group=1000 --numeric-owner --mtime=@0 -C ${join(work, "root")} -cf ${resolve(imagePath)} home/user`;
  return demos;
}
