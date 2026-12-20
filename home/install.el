;;; install.el --- Install the packages as their READMEs do, into the user image -*- lexical-binding: t -*-

;;; Commentary:

;; Run with Emacs 30, the Emacs of wasmacs, so that the byte code suits it:
;;
;;   emacs --batch -l install.el ELPA-DIR URL...
;;
;; The packages come with `package-vc-install', as the READMEs install them, and what they require from the archives.

;;; Code:

(require 'package)
(require 'package-vc)

(let ((elpa (expand-file-name (pop command-line-args-left)))
      (urls command-line-args-left))
  (setq command-line-args-left nil
        user-emacs-directory (make-temp-file "emacs" t "/")
        package-user-dir elpa
        package-archives '(("gnu" . "https://elpa.gnu.org/packages/")
                           ("nongnu" . "https://elpa.nongnu.org/nongnu/")
                           ("melpa" . "https://melpa.org/packages/")))
  (package-refresh-contents)
  (dolist (url urls)
    (package-vc-install url))
  (delete-directory (expand-file-name "archives" elpa) t))

;;; install.el ends here
