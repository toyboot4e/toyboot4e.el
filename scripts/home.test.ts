import { describe, expect, test as it } from "bun:test";
import { requires } from "./home.ts";

describe("requires", () => {
  it("reads what a package needs from its header and its Try it", () => {
    const el = `;;; demo.el --- Demo -*- lexical-binding: t -*-\n;; Package-Requires: ((emacs "29.1") (evil "1.15"))\n`;
    expect(requires(el, "emacs -Q --eval '(progn (package-install 'magit) (package-install 'evil))'")).toStrictEqual([
      "evil",
      "magit",
    ]);
    expect(requires(";;; demo.el\n", "emacs -Q")).toStrictEqual([]);
  });
});
