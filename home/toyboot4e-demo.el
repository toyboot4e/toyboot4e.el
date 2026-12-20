;;; toyboot4e-demo.el --- Run the Try it of a package's README in wasmacs -*- lexical-binding: t -*-

;;; Commentary:

;; A README's Try it is a shell command line that starts Emacs with --eval forms.  `toyboot4e-demo-try' runs it with
;; the browser's sh, in which `emacs' prints its arguments instead, and evaluates the forms in this Emacs.  The page
;; gives no network, and the image holds the packages already: installing one activates it instead.

;;; Code:

(require 'package)

(defvar toyboot4e-demo-directory (expand-file-name "~/.toyboot4e/")
  "Where the Try it blocks are, as NAME.sh.")

(defvar toyboot4e-demo-repository (expand-file-name "~/demo/")
  "A repository with merges, where a Try it runs.")

(defconst toyboot4e-demo--separator "\036"
  "What separates the arguments that `emacs' prints in the shell.")

(defconst toyboot4e-demo--emacs-function
  "emacs() { for a in \"$@\"; do printf '%s\\036' \"$a\"; done; }\n"
  "The `emacs' of the shell that runs a Try it.")

(defun toyboot4e-demo--activate (pkg &rest _)
  "Activate PKG, a symbol, a URL or a description, with what it requires."
  (let ((name (cond ((symbolp pkg) pkg)
                    ((stringp pkg) (intern (string-remove-suffix ".el" (file-name-nondirectory pkg))))
                    (t (package-desc-name pkg)))))
    (unless (package-activate name)
      (error "%s is not in the image" name))))

(defun toyboot4e-demo-setup ()
  "Make the packages of the image installable offline, and the look match the page."
  (load-theme 'modus-vivendi-tinted t)
  (setq package-user-dir (locate-user-emacs-file "elpa"))
  (package-initialize t)
  (advice-add 'package-vc-install :override #'toyboot4e-demo--activate)
  (advice-add 'package-install :override #'toyboot4e-demo--activate)
  (advice-add 'package-refresh-contents :override #'ignore))

(defun toyboot4e-demo--arguments (name)
  "The arguments that the Try it of NAME passes to `emacs'."
  (let ((script (expand-file-name (concat name ".sh") toyboot4e-demo-directory)))
    (unless (file-exists-p script)
      (error "No Try it for %s" name))
    (with-temp-buffer
      (let ((status (call-process "sh" nil t nil "-c"
                                  (concat toyboot4e-demo--emacs-function ". " (shell-quote-argument script)))))
        (unless (eql status 0)
          (error "The Try it of %s failed: %s" name (buffer-string))))
      (split-string (buffer-string) toyboot4e-demo--separator t))))

(defun toyboot4e-demo-try (name)
  "Run the Try it of the README of package NAME."
  (toyboot4e-demo-setup)
  (let* ((default-directory toyboot4e-demo-repository)
         (args (toyboot4e-demo--arguments name)))
    (while args
      (when (equal (pop args) "--eval")
        (eval (read (pop args)) t)))))

(defun toyboot4e-demo-welcome ()
  "Say what to do first."
  (toyboot4e-demo-setup)
  (switch-to-buffer "*toyboot4e.el*")
  (insert "Pick a package and press its Try it button.\n\n"
          "It runs the Try it of the package's README here, in GNU Emacs compiled to WebAssembly.\n")
  (goto-char (point-min))
  (special-mode))

(provide 'toyboot4e-demo)
;;; toyboot4e-demo.el ends here
