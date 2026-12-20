// Builds the user image that wasmacs mounts at /home/user: the packages byte-compiled by Emacs 30, the Try it block
// of each README, the Lisp that runs them, and a repository with merges to run them in.

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { $ } from "bun";
import { parseReadme, type Readme } from "./readme.ts";

// The packages whose Try it works without network
export const packages = ["evil-block-ghost", "magit-log-lanes", "magit-hook-output", "markdown-appear"];

const github = (name: string) => `https://github.com/toyboot4e/${name}.el`;

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set: run in the dev shell`);
  return value;
}

// Git that reads no configuration of the user's
const git = (cwd: string, config = "/dev/null") =>
  $.cwd(cwd).env({ ...process.env, GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: "1" });

export type Demo = Readme & { requires: string[] };

// The packages that a package needs to run its Try it: those of its Package-Requires header but Emacs, and those that
// the Try it block installs
export function requires(source: string, tryBlock: string): string[] {
  const header = source.match(/^;+\s*Package-Requires:\s*(.*)$/m)?.[1] ?? "";
  const deps = [...header.matchAll(/\(([\w.+-]+)\s+"[^"]*"\)/g)].map((m) => m[1]);
  const installed = [...tryBlock.matchAll(/\(package-install\s+'([\w.+-]+)\)/g)].map((m) => m[1]);
  return [...new Set([...deps, ...installed])].filter((d) => d !== "emacs");
}

export function checkTryIt(readme: Readme) {
  if (!/(^|\s)emacs\s[^\n]*--eval\b/.test(readme.tryIt.block.replace(/\\\n/g, " "))) {
    throw new Error(`${readme.name}: its Try it block runs no emacs with --eval`);
  }
}

async function demoRepo(dir: string) {
  mkdirSync(dir, { recursive: true });
  const sh = git(dir);
  await sh`git init -q -b main`;
  await sh`git config user.name Demo`;
  await sh`git config user.email demo@example.com`;
  let day = 0;
  const dated = () => {
    const d = `2026-01-${String(++day).padStart(2, "0")}T12:00:00`;
    return { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d };
  };
  const commit = async (subject: string) => {
    const file = `notes/${subject.toLowerCase().replace(/\W+/g, "-")}.txt`;
    mkdirSync(join(dir, "notes"), { recursive: true });
    writeFileSync(join(dir, file), `${subject}\n`);
    await sh`git add ${file}`;
    await sh`git commit -q -m ${subject}`.env(dated());
  };
  const merge = (branch: string) => sh`git merge -q --no-ff -m ${`Merge ${branch}`} ${branch}`.env(dated());
  await commit("Start the project");
  await commit("Add a parser");
  await sh`git switch -q -c feature/lexer`;
  await commit("Lex numbers");
  await sh`git switch -q main`;
  await commit("Fix a typo");
  await sh`git switch -q -c feature/repl`;
  await commit("Add a REPL");
  await sh`git switch -q feature/lexer`;
  await commit("Lex strings");
  await sh`git switch -q main`;
  await merge("feature/lexer");
  await commit("Document the parser");
  await sh`git switch -q feature/repl`;
  await commit("Keep the REPL history");
  await sh`git switch -q main`;
  await merge("feature/repl");
  await sh`git branch -q -D feature/lexer`;
  await sh`git switch -q -c feature/docs`;
  await commit("Draft the manual");
  await sh`git switch -q main`;
}

// Writes the user image to `image` and returns what the page shows of each package. `source` is a directory of NAME.el clones whose
// committed state is taken instead of GitHub.
export async function buildHome(workDir: string, imagePath: string, source?: string): Promise<Demo[]> {
  const work = resolve(workDir);
  const image = resolve(imagePath);
  rmSync(work, { recursive: true, force: true });
  const home = join(work, "root/home/user");
  const src = join(work, "src");
  mkdirSync(join(home, ".emacs.d/lisp"), { recursive: true });
  mkdirSync(join(home, ".toyboot4e"), { recursive: true });
  mkdirSync(src, { recursive: true });

  // package-vc-install fetches from the clones, so that the image has the state the READMEs were read from
  const gitconfig = join(work, "gitconfig");
  writeFileSync(gitconfig, "");
  const demos: Demo[] = [];
  for (const name of packages) {
    const checkout = join(src, `${name}.el`);
    await git(
      work,
    )`git clone -q --depth 1 ${source ? `file://${join(source, `${name}.el`)}` : github(name)} ${checkout}`;
    await git(work, gitconfig)`git config --global ${`url.${checkout}.insteadOf`} ${github(name)}`;
    const readme = parseReadme(readFileSync(join(checkout, "README.org"), "utf8"));
    checkTryIt(readme);
    const el = readFileSync(join(checkout, `${name}.el`), "utf8");
    demos.push({ ...readme, requires: requires(el, readme.tryIt.block) });
    writeFileSync(join(home, ".toyboot4e", `${name}.sh`), `${readme.tryIt.block}\n`);
  }

  const emacs = env("WASMACS_EMACS");
  const install = join(import.meta.dir, "../home/install.el");
  await $`${emacs} --batch -l ${install} ${join(home, ".emacs.d/elpa")} ${packages.map(github)}`.env({
    ...process.env,
    GIT_CONFIG_GLOBAL: gitconfig,
    GIT_CONFIG_NOSYSTEM: "1",
  });
  const demo = join(import.meta.dir, "../home/toyboot4e-demo.el");
  cpSync(demo, join(home, ".emacs.d/lisp/toyboot4e-demo.el"));
  await $`${emacs} --batch -f batch-byte-compile ${join(home, ".emacs.d/lisp/toyboot4e-demo.el")}`;
  await demoRepo(join(home, "demo"));
  // wasmacs's git has no templates, so a new repository would lack the hooks directory that a Try it writes to
  mkdirSync(join(home, ".git-templates/hooks"), { recursive: true });
  writeFileSync(
    join(home, ".gitconfig"),
    "[init]\n\ttemplateDir = /home/user/.git-templates\n[user]\n\tname = Demo\n\temail = demo@example.com\n",
  );

  await $`${env("GNU_TAR")} --format=gnu --sort=name --owner=1000 --group=1000 --numeric-owner --mtime=@0 -C ${join(work, "root")} -cf ${image} home/user`;
  return demos;
}
