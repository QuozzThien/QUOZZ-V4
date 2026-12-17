# Free-first model selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let people choose a free model after entering a key on every provider.

**Architecture:** Preserve model metadata in the existing discovery adapter and drive a single mobile picker. Require explicit chat selection.

**Tech Stack:** JavaScript, node:test, jsdom.

**Spec:** docs/superpowers/specs/2026-12-17-free-models-design.md

## Global Constraints

Bookmarklet only; keep key storage, manual entry, Auto and V4 intact. Release on v5-ai.

## Review Focus

- Missing or null prices are unknown, not zero.
- Paid tier takes priority over a free-looking name.
- Old responses cannot replace a newer key's list.
- URL edits cannot cause automatic key transmission.
- Empty model cannot send a paid request.

---

### Task 1: Model catalog and explicit choice

**Files:** `azota-modules/ai-core.js`, `azota-modules/ai-ui.js`, `tests/ai-core.test.mjs`, `tests/ai-ui.test.mjs`, `README-V5.md`, `package.json`, `package-lock.json`, generated `bookmarklet-v5.txt` and `azota-assistant-v5.js`.

**Interfaces:** `fetchModelCatalog(cfg,signal)` returns `{id,tier}[]`, `fetchModels` retains IDs. `tier` is `free`, `unknown` or `paid`.

- [ ] Test `catalog` with xKiro access tiers, OpenRouter prices and unknown/null entries for all providers: `assert.deepEqual(rows.map(r=>r.tier),['free','unknown','paid'])`. Test `free picker` for automatic key lookup, stale responses, URL changes, filtering, selected ID and no fallback: `assert.equal(chatCalls.length,0)` before selection.
- [ ] Run `node --test --test-name-pattern='catalog|free picker' tests/*.test.mjs`; expect failures.
- [ ] Implement catalog normalization, explicit selection and account for existing fixtures that relied on implicit defaults.
- [ ] Add debounced discovery, cancellation, free-first labels, filter and reload in settings. Document V5.3.1 and update version.
- [ ] Run `npm run build:v5`, `npm run check`, `npm test`, `git diff --check`; expect zero failures. Commit by path.

## Release

Review, publish v5-ai and v5.3.1, compare remote SHA and jsDelivr bytes.
