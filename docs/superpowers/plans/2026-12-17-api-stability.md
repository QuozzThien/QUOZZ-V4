# API stability and unbranded tool Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore reliable automatic lookup, answer toasts and fast scanning, remove branding, and close every tool menu without reloading.

**Architecture:** Fix the tracking predicate to use the running state, cache DOM extraction by question signature, tighten bank matching, strip branding from the build, and add one teardown path for both menus.

**Tech Stack:** JavaScript, node:test, jsdom.

**Spec:** docs/superpowers/specs/2026-12-17-api-stability-design.md

## Global Constraints

Keep Auto lock, V4 source hash, quota/cooldown and tagged bookmarklet. Do not edit `legacy-v3/v3-new.js` directly; all hooks go through `tools/build-v5.mjs`. Release on `v5-ai`.

## Review Focus

- STOP but toggle still ON: background lookup and toast must resume.
- While Auto is actually running: no duplicate background lookup.
- Similar-but-different bank item: must call AI, not reuse a wrong answer.
- Repeated extraction on unchanged DOM: must not rescan.
- Closing the tool: must cancel pending requests and remove all UI, no reload.

---

### Task 1: Restore automatic lookup and speed

**Files:** `azota-modules/ai-ui.js`, `azota-modules/ai-core.js`, `tests/ai-ui.test.mjs`, `tests/ai-core.test.mjs`, generated bundle.

**Interfaces:** `following()` uses `!bridge()?.running()`. `AI.extractCurrentLive(doc,win)` returns a cached object for identical signature. `I.scanStats()` exposes `{queries,cached}`.

- [ ] Test `auto lookup`: after `aza-auto-finished`, toggle remains ON, changing question calls fetch and shows `.aza-ai-toast`; during a run there are zero background calls.
- [ ] Run `node --test --test-name-pattern='auto lookup' tests/ai-ui.test.mjs`; expect failure.
- [ ] Change `following()` to use running state; keep `refresh()`/`analyzeCurrent()` guards. Keep toasts visible for 8 seconds.
- [ ] Test `scan cache`: two identical `extractCurrentLive` calls give the same object and `scanStats().cached===1`; mutation invalidates it; `scanStats().queries` does not grow on repeated refresh.
- [ ] Run `node --test --test-name-pattern='scan cache' tests/ai-core.test.mjs`; expect failure.
- [ ] Implement signature cache and reduce follow/scroll debounce to 20ms; skip `collectImageData` when sending images is disabled.
- [ ] Test `strict bank`: a similar-but-different bank item does not answer; a near-exact item still matches. Run the focused tests expecting failures, then implement the tighter threshold.
- [ ] Run `npm run build:v5`, `npm test`, `npm run check`; expect zero failures. Commit by path.

### Task 2: Remove branding

**Files:** `legacy-v3/v3-new.js` via hook only, `index.html`, `azota-modules/ai-core.js`, `azota-assistant-v5.js`, `tests/ai-ui.test.mjs`, `README-V5.md`.

**Interfaces:** Generated bundle contains no `toolbuffban`, `QUOZZ`, `HTTP-Referer`, `X-Title`, `admin.html` or `demo.html` references.

- [ ] Test `unbranded`: running the bundle in jsdom creates no script with `toolbuffban` and no admin/demo links; bundle text has no brand tokens. Expect failure.
- [ ] Add a build hook that removes the public display block from V4, remove the two links from `index.html`, and drop the branded headers from provider requests. Update README.
- [ ] Run focused tests then full `npm test`, `npm run check`; commit.

### Task 3: Close every tool without reload

**Files:** `azota-modules/ai-ui.js`, `tools/build-v5.mjs`, `tests/ai-ui.test.mjs`, `README-V5.md`.

**Interfaces:** `window.__AZA5_AI_UI__.shutdown()` closes the AI panel and V4 menu, aborts analysis, hides toast and removes listeners; `Esc` invokes it.

- [ ] Test `shutdown`: clicking “Tắt tool” or pressing `Esc` leaves `state.open===false`, V4 menu without `open`, toast hidden, no pending request, and the page not reloaded. Expect failure.
- [ ] Implement the shutdown button, key handler and V4 bridge; document it. Run focused then full suite.
- [ ] Update version to 5.3.2, build, verify V4 hash and bookmarklet, `npm test`, `npm run check`, `git diff --check`; commit.

## Release

Review, publish v5-ai and v5.3.2, compare remote SHA and CDN bytes.
