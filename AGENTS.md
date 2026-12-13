# Livraison du dashboard

Sauf demande contraire, une modification du dashboard se termine par sa mise en production.

- Valider avec `npm run check` et `nix develop --no-write-lock-file -c npm run test:e2e` sur NixOS.
- Pousser uniquement les changements demandés sur `main`, puis vérifier la CI et la publication GHCR.
- Attendre le déploiement Flux et vérifier le digest, la version servie par `/healthz` et `/readyz`, puis le rendu modifié sur ordinateur et mobile.
