import { describe, expect, test as it } from "bun:test";
import { orgToAnsi, orgToHtml, parseReadme } from "./readme.ts";

const org = `* demo.el

Do a thing, as [[https://example.com][another]] does:
=x= first.

#+html: <img src="https://example.com/a.png" />

** Install

#+begin_src emacs-lisp
(use-package demo)
#+end_src

=:vc= needs Emacs 30.

** Try it

In a terminal:

#+begin_src sh
emacs -Q --eval '(demo)'
#+end_src

Press =C-c=: it shows.
`;

describe("readme", () => {
  it("reads the summary, media, install and Try it of a README", () => {
    expect(parseReadme(org)).toStrictEqual({
      name: "demo",
      summary: "Do a thing, as [[https://example.com][another]] does: =x= first.",
      media: ['<img src="https://example.com/a.png" />'],
      install: "(use-package demo)",
      tryIt: { before: "In a terminal:", block: "emacs -Q --eval '(demo)'", after: "Press =C-c=: it shows." },
    });
  });

  it("fails on a README without Try it", () => {
    expect(() => parseReadme(org.replace("** Try it", "** Usage"))).toThrow('demo.el: no "Try it" section');
  });

  it("renders inline markup", () => {
    expect(orgToHtml("Press =C-c= in [[https://a.b][A]] <x>")).toBe(
      'Press <code>C-c</code> in <a href="https://a.b">A</a> &lt;x&gt;',
    );
    expect(orgToAnsi("Press =C-c=.")).toBe("Press \x1b[1;36mC-c\x1b[0m.");
  });
});
