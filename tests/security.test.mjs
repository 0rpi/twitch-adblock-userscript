#!/usr/bin/env node
// Static, dependency-free supply-chain and security regressions.
// Dynamic behavior is covered by check.js, run immediately after this file by npm run test:security.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
const src = read('twitch-adblock.user.js');
const smoke = read('tests/smoke.mjs');
const workflowDir = path.join(ROOT, '.github', 'workflows');
const workflowNames = fs.readdirSync(workflowDir).filter((name) => name.endsWith('.yml') || name.endsWith('.yaml')).sort();
const workflows = Object.fromEntries(workflowNames.map((name) => [name, read(path.join('.github', 'workflows', name))]));
const allWorkflows = Object.values(workflows).join('\n');
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('metadata is HTTPS-only and updates from GitHub Releases, never mutable raw main', () => {
    const block = src.match(/^\/\/ ==UserScript==\r?\n([\s\S]*?)\r?\n\/\/ ==\/UserScript==/)?.[1] || '';
    const meta = new Map();
    for (const match of block.matchAll(/^\/\/ @(\S+)\s+(.*)$/gm)) {
        meta.set(match[1], [...(meta.get(match[1]) || []), match[2].trim()]);
    }
    const release = 'https://github.com/0rpi/twitch-adblock-userscript/releases/latest/download/twitch-adblock.user.js';
    assert.deepStrictEqual(meta.get('updateURL'), [release]);
    assert.deepStrictEqual(meta.get('downloadURL'), [release]);
    assert.deepStrictEqual(meta.get('match'), ['https://www.twitch.tv/*', 'https://m.twitch.tv/*', 'https://player.twitch.tv/*']);
    assert.deepStrictEqual(meta.get('grant'), ['none']);
    assert.deepStrictEqual(meta.get('run-at'), ['document-start']);
    assert(!src.includes('raw.githubusercontent.com'));
    const version = meta.get('version')?.[0];
    assert.match(version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
    assert(src.includes(`const SCRIPT_VERSION = '${version}';`));
    assert(read('CHANGELOG.md').includes(`## [${version}] - `));
});

test('GQL inspection and the worker relay have explicit network boundaries', () => {
    for (const fragment of [
        "url.origin === 'https://gql.twitch.tv'",
        "url.pathname === '/gql'",
        "options?.method !== 'POST'",
        'options.body.length > 8192',
        'operations.length > 16',
        "redirect: 'error'",
        "credentials: 'omit'",
        "referrerPolicy: 'no-referrer'",
        'readBoundedResponseText(response)',
        'const pageRealFetch = nativeFetch.bind(window)',
    ]) assert(src.includes(fragment), fragment);
    assert(!src.includes("requestUrl.includes('gql')"));
    assert(!/window\.realFetch\s*=/.test(src));
    assert(!/\bpageRealFetch\s*=\s*window\./.test(src));
});

test('worker values are JSON serialized and associative caches have null prototypes', () => {
    const start = src.indexOf('const newBlobStr = `');
    const end = src.indexOf('const workerBlobUrl =', start);
    assert(start >= 0 && end > start);
    const template = src.slice(start, end);
    for (const name of ['twitchBlobUrl', 'BackupPlayerTypes', 'GQLDeviceID', 'AuthorizationHeader', 'ClientIntegrityHeader', 'ClientVersion', 'ClientSession']) {
        assert(template.includes('${JSON.stringify(' + name + ')}'), name);
        assert(!template.includes('${' + name + '}'), `raw interpolation: ${name}`);
    }
    assert(template.includes('${JSON.stringify(normalizeAllowlist(AllowlistedChannels))}'));
    assert((src.match(/Object\.create\(null\)/g) || []).length >= 5);
    assert(src.includes('scope.StreamInfos = Object.create(null)'));
    assert(src.includes('scope.StreamInfosByUrl = Object.create(null)'));
});

test('visibility, storage and quality hooks are bounded and restorable', () => {
    assert(src.includes("localStorage.getItem('vaftLegacyVisibility') === 'on'"));
    assert(src.includes('if (!forceVisible) return;'));
    assert(!/document\.hidden\s*=\s*false/.test(src));
    assert(!/Storage\.prototype\.(?:getItem|setItem|removeItem|clear)/.test(src));
    assert(src.includes('function handleCoreStorageEvent(e)'));
    assert(src.includes('if (e.key === null)'));
    assert(src.includes('function cleanupVaft()'));
    assert(src.includes('playerSettingsRestoreTimeoutId'));
    assert(!src.includes('lsKeyQuality'));
    assert(!src.includes("localStorage.setItem('video-quality'"));
    assert(src.includes('const MAX_QUALITY_ATTEMPTS = 3'));
    assert(src.includes('async function waitForValue('));
    assert(!src.includes('sleep(300)'));
    assert(!src.includes('response.blob()'));
});

test('public diagnostics and live logs are redacted', () => {
    const issue = read('.github/ISSUE_TEMPLATE/bug_report.yml');
    assert(issue.includes('vaftStatus({redact:true})'));
    assert(issue.includes('vaftStatusRedacted()'));
    assert(issue.includes('removed tokens, cookies, headers and personal data'));
    assert(src.includes('function redactVaftStatus(status)'));
    assert(src.includes('window.vaftStatusRedacted'));
    const live = smoke.slice(smoke.indexOf('async function runLive('));
    assert(live.includes('window.vaftStatus({ redact: true })'));
    assert(!live.includes('out.status = out.hasStatusFn ? window.vaftStatus() : null'));
    assert(live.includes('vaftStatus({redact:true})'));
});

test('every Action is pinned by SHA and checkouts do not persist credentials', () => {
    let actionCount = 0;
    let checkoutCount = 0;
    for (const [name, text] of Object.entries(workflows)) {
        assert(!text.includes('pull_request_target'), name);
        for (const match of text.matchAll(/\buses:\s*([^\s]+)@([^\s#]+)/g)) {
            actionCount++;
            assert.match(match[2], /^[0-9a-f]{40}$/, `${name}: ${match[1]}@${match[2]}`);
        }
        const checkouts = (text.match(/actions\/checkout@/g) || []).length;
        const persisted = (text.match(/persist-credentials:\s*false/g) || []).length;
        checkoutCount += checkouts;
        assert.strictEqual(persisted, checkouts, `${name}: every checkout must disable persisted credentials`);
        assert(!/^\s*- run: npm ci\s*$/m.test(text), `${name}: lifecycle scripts must be disabled`);
    }
    assert(actionCount >= 10, actionCount);
    assert.strictEqual(checkoutCount, 7);
});

test('release requires offline gates, an approved environment, checksum and provenance', () => {
    const release = workflows['release.yml'];
    assert(release, 'release.yml missing');
    for (const fragment of [
        'environment: release',
        'npm run test:security',
        'npm run lint',
        'npm run test:tooling',
        'npm run smoke',
        'sha256sum twitch-adblock.user.js',
        'actions/attest-build-provenance@',
        'subject-checksums: twitch-adblock.user.js.sha256',
        'gh release create',
        '--verify-tag',
        'already exists; releases are never edited or clobbered',
        'contents: write',
        'id-token: write',
        'attestations: write',
    ]) assert(release.includes(fragment), fragment);
    assert(!release.includes('--clobber'));
});

test('CI separates offline gates from live signals and Dependabot covers Actions and npm', () => {
    const check = workflows['check.yml'];
    for (const command of ['npm run test:security', 'npm run lint', 'npm run test:tooling', 'npm run smoke']) assert(check.includes(command), command);
    assert(workflows['smoke-live.yml'].includes('continue-on-error: true'));
    assert(workflows['fork-watch.yml'].includes('issues: write'));
    assert(!workflows['fork-watch.yml'].includes('contents: write'));
    const dependabot = read('.github/dependabot.yml');
    assert(dependabot.includes('package-ecosystem: github-actions'));
    assert(dependabot.includes('package-ecosystem: npm'));
    assert.strictEqual((dependabot.match(/interval: weekly/g) || []).length, 2);
});

test('npm dependencies are exact, locked and resolved only from the npm registry', () => {
    const pkg = JSON.parse(read('package.json'));
    const lock = JSON.parse(read('package-lock.json'));
    assert.strictEqual(lock.lockfileVersion, 3);
    assert.deepStrictEqual(lock.packages[''].devDependencies, pkg.devDependencies);
    for (const [name, version] of Object.entries(pkg.devDependencies)) assert.match(version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, name);
    let resolvedCount = 0;
    for (const [name, entry] of Object.entries(lock.packages)) {
        if (!entry.resolved) continue;
        resolvedCount++;
        assert(entry.resolved.startsWith('https://registry.npmjs.org/'), `${name}: ${entry.resolved}`);
        assert(entry.integrity, `${name}: missing integrity`);
    }
    assert(resolvedCount > 50, resolvedCount);
});

test('no embedded private credentials or workflow secret expansion was introduced', () => {
    const scanned = src + '\n' + allWorkflows;
    for (const pattern of [
        /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
        /\bAKIA[0-9A-Z]{16}\b/,
        /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
        /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
    ]) assert(!pattern.test(scanned), String(pattern));
    assert(!allWorkflows.includes('${{ secrets.'));
    // Twitch's web Client-ID and persisted-query hash are public identifiers, not credentials.
    assert(src.includes("scope.ClientID = 'kimne78kx3ncx6brgo4mv6wki5h1ko'"));
});

test('browser smoke coverage includes the new security and cleanup behavior', () => {
    for (const fragment of [
        "new Request('https://gql.twitch.tv/gql'",
        'Request body: caller payload stays site and the sent token is popout',
        'native visibility is not overridden by default',
        'native fetch is not exposed globally',
        'redacted status omits channel, allowlist, timestamps and per-channel history',
        'vaftCleanup restores fetch, Worker, UI and the anti-conflict mutex',
        'layout fixture: vaft does not override lower-third player geometry or chat placement',
        'vaftCleanup restores standalone ad video display, priority and mute state',
        'vaftCleanup leaves player/chat geometry unchanged',
    ]) assert(smoke.includes(fragment), fragment);
});

test('security documentation records evidence, limits and remote actions still required', () => {
    const security = read('docs/SECURITY.md');
    for (const fragment of ['cf4174d6e935a541d373f4c1bf115591c3ff8912', 'Residual risk', 'Risques résiduels', 'ESLint', 'Playwright', 'latest', 'Web Locks', 'webpack', 'branch protection']) {
        assert(security.includes(fragment), fragment);
    }
    assert(read('README.md').includes('docs/SECURITY.md'));
});

let failures = 0;
for (const { name, fn } of tests) {
    try {
        await fn();
    } catch (error) {
        failures++;
        console.error(`FAIL ${name}\n  ${String(error?.stack || error).replaceAll('\n', '\n  ')}`);
    }
}
if (failures) {
    console.error(`security: ${failures} of ${tests.length} checks failed`);
    process.exitCode = 1;
} else {
    console.log(`security: OK (${tests.length} checks)`);
}
