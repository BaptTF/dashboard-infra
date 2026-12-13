# Livraison du dashboard

Sauf demande contraire, une modification du dashboard se termine par sa mise en production.

- Valider avec `npm run check` et cibler les tests Playwright utiles en local avec `nix develop --no-write-lock-file -c npm run test:e2e -- <fichier>`.
- Réserver Playwright sur GitHub Actions aux besoins ponctuels : lancement manuel de CI, trois contrôles Chromium, un par page. Garder la suite complète en local.
- Pousser uniquement les changements demandés sur `main`. Pour une livraison applicative, vérifier les contrôles et la publication GHCR dans `Publish container`.
- Attendre le déploiement Flux et vérifier le digest, la version servie par `/healthz` et `/readyz`, puis le rendu modifié sur ordinateur et mobile.
- Pour une saisie de factures, comparer le registre privé à la production, appliquer directement les ajouts demandés sans nouvelle confirmation et vérifier les factures et tarifs actifs dans Facturation. Ne pas versionner le relevé ni reconstruire l’image.
- Vérifier Consommation depuis Abonnements (`/?window=monthly&history=1m`) sur l’accès privé de production. En cas de changement d’unité, tester aussi l’actualisation d’un onglet ouvert avant le déploiement.
