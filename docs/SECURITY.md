# Security audit

Local patch and security review for `0rpi/twitch-adblock-userscript`.

[FR](#audit-de-sécurité)

## Scope and verdict

- **Baseline**: [`cf4174d6e935a541d373f4c1bf115591c3ff8912`](https://github.com/0rpi/twitch-adblock-userscript/commit/cf4174d6e935a541d373f4c1bf115591c3ff8912), `main`, version 38.0.0.
- **Candidate**: version 38.1.0, dated 2026-12-21, in the accompanying patched repository and diff.
- **Scope**: userscript, worker blob, page fetch hook, storage, diagnostics, tests, npm lockfile, issue templates and GitHub Actions.
- **Initial authorization boundary**: local copy only for the audit. The patch was subsequently applied to `main` in `f26c8a`, followed by reviewed dependency updates. No tag, release, branch protection or repository settings change has been performed.

The baseline is a serious unit-tested project, but it was too invasive and fragile to treat as validated against real Twitch. The patch closes the identified credential-boundary, worker-injection, privacy and supply-chain gaps. It is a stronger candidate, not a guarantee of security or ad-blocking effectiveness. Real browser and live Twitch validation remain required.

## Threat model

In scope: deceptive URLs, malformed HLS/GQL data, mixed GQL batches, worker messages, cross-tab storage races, sensitive bug reports, malicious dependency lifecycle scripts, mutable source updates and excessive CI permissions.

Out of scope: a malicious Twitch page already executing arbitrary JavaScript in the same page origin, a compromised browser or userscript manager, stolen user credentials, and Twitch server-side behavior. `@grant none` and page-context injection are not a strong isolation boundary against same-page malicious code. The patch reduces accidental exposure and drive-by changes; it does not solve that platform limitation.

## Findings and local fixes

| ID | Initial risk | Fix in 38.1.0 | Evidence |
|---|---|---|---|
| SEC-01 | **High**: worker relay accepted arbitrary URL, method, headers and body. Native fetch was also globally exposed. | Exact HTTPS GQL origin and path, POST only, recognized token operations only, header allowlist, 8 KiB request and 1 MB response caps, 15 s timeout, redirect/credential referrer restrictions, abort-race fix. Native fetch stays in a closure. | Dynamic relay tests for host, port, userinfo, method, operation, headers, UTF-8 limits and rejection before fetch. |
| SEC-02 | **High**: `includes('gql')` captured credentials on lookalike URLs. `Request` bodies could bypass transformation. Mixed batches applied allowlist to every operation. | Exact URL parser, `Request`/`URL`/string support, header capture only for recognized `PlaybackAccessToken`, per-operation allowlist. | Dynamic lookalike, `Request`, non-token header and mixed-batch tests. |
| SEC-03 | **High, defense in depth**: worker blob values were interpolated between quotes. | Every page value is JSON-serialized before interpolation. | Real blob executed with quotes, backslashes, backticks, template placeholders, newlines and U+2028. Values round-trip without execution. |
| SEC-04 | **Medium**: page-wide `document.hidden`, visibility and focus spoofing could keep network/playback active in background tabs. | Native visibility by default. Legacy behavior requires explicit `vaftLegacyVisibility=on`. Cleanup removes registered hooks. | Static opt-in checks, native getter tests and browser smoke coverage. Legacy mode remains risky and is documented. |
| SEC-05 | **Medium**: associative arrays allowed the valid login `__proto__` to hit prototype setters. Worker status used unrestricted `Object.assign`. | Null-prototype playlist caches, safe own-property normalization and an explicit allowlist of worker status fields and types. | Real worker test with `__proto__`, watched-ads test and malicious status-message test. |
| SEC-06 | **Medium**: public bug reports and live logs could disclose allowlist, channels, viewing history and timestamps. | `vaftStatus({redact:true})` and `vaftStatusRedacted()` use an explicit output allowlist. Issue template requires redaction. Live smoke uses redacted status. | Dynamic privacy test with secret markers and browser smoke assertion. |
| SEC-07 | **High**: auto-update tracked mutable `main`; Actions used major-version tags; release had write permission without local gates. | Updates use GitHub Releases rather than raw `main`. Actions pinned by full SHA, checkout credentials not persisted, npm lifecycle scripts disabled in CI, Dependabot added. Release requires the `release` environment, offline gates, checksum and provenance, and refuses clobbering. | Twelve static security checks covering every workflow, action SHA, lockfile and release gate. Remote protections still required below. |
| SEC-08 | **Medium**: malformed playlists could abort processing; signed URL rotation could bypass caches; modified responses lost metadata; pre-roll fetched an ad segment. | Resolution/type guards, malformed attribute tolerance, HTTPS origin + path aliases, status/header/URL/redirect/clone preservation, no pre-roll ad prefetch. | Real worker tests for rotated and foreign origins, malformed input, response metadata and pre-roll behavior. |
| SEC-09 | **Medium**: cross-tab settings could survive `clear()`, stats writes were non-atomic and final ad gaps were lost. | `storage` and `clear()` synchronization, Web Locks when available, final capped gap on navigation/expiry/termination, async reset. | Dynamic storage, Web Locks and tracker tests. Older-browser fallback remains non-atomic. |
| SEC-10 | **Medium**: paused allowlist reload failed, quality used fixed sleeps and one marked-done attempt, saved quality could be overwritten, standalone ad videos were not fully restored. | Reload while paused without forcing play, player API first, conditional waits, three-attempt budget, no `video-quality` write, display/mute/playback restoration, cleanup guards. | Dynamic quality, cleanup-during-await and paused-reload tests, including late mute/volume changes. |
| SEC-11 | **Low to medium**: display-ad webpack scanning was frequent and CSS altered player height. | One-second initial scan instead of 500 ms, slower subsequent lookup, no player-height override, restorable decline hooks. | Unit timing and policy tests. Issue #2 still needs real-browser reproduction. |

## Verification performed

- Node 22.23.5 syntax checks passed for the userscript, `check.js`, `tests/security.test.mjs` and `tests/smoke.mjs`.
- **81/81 dynamic checks passed** with `node check.js`. These execute the real extracted functions and the real worker blob against synthetic Twitch/HLS/GQL fixtures.
- **12/12 static security checks passed** with `node tests/security.test.mjs`.
- `node tests/fork-watch.test.mjs` passed.
- Remote [PR #3](https://github.com/0rpi/twitch-adblock-userscript/pull/3) checks passed after the Ubuntu pin: `test`, `lint`, `version` and the offline `smoke` job. This ran ESLint and Playwright/Chromium on GitHub Actions, not in the local sandbox.
- The first remote smoke run failed at `npx playwright install --with-deps chromium`. The failure matched the documented Ubuntu 26.04 incompatibility of Playwright 1.56.1 after `ubuntu-latest` moved to that release. At the time of this audit, browser jobs explicitly used `ubuntu-24.04`; the rerun passed. The temporary pin was later removed with Playwright 1.66.1, as noted in residual risk item 8.
- The sandbox blocked every local `npm` command, including `npm run`. Local test scripts were therefore invoked directly with Node. No package installation was attempted.
- npm manifest and lockfile are consistent: exact development-only versions, lockfile v3, registry.npmjs.org resolutions and integrity fields.
- No obvious private key or access token was found. Twitch's web Client-ID and persisted-query hash are public identifiers, not secrets. GitHub Advanced Security secret scanning was unavailable because the repository does not have GHAS enabled.

## Limits of the evidence

- Local ESLint and Playwright were unavailable. Their remote PR checks passed, but this does not replace a reviewed local browser run or a live Twitch test.
- **No reviewed live Twitch test of this candidate was run**. The remote offline smoke uses synthetic fixtures and does not prove current ad-blocking effectiveness, layout correctness or compatibility with Twitch's current webpack bundles.
- `actionlint`, `yamllint` and a YAML parser were unavailable locally. `check.yml` was parsed and executed by GitHub Actions for the patch and subsequent updates. The release workflow has not been executed for this candidate. The December 21 scheduled live-smoke and fork-watch runs predate `f26c8a`; they do not validate this patch.
- GitHub Advanced Security/code scanning was unavailable. This is a focused manual audit, not a formal penetration test or a proof of absence of vulnerabilities.

## Residual risk

1. **Webpack and worker fragility, high reliability risk**: module discovery relies on Twitch source markers and executes located modules. Twitch changes can break playback or make a marker collide. Keep offline smoke in CI and perform a reviewed live smoke before each release.
2. **Mutable `latest` release alias**: raw `main` is no longer used, but repository admins can move `latest` or replace release assets unless remote immutable-release protections are enabled. Script managers do not necessarily verify the new checksum or provenance. Users should install only from the reviewed repository and releases.
3. **Legacy visibility opt-in**: enabling `vaftLegacyVisibility=on` restores page-wide spoofing and its battery, network and compatibility risks. Leave it off unless a documented Twitch bug requires it.
4. **Storage fallback**: without Web Locks, cross-tab read-modify-write stats are not atomic. Totals can diverge in older browsers.
5. **Cleanup is best effort**: recurring timers, fetch/Worker hooks, history hooks and our UI are restored where possible. Workers already created by Twitch keep their injected worker-side fetch logic until page reload. Console helper globals can remain. Reload the page for complete removal.
6. **Signature-independent HLS alias**: origin + path matching assumes Twitch does not reuse the exact HTTPS origin and pathname for unrelated channels or tokens. A future CDN reuse could associate the wrong stream info. Exact signed URLs remain preferred; the alias only handles rotation.
7. **Live issue #2 is not proven fixed**: removing the height override and restoring display state addresses relevant code paths, but the reported stream-over-chat layout needs reproduction on real Twitch.
8. **Temporary Ubuntu runner pin, resolved after this audit**: the 38.1.0 audit used `ubuntu-24.04` because Playwright 1.56.1 did not support Ubuntu 26.04. Playwright 1.61.0 added that support; the current dependency update uses Playwright 1.66.1 and explicit `ubuntu-26.04` runners, with offline Chromium smoke coverage in CI.

## Remote actions still required

These actions require repository administrator approval and were **not** performed:

1. Protect `main`. The 38.1.0 patch and subsequent dependency updates have already been applied, but branch protection is still pending. Require the `test`, `lint` and `smoke` checks, at least one review, and no direct pushes to `main` through branch protection/rulesets.
2. Protect `v*.*.*` tags. Restrict tag creation and release publication to the reviewed release process. Enable immutable releases where available.
3. Create the GitHub Actions environment `release`, restrict it to protected tags and require designated reviewer approval before `contents: write`, `id-token: write` and `attestations: write` are used.
4. Keep default token permissions read-only. Require review for Dependabot and all workflow changes. Preserve full-SHA pinning and `persist-credentials: false`.
5. Enable secret scanning, dependency review and code scanning/CodeQL where the repository plan allows. Keep the real CI with `npm ci --ignore-scripts`, ESLint and Playwright required for every change; the PR has now run these checks successfully.
6. Run the offline browser smoke as a release gate. Run live smoke manually as an informational signal, then verify the release checksum and provenance before announcing it.

## Upstream references reviewed

Relevant fixes not present in the baseline were examined in the Wibias fork: [native visibility](https://github.com/Wibias/twitch-adblock-userscript/commit/f0fb126d38365cf90109004acca071a7213805e2), [saved quality](https://github.com/Wibias/twitch-adblock-userscript/commit/f2755d9a2f63af6e8a2917ee83795f67263d35bd), [redacted diagnostics](https://github.com/Wibias/twitch-adblock-userscript/commit/97fd93c90d55690ce6921858be93c41de17b06c8), and [additional worker hardening](https://github.com/Wibias/twitch-adblock-userscript/commit/d8cbeaa28e91dfc3b19c9f5051c2faef5410b92c). The local patch is not a blind cherry-pick; behavior and regressions were reviewed and tested separately.

---

# Audit de sécurité

## Périmètre et verdict

- **Baseline** : [`cf4174d6e935a541d373f4c1bf115591c3ff8912`](https://github.com/0rpi/twitch-adblock-userscript/commit/cf4174d6e935a541d373f4c1bf115591c3ff8912), branche `main`, version 38.0.0.
- **Candidat** : version 38.1.0 du 2026-12-21, fournie dans le repository patché et le diff.
- **Périmètre** : userscript, blob worker, hook fetch, stockage, diagnostics, tests, lockfile npm, templates d’issues et GitHub Actions.
- **Limite d’autorisation initiale** : copie locale uniquement pour l’audit. Le patch a ensuite été appliqué à `main` dans `f26c8a`, suivi de mises à jour de dépendances revues. Aucun tag, release, protection de branche ou changement de réglages du repository n’a été effectué.

La baseline avait de bons tests unitaires, mais restait invasive et fragile. Le patch ferme les failles identifiées sur les identifiants, l’injection worker, la confidentialité et la supply chain. Il ne prouve ni l’absence de vulnérabilité ni l’efficacité actuelle contre le vrai Twitch. Une validation navigateur et live reste nécessaire.

## Menaces traitées

Sont couverts : URLs trompeuses, données HLS/GQL malformées, batches mixtes, messages worker, courses inter-onglets, fuites dans les bug reports, scripts d’installation npm, mises à jour depuis une source mutable et permissions CI excessives.

Ne sont pas couverts : une page Twitch malveillante exécutant déjà du JavaScript dans la même origine, un navigateur ou manager d’userscripts compromis, des identifiants utilisateur volés et le comportement des serveurs Twitch. `@grant none` et l’injection dans la page ne constituent pas une frontière forte contre du code malveillant déjà présent dans cette page.

## Corrections principales

| ID | Risque initial | Correction locale |
|---|---|---|
| SEC-01 | **Élevé** : relais worker arbitraire et fetch natif exposé. | Endpoint GQL HTTPS exact, POST et opérations token uniquement, en-têtes autorisés, limites de taille, timeout, redirections et credentials restreints, fetch natif en closure. |
| SEC-02 | **Élevé** : capture GQL par `includes('gql')`, corps `Request` non transformé, allowlist globale sur les batches. | Validation par `URL`, support `Request`/`URL`/string, capture seulement pour `PlaybackAccessToken`, allowlist par opération. |
| SEC-03 | **Élevé, défense en profondeur** : interpolation non sûre dans le blob worker. | Sérialisation JSON de toutes les valeurs, testée avec quotes, backslashes, backticks, placeholders et U+2028. |
| SEC-04 | **Moyen** : spoof global de visibilité et du focus. | Visibilité native par défaut, ancien mode sur opt-in explicite, hooks restorables. |
| SEC-05 | **Moyen** : `__proto__` et `Object.assign` sur messages worker. | Caches à prototype nul, normalisation en propriétés propres, champs et types de statut explicitement autorisés. |
| SEC-06 | **Moyen** : diagnostic complet divulgué dans issues et logs live. | Sortie expurgée par allowlist de champs, template d’issue obligatoire et smoke live expurgé. |
| SEC-07 | **Élevé** : update sur `main`, Actions par tags majors, release peu gatée. | Releases GitHub, Actions épinglées par SHA, credentials Git non persistants, scripts npm désactivés en CI, Dependabot, environnement `release`, gates, SHA-256 et provenance. |
| SEC-08 | **Moyen** : playlists malformées, signatures rotatives, métadonnées perdues, prefetch pub. | Gardes de type, alias HTTPS origine + chemin, métadonnées préservées, aucun prefetch de segment pub. |
| SEC-09 | **Moyen** : `clear()` inter-onglets ignoré, stats non atomiques et derniers gaps perdus. | Synchronisation storage/clear, Web Locks si disponible, gap final comptabilisé, reset async. |
| SEC-10 | **Moyen** : reload en pause bloqué, qualité fragile, `video-quality` écrasé, vidéos pub mal restaurées. | Reload sans lecture forcée, API player, attentes conditionnelles, trois essais, aucune écriture qualité, restauration display/mute/lecture et cleanup. |
| SEC-11 | **Faible à moyen** : scan webpack fréquent et hauteur du lecteur modifiée. | Scan initial ramené à 1 s, pas de override de hauteur, hooks display restaurables. Le bug #2 reste à reproduire live. |

Le tableau anglais détaille les preuves associées à chaque correction.

## Preuves et limites

- **81/81 tests dynamiques réussis** avec `node check.js`, sur les fonctions réelles et le blob worker avec fixtures synthétiques.
- **12/12 contrôles statiques de sécurité réussis** avec `node tests/security.test.mjs`.
- `node tests/fork-watch.test.mjs` réussi. Checks de syntaxe Node réussis sur le userscript, les tests et le smoke test.
- Les checks de la [PR #3](https://github.com/0rpi/twitch-adblock-userscript/pull/3) ont réussi après le pin Ubuntu : `test`, `lint`, `version` et `smoke` hors ligne. ESLint et Playwright/Chromium ont donc été exécutés sur GitHub Actions, pas dans le sandbox local.
- Le premier run smoke distant a échoué à `npx playwright install --with-deps chromium`. L’erreur correspondait à l’incompatibilité documentée de Playwright 1.56.1 avec Ubuntu 26.04, nouvelle cible de `ubuntu-latest`. Au moment de cet audit, les jobs navigateur utilisaient explicitement `ubuntu-24.04` ; le run suivant a réussi. Le pin temporaire a ensuite été retiré avec Playwright 1.66.1, comme indiqué au risque résiduel 8.
- Le sandbox bloque toute commande `npm` locale, y compris `npm run`. Les scripts de test ont donc été appelés directement avec Node. Aucune installation de paquet n’a été tentée.
- Lockfile v3 cohérent : dépendances de développement exactes, registry npm et champs d’intégrité présents. Aucun secret privé évident trouvé. Le secret scanning GitHub Advanced Security est indisponible car GHAS n’est pas activé sur le repository.
- ESLint et Playwright étaient indisponibles localement. Leurs checks distants ont réussi, mais ils ne remplacent ni une revue navigateur locale ni un test live Twitch.
- **Aucun test live Twitch revu de ce candidat**. Le smoke distant hors ligne utilise des fixtures synthétiques et ne prouve pas l’efficacité actuelle ni la compatibilité des bundles webpack.
- `actionlint`, `yamllint` et parseur YAML absents localement. `check.yml` a été parsé et exécuté par GitHub Actions pour le patch et les mises à jour suivantes. Le workflow release n’a pas été exécuté pour ce candidat. Les runs planifiés du 21 décembre pour smoke live et fork-watch sont antérieurs à `f26c8a` ; ils ne valident pas ce patch.
- GitHub Advanced Security/code scanning indisponible. Audit manuel ciblé, pas un test d’intrusion formel.

## Risques résiduels

1. **Webpack/worker fragile** : les marqueurs de source Twitch peuvent casser ou entrer en collision. Garder le smoke offline en gate et faire une revue live avant chaque release.
2. **Alias `latest` mutable** : les admins peuvent encore le déplacer ou remplacer des assets si les protections distant ne sont pas activées. Les managers ne vérifient pas nécessairement checksum et provenance.
3. **Legacy visibility** : `vaftLegacyVisibility=on` réactive les risques réseau, batterie et compatibilité. Laisser désactivé sauf besoin documenté.
4. **Repli sans Web Locks non atomique** : les totaux inter-onglets peuvent diverger sur anciens navigateurs.
5. **Cleanup best effort** : les workers Twitch déjà créés gardent leur fetch injecté jusqu’au rechargement. Des helpers console peuvent rester. Recharger la page pour une suppression complète.
6. **Alias HLS origine + chemin** : il suppose que Twitch ne réutilise pas exactement cette paire pour des chaînes ou tokens différents. L’URL signée exacte reste prioritaire.
7. **Issue #2 non prouvée corrigée** : la suppression du override de hauteur traite un chemin pertinent, mais le stream au-dessus du chat doit être reproduit sur le vrai Twitch.
8. **Pin Ubuntu temporaire, résolu après cet audit** : l’audit 38.1.0 utilisait `ubuntu-24.04`, car Playwright 1.56.1 ne prenait pas en charge Ubuntu 26.04. Playwright 1.61.0 a ajouté ce support ; la mise à jour actuelle utilise Playwright 1.66.1 et des runners `ubuntu-26.04` explicites, avec couverture du smoke Chromium hors ligne en CI.

## Actions distantes requises, non effectuées

1. Protéger `main`. Le patch 38.1.0 et les mises à jour de dépendances suivantes sont déjà appliqués, mais la protection de branche reste à faire. Exiger les checks `test`, `lint` et `smoke`, au moins une review et l'interdiction des pushes directs via branch protection/rulesets.
2. Protéger les tags `v*.*.*`, restreindre leur création et activer les releases immutable si disponibles.
3. Créer l’environnement Actions `release`, limité aux tags protégés, avec approbation obligatoire avant les permissions d’écriture, OIDC et attestation.
4. Garder les tokens en lecture par défaut. Revoir Dependabot et les workflows. Conserver les SHA complets et `persist-credentials: false`.
5. Activer secret scanning, dependency review et code scanning/CodeQL selon le plan. Garder la vraie CI avec `npm ci --ignore-scripts`, ESLint et Playwright obligatoire pour chaque changement ; la PR a maintenant exécuté ces checks avec succès.
6. Exiger le smoke offline pour publier. Lancer le smoke live comme signal informatif, puis vérifier checksum et provenance avant annonce.

## Références amont

Les correctifs Wibias examinés sont listés dans la section anglaise : [visibilité native](https://github.com/Wibias/twitch-adblock-userscript/commit/f0fb126d38365cf90109004acca071a7213805e2), [qualité sauvegardée](https://github.com/Wibias/twitch-adblock-userscript/commit/f2755d9a2f63af6e8a2917ee83795f67263d35bd), [diagnostics expurgés](https://github.com/Wibias/twitch-adblock-userscript/commit/97fd93c90d55690ce6921858be93c41de17b06c8) et [durcissement worker](https://github.com/Wibias/twitch-adblock-userscript/commit/d8cbeaa28e91dfc3b19c9f5051c2faef5410b92c). Le patch local n’est pas un cherry-pick aveugle : comportements et régressions ont été revus et testés séparément.
