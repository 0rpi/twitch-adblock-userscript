# Technical notes

Runtime, storage, console commands and development. For installation and everyday use, see the [README](../README.md). For the security audit and residual risk, see [SECURITY](SECURITY.md).

[FR](#francais)

## Runtime

- **Video ads**: on a `stitched` tag, the worker tries `mobile_feed` (Android), `embed`, `popout`, then `autoplay` (360p, omitted in Source mode). It keeps the current codec family when possible. Live master renditions are registered by exact URL and by HTTPS origin + pathname, so a rotated signature does not bypass processing. VOD, clips, picture-by-picture and unrelated playlists pass through.
- **Backup sessions**: every backup usher request replaces an existing `play_session_id` with a fresh random 32-character hexadecimal value, so the backup does not reuse the page's playback session. The parameter is never added when the page URL did not contain it.
- **Fetch boundaries**: only `https://gql.twitch.tv/gql` is inspected. Headers are captured only for a real `PlaybackAccessToken` operation. `Request`, `URL`, string input and mixed batches are supported; allowlist decisions are per operation. The worker relay accepts only bounded POST token requests, allowlisted headers, a 15 s timeout and a 1 MB response cap. Native fetch is never exposed as `window.realFetch`.
- **Playlist responses**: modified playlists preserve status, headers, final URL and redirect metadata. Invalid content validators are removed. Stripped ad segments receive a tiny local MP4; pre-roll ad segments are not prefetched.
- **Display ads**: Twitch's client ad manager is located through webpack markers and called with `decline('player_size', {sendEvent:false})`. Lookup runs every 1 s for 2 min, then every 10 s. This remains inherently fragile when Twitch changes its bundles. CSS hides leftover banners but no longer overrides player height. Off switch: `localStorage.setItem('vaftDeclineDisplayAds','off')` then reload.
- **Visibility**: native page visibility is used by default. Background tabs do not drive playback recovery or auto-quality. The old global visibility spoof exists only with the explicit legacy opt-in `localStorage.vaftLegacyVisibility = 'on'`; it can increase background network/battery use and conflict with other code.
- **Standalone ad videos**: `media-amazon.com` ad videos are hidden and muted off the allowlist. Their previous display, mute and playing state is restored when appropriate. A video paused by the user is not resumed.
- **Allowlist**: lowercase logins in `localStorage:vaftAllowlist`. Listed channels keep Twitch's token, usher parameters, video ads and display ads. Toggling the current live channel reloads the player even when paused, without forcing playback to restart. Cache keys use null-prototype objects, including for the valid login `__proto__`.
- **Statistics**: blocked and watched breaks use message gaps capped at 10 s. Navigation, worker termination and 60 s expiry now record the final capped gap once. Web Locks serializes read-modify-write storage updates across tabs when available; older browsers use a non-atomic fallback.
- **Auto quality**: Twitch's player API is preferred, with the settings menu as fallback. Menu waits are conditional, not fixed sleeps. A failed attempt is retried at most three times per arm, then left alone until navigation, an ad, or an explicit setting change. The script never presets Twitch's saved `video-quality` value.
- **Cleanup**: `vaftCleanup()` stops timers and restores the fetch/Worker hooks, history hooks, our display-ad decline, hidden ad videos and UI where possible. Already-created Twitch workers cannot be unmodified; reload the page for complete removal.

## Storage and privacy

Settings stay in `localStorage` on each Twitch origin: `vaftAllowlist`, `vaftAutoQuality`, `vaftQualityPref`, `adBackupMode`, `vaftAdStats`, `vaftAdMethods`, `vaftLastAd`, `vaftWatchedAds`, `vaftPanelTab` and the one-time `vaftBackupModeReset` migration. An explicit player reload temporarily preserves Twitch's own mute/volume keys and then restores their prior values, including absent keys. It never writes Twitch's saved `video-quality` key.

`vaftStatus()` is a local diagnostic and can contain the allowlist, current channel, viewing statistics and timestamps. For a public bug report, use only:

```js
vaftStatus({ redact: true })
// or
vaftStatusRedacted()
```

The redacted form uses an explicit field allowlist and omits channel names, the allowlist, watch history, timestamps, module ids and credentials. Never paste Authorization headers, cookies or tokens.

## Console API

- `setAdBackupMode('360p' | 'source')`, `setAutoQuality('on' | 'off')`
- `getVaftAllowlist()`, `setVaftAllowlist(['login'])`, `toggleVaftAllowlist('login')`
- `getVaftAdStats()`, `getVaftWatchedAds()`, `await resetVaftAdStats()`
- `vaftGetPlaybackInfo()`, `vaftGetCurrentChannel()`
- `vaftStatus()`, `vaftStatus({redact:true})`, `vaftStatusRedacted()`
- `reloadTwitchPlayer()`, `vaftCleanup()`, `simulateAds(n)`
- Events: `vaft-ad-state`, `vaft-health`, `vaft-cleanup`

## Development

```sh
npm ci
npm test                 # function-level and worker regression tests, no dependencies
npm run test:security    # static security regressions + the complete node suite
npm run lint             # ESLint + worker-scope boundary rule
npm run test:tooling     # upstream/fork watcher tests
npm run smoke            # offline Playwright browser smoke test
npm run smoke:live       # real Twitch, informational only
```

`@version` and `SCRIPT_VERSION` are the public release number. `ourTwitchAdSolutionsVersion = 24` is the separate anti-conflict mutex. CI runs security tests, lint, tooling tests and the offline browser smoke test with `npm ci --ignore-scripts` and non-persistent checkout credentials. Browser jobs use explicit `ubuntu-26.04` runners with Playwright 1.66.1; Ubuntu 26.04 support was added in Playwright 1.61.0. The release workflow repeats the checks, generates a SHA-256 checksum and a provenance attestation, and refuses to edit or clobber an existing release.

To release: bump both versions, add a dated `CHANGELOG.md` section, validate, commit, tag `vX.Y.Z`, and push the tag through the protected release process. See [SECURITY](SECURITY.md) for required repository settings.

## Limits

Twitch changes its player and webpack bundles often. Source-marker module discovery and worker injection can break without notice. Unit fixtures are synthetic; only the online smoke test exercises the real service, and it is deliberately non-blocking. `localStorage` differs between `www.twitch.tv` and `player.twitch.tv`. The Web Locks fallback is not atomic across tabs. This project is not affiliated with Twitch.

---

# Francais

## Fonctionnement

- **Pubs vidéo** : sur un tag `stitched`, le worker essaie `mobile_feed` (Android), `embed`, `popout`, puis `autoplay` (360p, sauf mode Source), en conservant si possible la famille de codec. Les renditions live sont reconnues par URL exacte et par origine HTTPS + chemin, donc une signature qui change ne contourne pas le traitement. VOD, clips, picture-by-picture et playlists étrangères passent sans modification.
- **Sessions de secours** : chaque requête usher de secours remplace un `play_session_id` existant par une nouvelle valeur hexadécimale aléatoire de 32 caractères, sans réutiliser la session de lecture de la page. Le paramètre n'est jamais ajouté s'il était absent de l'URL de la page.
- **Limites réseau** : seule l'URL exacte `https://gql.twitch.tv/gql` est inspectée. Les en-têtes ne sont lus que pour une opération `PlaybackAccessToken` reconnue. Les batches mixtes respectent la liste blanche opération par opération. Le relais du worker accepte uniquement des POST bornés, des en-têtes autorisés, un timeout de 15 s et une réponse de 1 Mo max. Le fetch natif n'est jamais exposé globalement.
- **Playlists** : statut, en-têtes, URL finale et redirections sont préservés. Les validateurs de contenu invalides sont retirés. Les segments pub coupés reçoivent un petit MP4 local ; aucun segment de pre-roll n'est téléchargé à l'avance.
- **Pubs display** : le gestionnaire client de Twitch est trouvé par marqueurs webpack puis reçoit `decline('player_size', {sendEvent:false})`. Recherche toutes les 1 s pendant 2 min, puis toutes les 10 s. Cette méthode reste fragile quand Twitch change ses bundles. Le CSS masque les bandeaux restants sans forcer la hauteur du lecteur. Désactivation : `localStorage.setItem('vaftDeclineDisplayAds','off')` puis rechargement.
- **Visibilité** : la visibilité native est utilisée par défaut. Les onglets en arrière-plan ne pilotent plus la lecture ni la qualité. L'ancien spoof global nécessite l'opt-in explicite `localStorage.vaftLegacyVisibility = 'on'` ; il peut augmenter réseau, batterie et conflits.
- **Vidéos pub isolées** : les vidéos `media-amazon.com` sont masquées et coupées hors liste blanche. Affichage, mute et état de lecture antérieurs sont restaurés si pertinent. Une vidéo mise en pause par l'utilisateur ne repart pas.
- **Liste blanche** : logins en minuscules dans `localStorage:vaftAllowlist`. Les chaînes listées gardent token, paramètres usher et pubs Twitch. Le reload fonctionne aussi lecteur en pause, sans forcer la reprise. Les caches à prototype nul gèrent notamment le login valide `__proto__`.
- **Statistiques** : les écarts entre messages sont plafonnés à 10 s. Navigation, terminaison et expiration à 60 s comptent le dernier écart une seule fois. Web Locks sérialise les écritures inter-onglets si disponible ; sinon le repli n'est pas atomique.
- **Qualité auto** : API du lecteur d'abord, menu DOM en secours, attentes conditionnelles et trois essais maximum par cycle. Le script n'écrase plus le `video-quality` sauvegardé par Twitch.
- **Nettoyage** : `vaftCleanup()` arrête les timers et restaure si possible fetch, Worker, historique, refus display, vidéos masquées et UI. Les workers Twitch déjà créés ne peuvent pas être modifiés rétrospectivement ; recharger la page pour tout retirer.

## Stockage et confidentialité

Les réglages sont propres à chaque origine Twitch : `vaftAllowlist`, `vaftAutoQuality`, `vaftQualityPref`, `adBackupMode`, `vaftAdStats`, `vaftAdMethods`, `vaftLastAd`, `vaftWatchedAds`, `vaftPanelTab` et la migration unique `vaftBackupModeReset`. Un reload explicite préserve temporairement les clés Twitch de mute/volume puis restaure leurs valeurs précédentes, y compris leur absence. Il n'écrit jamais la clé Twitch `video-quality`.

`vaftStatus()` est un diagnostic local qui peut contenir liste blanche, chaîne, statistiques et horodatages. Pour une issue publique, utilise seulement :

```js
vaftStatus({ redact: true })
// ou
vaftStatusRedacted()
```

La version expurgée utilise une liste explicite de champs et omet chaînes, liste blanche, historique, horodatages, identifiants de modules et identifiants secrets. Ne colle jamais d'en-tête Authorization, cookie ou token.

## Console

- `setAdBackupMode('360p' | 'source')`, `setAutoQuality('on' | 'off')`
- `getVaftAllowlist()`, `setVaftAllowlist(['login'])`, `toggleVaftAllowlist('login')`
- `getVaftAdStats()`, `getVaftWatchedAds()`, `await resetVaftAdStats()`
- `vaftGetPlaybackInfo()`, `vaftGetCurrentChannel()`
- `vaftStatus()`, `vaftStatus({redact:true})`, `vaftStatusRedacted()`
- `reloadTwitchPlayer()`, `vaftCleanup()`, `simulateAds(n)`
- Events : `vaft-ad-state`, `vaft-health`, `vaft-cleanup`

## Développement

```sh
npm ci
npm test                 # tests fonctionnels et worker, sans dépendances
npm run test:security    # régressions sécurité statiques + suite node complète
npm run lint             # ESLint + règle de frontière worker
npm run test:tooling     # tests du watcher upstream/forks
npm run smoke            # smoke Playwright hors ligne
npm run smoke:live       # vrai Twitch, signal informatif seulement
```

`@version` et `SCRIPT_VERSION` forment la version publique. `ourTwitchAdSolutionsVersion = 24` est le mutex anti-conflit séparé. La CI exécute tests sécurité, lint, tooling et smoke hors ligne avec `npm ci --ignore-scripts` et des credentials Git non persistants. Les jobs navigateur utilisent des runners `ubuntu-26.04` explicites avec Playwright 1.66.1 ; le support d'Ubuntu 26.04 a été ajouté dans Playwright 1.61.0. La release répète les checks, produit un SHA-256 et une attestation de provenance, puis refuse d'écraser une release existante.

Pour publier : bumper les deux versions, dater le CHANGELOG, valider, committer, tagger `vX.Y.Z` et passer par le processus protégé décrit dans [SECURITY](SECURITY.md).

## Limites

Twitch modifie souvent son lecteur et ses bundles. L'injection worker et la découverte de modules par marqueurs peuvent casser sans préavis. Les fixtures sont synthétiques ; seul le smoke en ligne exerce le vrai service et il reste non bloquant. `localStorage` diffère entre `www.twitch.tv` et `player.twitch.tv`. Le repli sans Web Locks n'est pas atomique. Projet non affilié à Twitch.
