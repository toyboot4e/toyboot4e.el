{
  description = "toyboot4e.el";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    # The Emacs of wasmacs, to byte-compile the packages for it
    nixpkgs-emacs30.url = "github:NixOS/nixpkgs/nixos-25.11";
  };

  outputs =
    { nixpkgs, nixpkgs-emacs30, ... }:
    let
      forAllSystems = nixpkgs.lib.genAttrs nixpkgs.lib.systems.flakeExposed;
    in
    {
      devShells = forAllSystems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          # Not on PATH, so as not to shadow your own Emacs
          emacs = pkgs.emacs-nox;
          emacs30 = nixpkgs-emacs30.legacyPackages.${system}.emacs30-nox;
        in
        {
          default = pkgs.mkShell {
            packages = [
              pkgs.biome
              pkgs.bun
              pkgs.hk
              # Runs cf
              pkgs.nodejs
              pkgs.pkl
              pkgs.zizmor
            ];
            HK_EMACS = "${emacs}/bin/emacs";
            WASMACS_EMACS = "${emacs30}/bin/emacs";
            GNU_TAR = "${pkgs.gnutar}/bin/tar";
            shellHook = ''
              hk install >/dev/null
            '';
          };
        }
      );
    };
}
