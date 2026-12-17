# Unified Auto Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve the OpenRouter screenshot failure and use one Auto flow.

**Architecture:** Normalize only final provider content. Add an optional per-question async resolver in the generated V4 step and scrolling loops. Suspend background lookup during Auto.

**Tech Stack:** Existing JS modules, Node, jsdom.

**Spec:** docs/superpowers/specs/2026-12-17-unified-auto-design.md

## Global Constraints

Maintain Auto lock, versioned CDN, V4 source hash, existing bank and API limits.

## Review Focus

- Reasoning-only content cannot be selected.
- Truncation retries once without bypassing quota.
- STOP cancels a late request.
- Only confirmed success can advance or submit.
- Scrolling never submits or duplicates requests.

---

### Task 1: Final-answer recovery

**Files:** `azota-modules/ai-core.js`, `azota-modules/ai-ui.js`, `tests/ai-core.test.mjs`, generated bundle.

**Interfaces:** `analyzeQuestion(q,cfg,opts)` returns normalized result or explicit recovery failure.

- [x] Test `OpenRouter recovery`: `assert.equal(result.answerText,'B. 4')`, `assert.equal(fetch.calls.length,2)` for truncation; one call for clear final text. Check reasoning exclusion and quota.
- [x] Run `node --test --test-name-pattern=OpenRouter tests/ai-core.test.mjs` expecting failure.
- [x] Implement final content filtering, strict label fallback and bounded repair. Report invalid answers distinctly.
- [x] `npm run build:v5`, `npm test` green; commit.

### Task 2: V4 integration

**Files:** `tools/build-v5.mjs`, `azota-modules/{auto-ai,ai-ui,ai-core}.js`, `tests/ai-ui.test.mjs`, `README-V5.md`, `package*.json`, generated files.

**Interfaces:** `autoAI.resolveStep(prog)` and `autoAI.resolveBlock(block)` consume Task 1 and confirm selection.

- [x] Test `unified Auto`: `assert.deepEqual(actions,['B','Kiểm tra','Câu tiếp','A','Kiểm tra','Nộp bài'])`; assert zero clicks after STOP and zero submits on wrong, invalid or scroll cases.
- [x] Run `node --test --test-name-pattern=unified tests/ai-ui.test.mjs` expecting failure.
- [x] Integrate optional bank/cache/AI lookup with V4 START/STOP, guard submission and retain verified persistence.
- [x] Test xKiro Bearer model discovery and chat using selected ID; implement native select and discard stale lists on provider or key changes.
- [x] Document and build 5.3.0, `npm run check`, `npm test` green, commit.

## Release

Review then push v5-ai and v5.3.0, verify remote and CDN.
