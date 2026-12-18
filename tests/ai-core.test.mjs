import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { JSDOM } from 'jsdom';
import ai from '../azota-modules/ai-core.js';
import { memStorage, jsonResponse, scriptedFetch, openAIResponse, geminiResponse } from './helpers.mjs';

const { _internals: I } = ai;

function freshEnv(overrides = {}) {
  ai.setEnv({
    storage: memStorage(),
    session: memStorage(),
    fetch: null,
    crypto: webcrypto,
    now: () => 1700000000000,
    document: null,
    location: null,
    window: null,
    ...overrides
  });
  return I.env;
}

const CFG = {
  provider: 'groq',
  apiKey: 'gsk_test_mock_key_1234567890',
  model: 'llama-3.3-70b-versatile',
  baseUrl: '',
  timeoutMs: 45000,
  maxRetries: 0
};

/* ------------------------------------------------------------------ */
/* Config + crypto                                                     */
/* ------------------------------------------------------------------ */

test('config: save/get roundtrip encrypts API key with AES-GCM', async () => {
  freshEnv();
  const saved = await ai.saveConfig({ provider: 'groq', apiKey: 'gsk_test_mock_key_1234567890', model: 'llama-3.3-70b-versatile' });
  assert.equal(saved.apiKey, 'gsk_test_mock_key_1234567890');
  assert.equal(saved.model, 'llama-3.3-70b-versatile');

  const rawBlob = JSON.parse(localStorageLike('aza_ai_cfg_v2'));
  assert.equal(rawBlob.v, 2);
  assert.ok(rawBlob.iv && rawBlob.data);
  const rawText = JSON.stringify(rawBlob);
  assert.ok(!rawText.includes('gsk_test_mock_key'), 'API key must never appear in plaintext in storage');
  assert.ok(!Buffer.from(rawBlob.data, 'base64').toString('utf8').includes('gsk_test_mock_key'));

  const cfg = await ai.getConfig();
  assert.equal(cfg.apiKey, 'gsk_test_mock_key_1234567890');
  assert.equal(cfg.provider, 'groq');
  assert.equal(cfg.timeoutMs, 45000);
  assert.equal(cfg.limits.groq, 1000);
});

function localStorageLike(key) {
  return I.env.storage.getItem(key);
}

test('config: persistKey=false keeps key in sessionStorage only', async () => {
  const env = freshEnv();
  await ai.saveConfig({ provider: 'groq', apiKey: 'gsk_test_session_key_987654', persistKey: false });
  const localRaw = env.storage.getItem('aza_ai_cfg_v2');
  assert.ok(!localRaw.includes('gsk_test_session_key'), 'key must not be in persistent config');
  assert.equal(JSON.parse(localRaw).v, 2);
  assert.ok(env.session.getItem('aza_ai_session_v2'), 'encrypted session blob expected');

  const cfg = await ai.getConfig();
  assert.equal(cfg.apiKey, 'gsk_test_session_key_987654');
  assert.equal(cfg.persistKey, false);

  // Switching back to persist moves the key to localStorage and clears session.
  await ai.saveConfig({ persistKey: true });
  assert.equal(env.session.getItem('aza_ai_session_v2'), null);
  const cfg2 = await ai.getConfig();
  assert.equal(cfg2.apiKey, 'gsk_test_session_key_987654');
  assert.equal(cfg2.persistKey, true);
});

test('config: clearConfig removes key, non-secure fallback still round-trips', async () => {
  freshEnv();
  await ai.saveConfig({ apiKey: 'gsk_test_clear_me_1234' });
  await ai.clearConfig();
  const cfg = await ai.getConfig();
  assert.equal(cfg.apiKey, '');
  assert.equal(cfg.provider, 'groq');

  // No WebCrypto available: obfuscated v0 blob, still readable (never claimed as encryption).
  freshEnv({ crypto: null });
  const saved = await ai.saveConfig({ apiKey: 'sk-test-fallback-123456' });
  assert.equal(saved.apiKey, 'sk-test-fallback-123456');
  const blob = JSON.parse(I.env.storage.getItem('aza_ai_cfg_v2'));
  assert.equal(blob.v, 0);
  assert.ok(!blob.data.includes('sk-test-fallback'));
  const cfg2 = await ai.getConfig();
  assert.equal(cfg2.apiKey, 'sk-test-fallback-123456');
});

test('config: normalizeConfig clamps values and rejects unknown providers', () => {
  const c = I.normalizeConfig({ provider: 'nope', timeoutMs: 1, maxRetries: 99, temperature: 9, maxTokens: 1, cacheTtlDays: 999, cacheMax: 1, limits: { groq: -5 } });
  assert.equal(c.provider, 'groq');
  assert.equal(c.timeoutMs, 5000);
  assert.equal(c.maxRetries, 5);
  assert.equal(c.temperature, 1.5);
  assert.equal(c.maxTokens, 128);
  assert.equal(c.cacheTtlDays, 90);
  assert.equal(c.cacheMax, 20);
  assert.equal(c.limits.groq, 0);
  assert.equal(c.limits.openrouter, 50);
  assert.equal(ai.maskKey('gsk_test_mock_key_1234567890'), 'gsk_••••7890');
  assert.equal(ai.maskKey('short'), '••••');
});

/* ------------------------------------------------------------------ */
/* Provider requests                                                   */
/* ------------------------------------------------------------------ */

test('buildRequest: groq request shape + image parts', () => {
  const cfg = I.normalizeConfig(CFG);
  const req = I.buildRequest(cfg, [
    { role: 'system', content: 'sys' },
    { role: 'user', content: 'hello' }
  ], { images: [{ dataUrl: 'data:image/jpeg;base64,AAAA', base64: 'AAAA', mimeType: 'image/jpeg' }], maxTokens: 200 });
  assert.equal(req.url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(req.init.headers.Authorization, 'Bearer ' + CFG.apiKey);
  assert.equal(req.model, 'llama-3.3-70b-versatile');
  const body = JSON.parse(req.init.body);
  assert.equal(body.model, 'llama-3.3-70b-versatile');
  assert.equal(body.max_tokens, 200);
  assert.equal(body.stream, false);
  assert.equal(body.messages[0].content, 'sys', 'system message stays text');
  assert.ok(Array.isArray(body.messages[1].content), 'user message with images becomes parts array');
  assert.deepEqual(body.messages[1].content[0], { type: 'text', text: 'hello' });
  assert.equal(body.messages[1].content[1].image_url.url, 'data:image/jpeg;base64,AAAA');
});

test('catalog: no provider sends a chat without explicit model selection', async () => {
  const env = freshEnv({fetch:scriptedFetch([openAIResponse('pong')])});
  for (const provider of ['groq','openrouter','xkiro','gemini','openai','custom']) {
    const cfg = {provider,apiKey:'fixture',baseUrl:provider==='custom'?'https://example.org/v1':''};
    await assert.rejects(async()=>ai.testConnection(cfg), e => e.code==='NO_MODEL');
  }
  assert.equal(env.fetch.calls.length,0);
});

test('catalog: xKiro pricing and tier, unknown null prices and explicit paid precedence', async () => {
  freshEnv({fetch:scriptedFetch([jsonResponse({data:[
    {id:'a:free',access_tier:'premium'}, {id:'b',pricing:{input:null,output:0}},
    {id:'z',access_tier:'free'}, {id:'x',pricing:{input:'0',output:0}},
    {id:'cheap',access_tier:'paid'}, {id:'billing',pricing:{input:0,output:0.01}},
    {id:'z',access_tier:'free'}, {id:'m',pricing:{input:'',output:0}}
  ]})])});
  const rows = await ai.fetchModelCatalog({provider:'xkiro',apiKey:'fixture'});
  assert.deepEqual(rows.map(r=>[r.id,r.tier]),[
    ['x','free'],['z','free'],['b','unknown'],['m','unknown'],
    ['a:free','paid'],['billing','paid'],['cheap','paid']
  ]);
});

test('catalog: OpenRouter free routes and zero prices; per-request fees are not free', async () => {
  freshEnv({fetch:scriptedFetch([jsonResponse({data:[
    {id:'chat',pricing:{prompt:'0',completion:'0',request:'0.01'}},
    {id:'openrouter/free'}, {id:'m:free'}, {id:'zero',pricing:{prompt:'0',completion:'0'}},
    {id:'no-price',pricing:{prompt:'0'}}, {id:'other',pricing:{prompt:'-1',completion:'-1'}}
  ]})])});
  const rows=await ai.fetchModelCatalog({provider:'openrouter',apiKey:'fixture'});
  assert.deepEqual(rows.map(r=>r.tier),['free','free','free','unknown','unknown','paid']);
});

test('catalog: Groq, OpenAI and custom key authentication, no guessing based on names',async()=>{
  for (const provider of ['groq','openai','custom']) {
    const env=freshEnv({fetch:scriptedFetch([jsonResponse({data:['demo-free',{id:'chat:free'}]})])});
    const rows=await ai.fetchModelCatalog({provider,apiKey:'fixture',baseUrl:provider==='custom'?'https://example.org/v1':''});
    assert.deepEqual(rows.map(r=>r.tier),['unknown','unknown']);
    assert.equal(env.fetch.calls[0].init.headers.Authorization,'Bearer fixture');
  }
});

test('catalog: Gemini loads subsequent pages with entered key and unknown prices', async()=>{
  const env=freshEnv({fetch:scriptedFetch([
    jsonResponse({models:[{name:'models/a'}],nextPageToken:'next+1'}),
    jsonResponse({models:[{name:'models/b'}]})
  ])});
  const rows=await ai.fetchModelCatalog({provider:'gemini',apiKey:'fixture'});
  assert.deepEqual(rows,[{id:'a',tier:'unknown'},{id:'b',tier:'unknown'}]);
  assert.match(env.fetch.calls[1].url,/pageToken=next%2B1/);
  assert.equal(env.fetch.calls[1].init.headers['x-goog-api-key'],'fixture');
});

test('xKiro explicit selection matches provided example; custom discovery needs no model', async () => {
  const env = freshEnv({fetch:scriptedFetch([jsonResponse({data:[{id:'demo'}]})])});
  const cfg = I.normalizeConfig({provider:'xkiro',apiKey:'fixture',model:'openai/gpt-5.6-sol'});
  assert.equal(I.buildRequest(cfg,[{role:'user',content:'Hello'}],{}).model,'openai/gpt-5.6-sol');
  const list = await ai.fetchModels({provider:'custom',baseUrl:'https://api.example.com/v1/chat/completions',apiKey:'fixture',model:''});
  assert.deepEqual(list,['demo']);
  assert.equal(env.fetch.calls[0].url,'https://api.example.com/v1/models');
});

test('buildRequest: openrouter headers and custom endpoint variants', () => {
  const or = I.normalizeConfig({ provider: 'openrouter', apiKey: 'sk-or-test-123456', model:'openrouter/free' });
  const r1 = I.buildRequest(or, [{ role: 'user', content: 'hi' }], {});
  assert.equal(r1.url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(r1.model, 'openrouter/free');
  assert.equal(r1.init.headers['HTTP-Referer'], undefined);
  assert.equal(r1.init.headers['X-Title'], undefined);
  assert.equal(r1.init.headers.Authorization, 'Bearer sk-or-test-123456');

  const custom = I.normalizeConfig({ provider: 'custom', baseUrl: 'https://my-llm.example/v1/chat/completions', model: 'my-model' });
  const r2 = I.buildRequest(custom, [{ role: 'user', content: 'hi' }], {});
  assert.equal(r2.url, 'https://my-llm.example/v1/chat/completions', 'should not double-append /chat/completions');
  assert.equal(r2.init.headers.Authorization, undefined, 'no key is allowed for custom');

  const custom2 = I.normalizeConfig({ provider: 'custom', baseUrl: 'http://localhost:11434/v1/', model: 'llama3' });
  const r3 = I.buildRequest(custom2, [{ role: 'user', content: 'hi' }], {});
  assert.equal(r3.url, 'http://localhost:11434/v1/chat/completions');
  assert.equal(r3.model, 'llama3');
});

test('review picker: Gemini model embedded in Base URL cannot override the chosen ID',async()=>{
  for (const suffix of ['/models/old-paid:generateContent','/models/old-paid','/models/old-paid:generateContent?alt=json']) {
    const env=freshEnv({fetch:scriptedFetch([
      jsonResponse({models:[{name:'models/chosen'}]}),geminiResponse('pong')
    ])});
    const cfg={provider:'gemini',apiKey:'fixture',baseUrl:'https://example.org/v1beta'+suffix};
    const [id]=await ai.fetchModels(cfg);
    await ai.testConnection({...cfg,model:id});
    assert.equal(new URL(env.fetch.calls[0].url).pathname,'/v1beta/models');
    assert.equal(new URL(env.fetch.calls[1].url).pathname,'/v1beta/models/chosen:generateContent');
  }
});

test('buildRequest: gemini endpoint, header and payload', () => {
  const cfg = I.normalizeConfig({ provider: 'gemini', apiKey: 'AIzaTestMockKey1234567890', model:'gemini-2.0-flash' });
  const req = I.buildRequest(cfg, [
    { role: 'system', content: 'sys rules' },
    { role: 'user', content: 'question' },
    { role: 'assistant', content: 'prev' },
    { role: 'user', content: 'again' }
  ], { images: [{ dataUrl: 'data:image/png;base64,BBBB', base64: 'BBBB', mimeType: 'image/png' }] });
  assert.equal(req.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent');
  assert.equal(req.init.headers['x-goog-api-key'], 'AIzaTestMockKey1234567890');
  assert.equal(req.init.headers.Authorization, undefined);
  const body = JSON.parse(req.init.body);
  assert.equal(body.systemInstruction.parts[0].text, 'sys rules');
  assert.equal(body.systemInstruction.text, undefined);
  assert.equal(body.contents.length, 3);
  assert.equal(body.contents[1].role, 'model');
  assert.equal(body.contents[0].parts[0].text, 'question');
  assert.equal(body.contents[0].parts.length, 1, 'older user turn carries no images');
  assert.equal(body.contents[2].role, 'user');
  assert.deepEqual(body.contents[2].parts[1], { inline_data: { mime_type: 'image/png', data: 'BBBB' } }, 'images attached to the latest user turn');
});

test('buildRequest: validation errors', () => {
  assert.throws(() => I.buildRequest(I.normalizeConfig({ provider: 'groq', apiKey: '' }), [{ role: 'user', content: 'x' }]), (e) => e.code === 'NO_KEY');
  assert.throws(() => I.buildRequest(I.normalizeConfig({ provider: 'custom', baseUrl: '', model: 'm' }), [{ role: 'user', content: 'x' }]), (e) => e.code === 'NO_BASE_URL');
  assert.throws(() => I.buildRequest(I.normalizeConfig({ provider: 'custom', baseUrl: 'https://x.example/v1', model: '' }), [{ role: 'user', content: 'x' }]), (e) => e.code === 'NO_MODEL');
  assert.throws(() => I.buildRequest(I.normalizeConfig({ provider: 'custom', baseUrl: 'http://evil.example/v1', model: 'm' }), [{ role: 'user', content: 'x' }]), (e) => e.code === 'MIXED_CONTENT');
  assert.throws(() => I.buildRequest(I.normalizeConfig({ provider: 'custom', baseUrl: 'ftp://x.example', model: 'm' }), [{ role: 'user', content: 'x' }]), (e) => e.code === 'BAD_URL');
});

test('parseProviderResponse: openai + gemini + provider error', () => {
  const o = I.parseProviderResponse('openai', {
    model: 'm1',
    choices: [{ message: { content: 'hello' }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 5, completion_tokens: 7, total_tokens: 12 }
  }, 'fallback');
  assert.equal(o.text, 'hello');
  assert.equal(o.model, 'm1');
  assert.equal(o.usage.totalTokens, 12);

  const o2 = I.parseProviderResponse('openai', { choices: [{ message: { content: '', reasoning: 'think' } }] }, 'fb');
  assert.equal(o2.text, '', 'internal reasoning is not a final response');

  const g = I.parseProviderResponse('gemini', {
    modelVersion: 'gemini-2.0-flash',
    candidates: [{ content: { parts: [{ text: 'a' }, { text: 'b' }] }, finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 4, totalTokenCount: 7 }
  }, 'fb');
  assert.equal(g.text, 'ab');
  assert.equal(g.usage.totalTokens, 7);

  assert.throws(() => I.parseProviderResponse('openai', { error: { message: 'bad key gsk_test_mock_key_1234567890' } }, 'fb'), (e) => e.code === 'PROVIDER_ERROR' && !e.message.includes('gsk_test_mock_key'));
  assert.throws(() => I.parseProviderResponse('gemini', { promptFeedback: { blockReason: 'SAFETY' } }, 'fb'), (e) => e.code === 'BLOCKED');
  assert.equal(I.parseProviderResponse('gemini', {}, 'fb').text, '', 'empty candidate handled by caller as EMPTY_TEXT');
  assert.throws(() => I.parseProviderResponse('openai', null, 'fb'), (e) => e.code === 'EMPTY_RESPONSE');
});

/* ------------------------------------------------------------------ */
/* chat: fetch mock, usage, errors, retry, timeout, quota              */
/* ------------------------------------------------------------------ */

test('chat: success records usage and returns normalized text', async () => {
  const env = freshEnv();
  env.fetch = scriptedFetch([openAIResponse('{"answer":"B"}', { total: 123 })]);
  const res = await ai.chat(CFG, [{ role: 'user', content: 'hi' }], {});
  assert.equal(res.text, '{"answer":"B"}');
  assert.equal(res.provider, 'groq');
  assert.equal(res.usage.totalTokens, 123);
  assert.equal(res.attempts, 1);
  const q = ai.quota.summary(I.normalizeConfig(CFG), 'groq');
  assert.equal(q.used, 1);
  assert.equal(q.tokens, 123);
  assert.equal(env.fetch.calls.length, 1);
  assert.equal(env.fetch.calls[0].url, 'https://api.groq.com/openai/v1/chat/completions');
});

test('chat: gemini request goes through :generateContent', async () => {
  const env = freshEnv();
  env.fetch = scriptedFetch([geminiResponse('{"answer":"A"}')]);
  const res = await ai.chat({ provider: 'gemini', apiKey: 'AIzaTestMockKey1234567890', model:'gemini-2.0-flash', maxRetries: 0 }, [{ role: 'user', content: 'hi' }], {});
  assert.equal(res.text, '{"answer":"A"}');
  assert.equal(res.provider, 'gemini');
  assert.match(env.fetch.calls[0].url, /gemini-2\.0-flash:generateContent$/);
  assert.equal(env.fetch.calls[0].init.headers['x-goog-api-key'], 'AIzaTestMockKey1234567890');
});

test('chat: HTTP 401 error is translated and redacts key', async () => {
  const env = freshEnv();
  env.fetch = scriptedFetch([jsonResponse({ error: { message: 'invalid key ' + CFG.apiKey } }, { status: 401 })]);
  await assert.rejects(() => ai.chat(CFG, [{ role: 'user', content: 'hi' }], {}), (e) => {
    assert.equal(e.code, 'HTTP_401');
    assert.equal(e.status, 401);
    assert.match(e.message, /API Key không hợp lệ/);
    assert.ok(!e.message.includes(CFG.apiKey), 'error message must redact the API key');
    return true;
  });
  const q = ai.quota.summary(I.normalizeConfig(CFG), 'groq');
  assert.equal(q.used, 1);
  assert.equal(q.errors, 1);
});

test('chat: HTTP 500 retries once then succeeds', async () => {
  const env = freshEnv();
  env.fetch = scriptedFetch([
    jsonResponse({ error: 'boom' }, { status: 500 }),
    openAIResponse('ok')
  ]);
  const res = await ai.chat({ ...CFG, maxRetries: 1 }, [{ role: 'user', content: 'hi' }], {});
  assert.equal(res.text, 'ok');
  assert.equal(res.attempts, 2);
  assert.equal(env.fetch.calls.length, 2);
  const q = ai.quota.summary(I.normalizeConfig(CFG), 'groq');
  assert.equal(q.used, 2, 'each attempt is counted against quota');
  assert.equal(q.errors, 0);
});

test('chat: 429 retries with Retry-After, final failure sets cooldown', async () => {
  const env = freshEnv();
  env.fetch = scriptedFetch([
    jsonResponse({ error: { message: 'rate limited' } }, { status: 429, headers: { 'retry-after': '0' } }),
    openAIResponse('recovered')
  ]);
  const res = await ai.chat({ ...CFG, maxRetries: 1 }, [{ role: 'user', content: 'hi' }], {});
  assert.equal(res.text, 'recovered');
  assert.equal(env.fetch.calls.length, 2);
  assert.equal(ai.quota.cooldown('groq'), null);

  // Final failure (no retries): cooldown is set and next call is blocked locally.
  env.fetch = scriptedFetch([jsonResponse({ error: { message: 'rate limited' } }, { status: 429, headers: { 'retry-after': '120' } })]);
  await assert.rejects(() => ai.chat({ ...CFG, maxRetries: 2 }, [{ role: 'user', content: 'hi' }], {}), (e) => e.code === 'HTTP_429');
  const cd = ai.quota.cooldown('groq');
  assert.ok(cd && cd.ms > 100000, 'cooldown should follow Retry-After');
  await assert.rejects(() => ai.chat(CFG, [{ role: 'user', content: 'hi' }], {}), (e) => e.code === 'COOLDOWN');
  assert.equal(env.fetch.calls.length, 1, 'no request while cooling down');
});

test('chat: timeout aborts request and returns TIMEOUT error', async () => {
  const env = freshEnv();
  let aborted = false;
  env.fetch = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => {
      aborted = true;
      const err = new Error('aborted');
      err.name = 'AbortError';
      reject(err);
    });
  });
  await assert.rejects(
    () => ai.chat({ ...CFG, timeoutMs: 1000, maxRetries: 0 }, [{ role: 'user', content: 'hi' }], { timeoutMs: 1000 }),
    (e) => e.code === 'TIMEOUT' && e.retryable === true
  );
  assert.equal(aborted, true);
});

test('chat: network error retries and then surfaces NETWORK', async () => {
  const env = freshEnv();
  let n = 0;
  env.fetch = async () => { n++; throw new TypeError('Failed to fetch'); };
  await assert.rejects(
    () => ai.chat({ ...CFG, maxRetries: 1 }, [{ role: 'user', content: 'hi' }], {}),
    (e) => e.code === 'NETWORK'
  );
  assert.equal(n, 2);
});

test('chat: local quota blocks before calling provider; reset restores', async () => {
  const env = freshEnv();
  const cfg = { ...CFG, limits: { ...ai.DEFAULT_LIMITS, groq: 1 } };
  env.fetch = scriptedFetch([openAIResponse('one')]);
  await ai.chat(cfg, [{ role: 'user', content: '1' }], {});
  await assert.rejects(() => ai.chat(cfg, [{ role: 'user', content: '2' }], {}), (e) => e.code === 'QUOTA');
  assert.equal(env.fetch.calls.length, 1);
  ai.quota.reset('groq');
  env.fetch = scriptedFetch([openAIResponse('two')]);
  const r = await ai.chat(cfg, [{ role: 'user', content: '2' }], {});
  assert.equal(r.text, 'two');
});

test('chat: aborted signal rejects without calling fetch', async () => {
  const env = freshEnv();
  env.fetch = scriptedFetch([openAIResponse('never')]);
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(() => ai.chat(CFG, [{ role: 'user', content: 'hi' }], { signal: ac.signal }), (e) => e.code === 'ABORTED');
  assert.equal(env.fetch.calls.length, 0);
});

test('speed: connection test disables reasoning and uses a short timeout', async () => {
  const env = freshEnv({fetch:scriptedFetch([openAIResponse('pong')])});
  await ai.testConnection({provider:'openrouter',apiKey:'fixture',model:'free-model',timeoutMs:60000});
  const body = JSON.parse(env.fetch.calls[0].body);
  assert.equal(body.reasoning.enabled, false);
  assert.equal(body.max_tokens, 16);
});

test('accuracy: a changed arithmetic operator must not reuse the bank answer', async () => {
  const env = domEnv();
  env.fetch = scriptedFetch([openAIResponse('{"answer":"B"}')]);
  const q = ai.extractQuestions(liveDom(LIVE_HTML).window.document)[0];
  const api = bankApi([{type:'mc',q:'Tính giá trị của biểu thức 2 × 2 bằng bao nhiêu?',opts:['3','4'],a:[0]}],0.99);
  assert.equal((await ai.analyzeQuestion(q,{provider:'groq',apiKey:'k',model:'m',maxRetries:0},{azaApi:api})).source,'ai');
  assert.equal(env.fetch.calls.length,1);
});

test('testConnection returns latency + model; fetchModels lists models', async () => {
  const env = freshEnv();
  env.fetch = scriptedFetch([openAIResponse('pong', { model: 'llama-3.3-70b-versatile' })]);
  const t = await ai.testConnection({ ...CFG });
  assert.equal(t.ok, true);
  assert.equal(t.model, 'llama-3.3-70b-versatile');
  assert.equal(t.reply, 'pong');
  assert.equal(typeof t.latency, 'number');

  env.fetch = scriptedFetch([jsonResponse({ data: [{ id: 'model-b' }, { id: 'model-a' }, { id: 'model-a' }] })]);
  const list = await ai.fetchModels({ provider: 'openrouter', apiKey: 'sk-or-test-123456' });
  assert.deepEqual(list, ['model-a', 'model-b']);
  assert.match(env.fetch.calls[0].url, /\/models$/);

  env.fetch = scriptedFetch([jsonResponse({ models: [{ name: 'models/gemini-2.0-flash' }, { name: 'models/gemini-2.0-flash-lite' }] })]);
  const glist = await ai.fetchModels({ provider: 'gemini', apiKey: 'AIzaTestMockKey1234567890' });
  assert.deepEqual(glist, ['gemini-2.0-flash', 'gemini-2.0-flash-lite']);
  assert.match(env.fetch.calls[0].url, /\/models\?pageSize=100$/);
});

/* ------------------------------------------------------------------ */
/* Cache                                                               */
/* ------------------------------------------------------------------ */

test('cache: TTL expiry, LRU eviction, clear, stats', () => {
  let now = 1700000000000;
  freshEnv({ now: () => now });

  ai.cache.set('a', { v: 1 }, 2, 1);
  ai.cache.set('b', { v: 2 }, 2, 1);
  assert.deepEqual(ai.cache.get('a', 1), { v: 1 });
  now += 1000;
  ai.cache.set('c', { v: 3 }, 2, 1);
  assert.equal(ai.cache.get('a', 1), null, 'least recently used entry evicted');
  assert.deepEqual(ai.cache.get('c', 1), { v: 3 });

  // Reload from storage into a fresh memory cache.
  now += 1000;
  ai.cache.set('d', { v: 4 }, 5, 1);
  ai.setEnv({ now: () => now });
  assert.deepEqual(ai.cache.get('d', 1), { v: 4 }, 'reads back from localStorage');

  // Expire after TTL (1 day).
  now += 2 * 86400000;
  assert.equal(ai.cache.get('d', 1), null);
  assert.equal(ai.cache.get('b', 1), null);

  ai.cache.set('x', { v: 9 }, 10, 1);
  assert.equal(ai.cache.stats().entries, 1);
  assert.ok(ai.cache.stats().bytes > 0);
  ai.cache.clear();
  assert.equal(ai.cache.stats().entries, 0);
});

/* ------------------------------------------------------------------ */
/* Parsing + normalization                                             */
/* ------------------------------------------------------------------ */

test('parseAIJSON handles fences, prose, trailing commas, smart quotes', () => {
  assert.deepEqual(ai.parseAIJSON('```json\n{"answer":"B","confidence":0.9}\n```'), { answer: 'B', confidence: 0.9 });
  assert.deepEqual(ai.parseAIJSON('Here you go: {"answer":"A",} thanks'), { answer: 'A' });
  assert.deepEqual(ai.parseAIJSON('{“answer”:“C”}'), { answer: 'C' });
  assert.deepEqual(ai.parseAIJSON('[{"answer":"D"}]'), { answer: 'D' });
  assert.equal(ai.parseAIJSON('not json at all'), null);
  assert.equal(ai.parseAIJSON(''), null);
});

test('normalizeAIResult: multiple choice variants', () => {
  const q = {
    type: 'mc', q: 'Chọn số chẵn',
    options: [
      { label: 'A', text: '1' },
      { label: 'B', text: '2' },
      { label: 'C', text: '3' },
      { label: 'D', text: '4' }
    ]
  };
  const r1 = ai.normalizeAIResult({ answer: 'B', confidence: '85%', explanation: 'Vì 2 chia hết cho 2.', steps: 'Bước 1\nBước 2' }, q);
  assert.equal(r1.ok, true);
  assert.deepEqual(r1.answer, [1]);
  assert.equal(r1.answerText, 'B. 2');
  assert.equal(r1.confidence, 0.85);
  assert.deepEqual(r1.steps, ['Bước 1', 'Bước 2']);

  assert.deepEqual(ai.normalizeAIResult({ answer: 'A, C' }, q).answer, [0, 2]);
  assert.deepEqual(ai.normalizeAIResult({ answer: 'Đáp án: D' }, q).answer, [3]);
  assert.deepEqual(ai.normalizeAIResult({ answer: 2 }, q).answer, [1]);
  assert.deepEqual(ai.normalizeAIResult({ answer: '4' }, q).answer, [3], 'matches option text');
  assert.deepEqual(ai.normalizeAIResult({ answers: { A: true, C: true, B: false } }, q).answer, [0, 2]);
  assert.deepEqual(ai.normalizeAIResult({ answer: ['B', 'D'] }, q).answer, [1, 3]);

  const bad = ai.normalizeAIResult({ answer: 'Z' }, q);
  assert.equal(bad.ok, false);
  assert.match(bad.warning, /không trả về đáp án/i);
  assert.equal(ai.normalizeAIResult(null, q).ok, false);
});

test('normalizeAIResult: true/false variants', () => {
  const q = {
    type: 'tf', q: 'Xét các phát biểu',
    statements: [
      { label: 'a', text: 'Phát biểu 1' },
      { label: 'b', text: 'Phát biểu 2' },
      { label: 'c', text: 'Phát biểu 3' }
    ],
    options: [{ label: 'A', text: 'x' }]
  };
  const r1 = ai.normalizeAIResult({
    statementAnswers: [
      { label: 'a', value: true },
      { label: 'b', value: 'Sai' },
      { label: 'c', value: 1 }
    ],
    explanation: 'Giải thích'
  }, q);
  assert.equal(r1.ok, true);
  assert.deepEqual(r1.answer, { a: true, b: false, c: true });
  assert.match(r1.answerText, /a\. Đúng/);
  assert.match(r1.answerText, /b\. Sai/);

  const r2 = ai.normalizeAIResult({ answer: { a: 'true', b: 'false', c: 'đúng' } }, q);
  assert.deepEqual(r2.answer, { a: true, b: false, c: true });

  const r3 = ai.normalizeAIResult({ answer: 'a. Đúng, b. Sai, c. Đúng' }, q);
  assert.deepEqual(r3.answer, { a: true, b: false, c: true });

  const r4 = ai.normalizeAIResult({ statementAnswers: [true, false, 'true'] }, q);
  assert.deepEqual(r4.answer, { a: true, b: false, c: true });
});

test('normalizeAIResult: short answer variants', () => {
  const q = { type: 'sa', q: 'Tính 1+1', options: [], statements: [] };
  const r1 = ai.normalizeAIResult({ answer: 2, explanation: '1+1=2' }, q);
  assert.equal(r1.ok, true);
  assert.equal(r1.answer, '2');
  assert.equal(r1.answerText, '2');
  const r2 = ai.normalizeAIResult({ answers: ['3.14', '3,14'] }, q);
  assert.equal(r2.answerText, '3.14 | 3,14');
  const r3 = ai.normalizeAIResult({ answer: '' }, q);
  assert.equal(r3.ok, false);
});

test('compareWithOfficial: mc, tf, sa', () => {
  const q = {
    type: 'mc',
    options: [{ label: 'A', text: '1' }, { label: 'B', text: '2' }, { label: 'C', text: '3' }],
    official: { kind: 'mc', letters: ['B'] }
  };
  assert.equal(ai.compareWithOfficial({ answer: [1] }, q).status, 'match');
  assert.equal(ai.compareWithOfficial({ answer: [2] }, q).status, 'mismatch');
  assert.equal(ai.compareWithOfficial({ answer: null }, q).status, 'unknown');

  const tf = {
    type: 'tf',
    official: { kind: 'tf', values: { a: true, b: false } }
  };
  assert.equal(ai.compareWithOfficial({ answer: { a: true, b: false } }, tf).status, 'match');
  const tfBad = ai.compareWithOfficial({ answer: { a: true, b: true } }, tf);
  assert.equal(tfBad.status, 'mismatch');
  assert.match(tfBad.detail, /b: AI Đúng \/ trang Sai/);
  assert.equal(ai.compareWithOfficial({ answer: {} }, tf).status, 'unknown');

  const sa = { type: 'sa', official: { kind: 'sa', answers: ['3.14', '3,14'] } };
  assert.equal(ai.compareWithOfficial({ answerText: '3,14' }, sa).status, 'match');
  assert.equal(ai.compareWithOfficial({ answerText: '3.15' }, sa).status, 'mismatch');
  assert.equal(ai.compareWithOfficial({ answerText: '' }, sa).status, 'unknown');
});

test('formatBankAnswer and matchBank', () => {
  assert.deepEqual(ai.formatBankAnswer({ type: 'mc', opts: ['3', '4'], a: [1] }), { answerText: 'B. 4', answer: [1] });
  const tf = ai.formatBankAnswer({ type: 'tf', st: [{ t: 'A', v: true }, { t: 'B', v: false }] });
  assert.deepEqual(tf.answer, { a: true, b: false });
  assert.match(tf.answerText, /a\. Đúng — A/);
  assert.deepEqual(ai.formatBankAnswer({ type: 'sa', ans: ['2', 'hai'] }), { answerText: '2 | hai', answer: ['2', 'hai'] });

  const q = { type: 'mc', q: 'Tính 2 + 2 bằng bao nhiêu?', options: [{ label: 'A', text: '3' }, { label: 'B', text: '4' }], statements: [], textForMatch: 'Tính 2 + 2 bằng bao nhiêu? 3 4' };
  const bank = [
    { type: 'mc', q: 'Tính 2 + 2 bằng bao nhiêu?', opts: ['3', '4'], a: [1] },
    { type: 'tf', q: 'Tính 2 + 2 bằng bao nhiêu?', st: [{ t: 'x', v: true }] }
  ];
  const apiMock = {
    rank: () => [{ i: 0, c: 0.96 }],
    decide: (rk) => rk.map((r) => r.i),
    getBK: () => bank
  };
  const m = ai.matchBank(q, apiMock);
  assert.equal(m.found, true);
  assert.equal(m.item, bank[0]);
  assert.ok(m.similarity > 0.7);

  // type mismatch rejected
  q.type = 'tf';
  assert.equal(ai.matchBank(q, apiMock).found, false);
  q.type = 'mc';

  // low similarity rejects when the engine score is not near-certain
  const apiLow = { ...apiMock, rank: () => [{ i: 0, c: 0.8 }] };
  const m2 = ai.matchBank({ ...q, q: 'Một câu hoàn toàn khác biệt về lịch sử Việt Nam thế kỷ 20', textForMatch: 'Một câu hoàn toàn khác biệt về lịch sử Việt Nam thế kỷ 20' }, apiLow);
  assert.equal(m2.found, false);
  assert.equal(m2.reason, 'similarity');
  // near-certain engine score (>= 0.92) is trusted even if option text differs slightly
  const m3 = ai.matchBank({ ...q, q: 'Một câu hoàn toàn khác biệt về lịch sử Việt Nam thế kỷ 20', textForMatch: 'Một câu hoàn toàn khác biệt về lịch sử Việt Nam thế kỷ 20' }, apiMock);
  assert.equal(m3.found, true);

  // no engine
  assert.equal(ai.matchBank(q, null).found, false);
  assert.equal(ai.matchBank(q, { rank: () => [], decide: () => [], getBK: () => [] }).found, false);
});

/* ------------------------------------------------------------------ */
/* DOM extraction (jsdom)                                              */
/* ------------------------------------------------------------------ */

function reviewDom() {
  const html = `<!doctype html><html><body>
    <app-question-for-student-at-review-page data-sticky-question-id="q1">
      <app-question-content-box>
        <span>Câu 1: Tính giá trị của </span>
        <span class="katex"><span class="katex-mathml"><math><semantics><annotation encoding="application/x-tex">2+2</annotation></semantics></math></span><span class="katex-html">2+2</span></span>
        <span> bằng bao nhiêu? ID: 12345</span>
      </app-question-content-box>
      <div class="answers">
        <div class="answer"><span class="answer-label">A</span><azt-dynamic-hook>3</azt-dynamic-hook></div>
        <div class="answer"><span class="answer-label">B</span><azt-dynamic-hook>4</azt-dynamic-hook></div>
        <div class="answer"><span class="answer-label">C</span><azt-dynamic-hook>5</azt-dynamic-hook></div>
      </div>
      <div class="keyText">Đáp án đúng: B</div>
      <img src="https://cdn.azota.vn/questions/q1.png" alt="hình vẽ" width="320" height="240">
      <img src="https://cdn.azota.vn/icon/check.png" alt="icon" width="16" height="16">
    </app-question-for-student-at-review-page>

    <app-question-for-student-at-review-page data-sticky-question-id="q2">
      <app-question-content-box>Câu 2: Xét các phát biểu sau</app-question-content-box>
      <div class="answers">
        <div class="answer"><span class="answer-label">a</span><azt-dynamic-hook>Trái Đất quay quanh Mặt Trời</azt-dynamic-hook></div>
        <div class="answer"><span class="answer-label">b</span><azt-dynamic-hook>Mặt Trăng tự phát sáng</azt-dynamic-hook></div>
      </div>
      <div class="keyText">Đáp án đúng: a. Đúng, b. Sai</div>
    </app-question-for-student-at-review-page>

    <app-question-for-student-at-review-page data-sticky-question-id="q3">
      <app-question-content-box>Câu 3: Điền số thích hợp: 7 × 6 = ...</app-question-content-box>
      <div class="keyText">Đáp án được chấp nhận: 42</div>
    </app-question-for-student-at-review-page>

    <app-question-for-student-at-review-page data-sticky-question-id="q4">
      <app-question-content-box>Câu 4: Viết kết quả dạng số thập phân</app-question-content-box>
      <div class="keyText">Đáp án được chấp nhận</div>
      <div><span>3.14</span></div>
      <div>Thí sinh trả lời: 3.14</div>
    </app-question-for-student-at-review-page>
  </body></html>`;
  return new JSDOM(html, { url: 'https://azota.vn/test/answer-test/abc123', pretendToBeVisual: true });
}

test('dom: isReviewPage detects review routes and blocks live test', () => {
  freshEnv();
  assert.equal(ai.isReviewPage({ pathname: '/test/answer-test/abc' }), true);
  assert.equal(ai.isReviewPage({ pathname: '/test/answer-test' }), true);
  assert.equal(ai.isReviewPage({ pathname: '/test/123/live' }), false);
  assert.equal(ai.isReviewPage({ pathname: '/class/123/test/doing' }), false);

  const dom = reviewDom();
  assert.equal(ai.isReviewPage({ pathname: '/' }, dom.window.document), true, 'review DOM element is enough');
});

test('dom: extracts MC/TF/SA questions with math, official answers and images', () => {
  const dom = reviewDom();
  freshEnv({ document: dom.window.document, location: dom.window.location, window: dom.window });
  const qs = ai.extractQuestions(dom.window.document);
  assert.equal(qs.length, 4);

  const [q1, q2, q3, q4] = qs;
  assert.equal(q1.id, 'q1');
  assert.equal(q1.type, 'mc');
  assert.match(q1.q, /\$2\+2\$/, 'KaTeX TeX source is preserved');
  assert.ok(!/ID:\s*\d+/.test(q1.q), 'question ID stripped');
  assert.deepEqual(q1.options, [
    { label: 'A', text: '3' },
    { label: 'B', text: '4' },
    { label: 'C', text: '5' }
  ]);
  assert.deepEqual(q1.official, { kind: 'mc', letters: ['B'], raw: 'B' });
  assert.equal(q1.images.length, 1, 'icon image filtered out');
  assert.equal(q1.images[0].src, 'https://cdn.azota.vn/questions/q1.png');
  assert.equal(q1.images[0].width, 320);

  assert.equal(q2.type, 'tf');
  assert.deepEqual(q2.official.values, { a: true, b: false });
  assert.deepEqual(q2.statements.map((s) => s.label), ['a', 'b']);
  assert.match(q2.statements[0].text, /Trái Đất/);

  assert.equal(q3.type, 'sa');
  assert.deepEqual(q3.official, { kind: 'sa', answers: ['42'], raw: '42' });
  assert.equal(q3.images.length, 0);

  assert.equal(q4.type, 'sa');
  assert.deepEqual(q4.official.answers, ['3.14']);
});

test('dom: findCurrentBlock prefers the visible block closest to viewport centre', () => {
  const dom = reviewDom();
  const doc = dom.window.document;
  const blocks = Array.from(doc.querySelectorAll('app-question-for-student-at-review-page'));
  blocks.forEach((b, i) => {
    b.getBoundingClientRect = () => ({ top: i * 1000 - 300, bottom: i * 1000 + 400 });
  });
  freshEnv({ document: doc, location: dom.window.location, window: dom.window });
  const win = { innerHeight: 800 };
  assert.equal(ai.findCurrentBlock(doc, win), blocks[0]);
  blocks[1].getBoundingClientRect = () => ({ top: 200, bottom: 700 });
  assert.equal(ai.findCurrentBlock(doc, win), blocks[1]);
});

test('dom: mathAwareText removes V4/AI UI nodes and renders KaTeX TeX', () => {
  const dom = new JSDOM(`<div id="x">Hello <span class="katex"><annotation encoding="application/x-tex">x^2</annotation><span class="katex-html">x2</span></span><span class="aza-badge">badge</span><span class="aza-ui">panel</span><script>evil()</script></div>`);
  freshEnv({ document: dom.window.document.getElementsByTagName('div')[0].ownerDocument });
  const txt = I.mathAwareText(dom.window.document.getElementById('x'));
  assert.equal(txt, 'Hello $x^2$');
});

/* ------------------------------------------------------------------ */
/* Live test pages (làm bài)                                           */
/* ------------------------------------------------------------------ */

function liveDom(html, url = 'https://azota.vn/test/take/abc') {
  return new JSDOM(`<!doctype html><html><body>${html}</body></html>`, { url, pretendToBeVisual: true });
}

const LIVE_HTML = `
  <app-question-for-student-at-full-test data-sticky-question-id="L1">
    <div class="question-head">Câu 1</div>
    <app-question-content-box>Câu 1: Tính giá trị của biểu thức 2 + 2?</app-question-content-box>
    <app-question-answer-view-for-student-at-full-test>
      <div class="list-answer">
        <div class="item-answer"><button type="button">A</button><span>3</span><span class="aza-badge aza-b-ok">✓ ĐÚNG</span></div>
        <div class="item-answer"><button type="button">B</button><span>4</span></div>
      </div>
    </app-question-answer-view-for-student-at-full-test>
    <span class="aza-ui">Bảng AI không được lẫn vào đề</span>
  </app-question-for-student-at-full-test>
  <app-question-for-student-at-full-test data-sticky-question-id="L2">
    <app-question-content-box>Câu 2: Xét các phát biểu sau</app-question-content-box>
    <div class="list-answer">
      <div class="tf-row"><span>Trái Đất quay quanh Mặt Trời</span><button type="button">Đúng</button><button type="button">Sai</button></div>
      <div class="tf-row"><span>Mặt Trăng tự phát sáng</span><button type="button">Đúng</button><button type="button">Sai</button></div>
    </div>
  </app-question-for-student-at-full-test>
  <app-question-for-student-at-full-test data-sticky-question-id="L3">
    <app-question-content-box>Câu 3: Điền số thích hợp: 7 × 6 = ...</app-question-content-box>
    <app-question-answer-view-for-student-at-full-test><input type="text" class="answer-input"></app-question-answer-view-for-student-at-full-test>
  </app-question-for-student-at-full-test>`;

const routerCfg = {...CFG,provider:'openrouter',model:'nvidia/nemotron-3.5-super-vl:free'};
function routerScenario(...steps) {
  const env = freshEnv({fetch:scriptedFetch(steps)});
  const [q] = ai.extractQuestions(liveDom(LIVE_HTML).window.document);
  return {q, calls:env.fetch.calls};
}

test('OpenRouter recovery ignores reasoning-only output and retries truncated answers once', async () => {
  const {q,calls} = routerScenario(jsonResponse({choices:[{message:{content:null,reasoning:'{"answer":"A"}'},finish_reason:'length'}]}),
    openAIResponse('{"answer":"B"}'));
  const result = await ai.analyzeQuestion(q,routerCfg,{fast:true});
  assert.equal(result.answerText,'B. 4');
  assert.equal(calls.length,2);
  assert.ok(JSON.parse(calls[1].body).max_tokens > 256);
  assert.equal(JSON.parse(calls[0].body).reasoning.enabled,false);
});

for (const content of ['**Đáp án: B**', 'B', '<think>{"answer":"A"}</think>\n{"answer":"B"}']) {
  test('OpenRouter recovery accepts final label only: '+content, async () => {
    const {q,calls} = routerScenario(openAIResponse(content));
    assert.equal((await ai.analyzeQuestion(q,routerCfg,{fast:true})).answerText,'B. 4');
    assert.equal(calls.length,1);
  });
}

test('OpenRouter recovery rejects ambiguous or unfinished replies without caching', async () => {
  const {q,calls} = routerScenario(openAIResponse('A hoặc B'),openAIResponse('<think>{"answer":"A"}'));
  await assert.rejects(ai.analyzeQuestion(q,routerCfg,{fast:true}),e=>e.code==='NO_FINAL_ANSWER');
  assert.equal(calls.length,2);
  assert.equal(ai.cache.stats().entries,0);
});

test('OpenRouter recovery consumes quota and never retries past it', async () => {
  const {q,calls} = routerScenario(openAIResponse('Chưa thể kết luận.'));
  await assert.rejects(ai.analyzeQuestion(q,{...routerCfg,limits:{openrouter:1}},{fast:true}),e=>e.code==='QUOTA');
  assert.equal(calls.length,1);
});

test('review: reasoning envelopes are never treated as the final answer', async () => {
  const {q,calls} = routerScenario(openAIResponse('<analysis>{"answer":"A"}</analysis>'),
    openAIResponse('<reasoning>{"answer":"A"}</reasoning>\nB'));
  const result = await ai.analyzeQuestion(q,routerCfg,{fast:true});
  assert.equal(result.answerText,'B. 4');
  assert.equal(calls.length,2);
});

test('review: xKiro browser network failure explains the Base URL requirement', async () => {
  freshEnv({fetch:scriptedFetch([new TypeError('Failed to fetch')])});
  await assert.rejects(ai.fetchModels({...CFG,provider:'xkiro'}), /CORS.*Base URL/);
});

test('fast lookup: progress selects only the active block for extraction', () => {
  const {document: doc} = liveDom('<button>Câu 2/3</button>' + LIVE_HTML).window;
  doc.querySelector('.item-answer').cloneNode = () => assert.fail('extracted offscreen option');
  assert.equal(typeof ai.extractCurrentLive, 'function');
  const current = ai.extractCurrentLive(doc, doc.defaultView);
  assert.equal(current.index, 1);
  assert.equal(current.statements.length, 2);
});

test('fast lookup: compact answer cache does not mask a full explanation', async () => {
  const env = freshEnv({fetch: scriptedFetch([
    openAIResponse('{"answer":"B"}'), openAIResponse('{"answer":"B","explanation":"Hai cộng hai là bốn."}')
  ])});
  const [q] = ai.extractQuestions(liveDom(LIVE_HTML).window.document);
  const quick = await ai.analyzeQuestion(q, CFG, {fast:true});
  assert.equal(quick.answerText, 'B. 4');
  const body = JSON.parse(env.fetch.calls[0].body);
  assert.ok(body.max_tokens <= 256);
  assert.doesNotMatch(JSON.stringify(body.messages), /explanation/);
  assert.equal((await ai.analyzeQuestion(q, CFG, {fast:true})).cached, true);
  assert.equal((await ai.analyzeQuestion(q, CFG)).explanation, 'Hai cộng hai là bốn.');
});

test('dom: live page detection and extraction (MC, TF, SA) without official answers', () => {
  freshEnv();
  assert.equal(ai.isReviewPage({ pathname: '/test/take/abc' }), false);
  assert.equal(ai.isLivePage({ pathname: '/test/take/abc' }), true);
  assert.equal(ai.isLivePage({ pathname: '/test/take-training/abc' }), true);
  assert.equal(ai.isLivePage({ pathname: '/class/123' }), false);
  assert.equal(ai.canAnalyze({ pathname: '/test/take/abc' }), true);
  assert.equal(ai.canAnalyze({ pathname: '/class/123' }), false);

  const dom = liveDom(LIVE_HTML);
  freshEnv({ document: dom.window.document, location: dom.window.location, window: dom.window });
  assert.equal(ai.canAnalyze(dom.window.location, dom.window.document), true);
  const qs = ai.extractQuestions(dom.window.document);
  assert.equal(qs.length, 3);

  const [q1, q2, q3] = qs;
  assert.equal(q1.id, 'L1');
  assert.equal(q1.type, 'mc');
  assert.equal(q1.q, 'Tính giá trị của biểu thức 2 + 2?');
  assert.deepEqual(q1.options, [{ label: 'A', text: '3' }, { label: 'B', text: '4' }]);
  assert.equal(q1.official.kind, '', 'live page has no official answer yet');
  assert.ok(!/ĐÚNG/.test(q1.q + JSON.stringify(q1.options)), 'V4 badges and AI UI text are excluded');
  assert.ok(!/Bảng AI/.test(q1.q));

  assert.equal(q2.id, 'L2');
  assert.equal(q2.type, 'tf');
  assert.deepEqual(q2.statements, [
    { label: 'a', text: 'Trái Đất quay quanh Mặt Trời' },
    { label: 'b', text: 'Mặt Trăng tự phát sáng' }
  ]);

  assert.equal(q3.id, 'L3');
  assert.equal(q3.type, 'sa');
  assert.equal(q3.q, 'Điền số thích hợp: 7 × 6 = ...');
});

test('dom: live V4-style blocks with "Câu N" headers and .item-answer rows', () => {
  const dom = liveDom(`
    <div class="qblock">
      <span>Câu 1</span>
      <p>Thủ đô của Việt Nam là gì?</p>
      <div class="list-answer">
        <div class="item-answer"><button type="button">A</button><span>Hà Nội</span></div>
        <div class="item-answer"><button type="button">B</button><span>Thành phố Hồ Chí Minh</span></div>
      </div>
    </div>`);
  freshEnv({ document: dom.window.document, location: dom.window.location, window: dom.window });
  const qs = ai.extractQuestions(dom.window.document);
  assert.equal(qs.length, 1);
  assert.equal(qs[0].type, 'mc');
  assert.equal(qs[0].q, 'Thủ đô của Việt Nam là gì?');
  assert.deepEqual(qs[0].options, [
    { label: 'A', text: 'Hà Nội' },
    { label: 'B', text: 'Thành phố Hồ Chí Minh' }
  ]);
  assert.equal(qs[0].official.kind, '');
});

test('dom: live step-practice page fallback and current question from progress button', () => {
  const dom = liveDom(`
    <div azt-track-service="take-training-1">
      <button type="button">Câu 1/5</button>
      <app-question-content-box>Câu 1: Kết quả của 7 × 6?</app-question-content-box>
      <div class="list-answer">
        <div class="item-answer"><button type="button">A</button><span>40</span></div>
        <div class="item-answer"><button type="button">B</button><span>42</span></div>
      </div>
      <button type="button">Kiểm tra</button>
    </div>`, 'https://azota.vn/test/take/step-1');
  freshEnv({ document: dom.window.document, location: dom.window.location, window: dom.window });
  const qs = ai.extractQuestions(dom.window.document);
  assert.equal(qs.length, 1);
  assert.equal(qs[0].type, 'mc');
  assert.equal(qs[0].q, 'Kết quả của 7 × 6?');
  assert.deepEqual(qs[0].options, [{ label: 'A', text: '40' }, { label: 'B', text: '42' }]);
  assert.ok(qs[0].el.contains(dom.window.document.querySelector('.list-answer')) ||
    dom.window.document.querySelector('.list-answer').contains(qs[0].el), 'fallback block wraps the question');
  assert.equal(ai.findCurrentBlock(dom.window.document, dom.window), qs[0].el);
});

test('dom: findCurrentBlock on live practice picks the block matching "Câu X/Y"', () => {
  const dom = liveDom(`
    <button type="button">Câu 2/3</button>
    <app-question-for-student-at-step-page data-sticky-question-id="S1">
      <app-question-content-box>Câu 1: Một cộng một?</app-question-content-box>
      <div class="list-answer"><div class="item-answer"><button>A</button><span>1</span></div><div class="item-answer"><button>B</button><span>2</span></div></div>
    </app-question-for-student-at-step-page>
    <app-question-for-student-at-step-page data-sticky-question-id="S2">
      <app-question-content-box>Câu 2: Hai cộng hai?</app-question-content-box>
      <div class="list-answer"><div class="item-answer"><button>A</button><span>3</span></div><div class="item-answer"><button>B</button><span>4</span></div></div>
    </app-question-for-student-at-step-page>
    <app-question-for-student-at-step-page data-sticky-question-id="S3">
      <app-question-content-box>Câu 3: Ba cộng ba?</app-question-content-box>
      <div class="list-answer"><div class="item-answer"><button>A</button><span>5</span></div><div class="item-answer"><button>B</button><span>6</span></div></div>
    </app-question-for-student-at-step-page>`, 'https://azota.vn/test/take/step-2');
  const doc = dom.window.document;
  freshEnv({ document: doc, location: dom.window.location, window: dom.window });
  const blocks = Array.from(doc.querySelectorAll('app-question-for-student-at-step-page'));
  // Viewport says block 1 is closest to the centre, but progress button says "Câu 2/3".
  blocks[0].setAttribute('data-sticky-question-id', '2'); // database IDs are not question numbers
  blocks.forEach((b, i) => { b.getBoundingClientRect = () => ({ top: i === 0 ? 100 : -3000, bottom: i === 0 ? 700 : -2000 }); });
  assert.equal(ai.findCurrentBlock(doc, dom.window), blocks[1]);
});

test('analyzeQuestion: live question (no official) uses bank-first then AI fallback', async () => {
  const dom = liveDom(LIVE_HTML);
  const doc = dom.window.document;
  const env = freshEnv({ document: doc, location: dom.window.location, fetch: scriptedFetch([]) });
  const q = ai.extractQuestions(doc)[0];

  const api = bankApi([{ type: 'mc', q: 'Tính giá trị của biểu thức 2 + 2?', opts: ['3', '4'], a: [1] }]);
  const bank = await ai.analyzeQuestion(q, { provider: 'groq', apiKey: '', maxRetries: 0 }, { azaApi: api });
  assert.equal(bank.source, 'bank');
  assert.equal(bank.answerText, 'B. 4');
  assert.equal(bank.comparison.status, 'unknown');
  assert.equal(env.fetch.calls.length, 0);

  env.fetch = scriptedFetch([openAIResponse('{"answer":"B","confidence":0.9,"explanation":"2+2=4"}')]);
  const res = await ai.analyzeQuestion(q, { provider: 'groq', apiKey: 'gsk_test_live', model:CFG.model, maxRetries: 0, sendImages: false }, {});
  assert.equal(res.source, 'ai');
  assert.equal(res.answerText, 'B. 4');
  assert.equal(res.comparison.status, 'unknown');
  assert.equal(env.fetch.calls.length, 1);
  const reviewed = await ai.analyzeQuestion({ ...q, official: { kind: 'mc', letters: ['B'] } }, CFG);
  assert.equal(reviewed.comparison.status, 'match');
  assert.equal(env.fetch.calls.length, 1);
});

test('live: skip loading screens and exclude account details around a single question', () => {
  const dom = liveDom('<app-root><header>Thông tin tài khoản</header><main>Đang tải...</main></app-root>');
  const doc = dom.window.document;
  freshEnv({ document: doc, location: dom.window.location });
  assert.deepEqual(ai.extractQuestions(doc), []);
  doc.querySelector('main').innerHTML = `<span>Câu 7</span><p>Chọn tên</p>
    <div class="item-answer"><button>A</button>An</div>
    <div class="item-answer"><button>B</button>Bình</div>`;
  const [q] = ai.extractQuestions(doc);
  assert.equal(q.q, 'Chọn tên');
  assert.deepEqual(q.options.map(o => o.text), ['An', 'Bình']);
  assert.equal(q.index, 6);
});

test('live: a recognized wrapper with a loading message is not a short answer', () => {
  const dom = liveDom(`<app-question-for-student-at-step-page>Đang tải...</app-question-for-student-at-step-page>
    <app-question-for-student-at-step-page><app-question-content-box>Đang tải…</app-question-content-box><input></app-question-for-student-at-step-page>`);
  assert.deepEqual(ai.extractQuestions(dom.window.document).map(q => q.q), []);
});

test('live: an old review subtree cannot supply questions or comparisons', () => {
  const dom = liveDom(`<section hidden><app-question-for-student-at-review-page>
    <app-question-content-box>Câu cũ</app-question-content-box><div class="keyText">Đáp án đúng: 7</div>
    </app-question-for-student-at-review-page></section>${LIVE_HTML}`);
  const doc = dom.window.document;
  assert.deepEqual(ai.extractQuestions(doc).map(q => q.id), ['L1', 'L2', 'L3']);
  doc.querySelector('section').hidden = false;
  assert.equal(ai.findCurrentBlock(doc).getAttribute('data-sticky-question-id'), 'L1');
  assert.equal(ai.extractQuestions(doc)[0].official.kind, '');
});

test('live: wait for step content when progress changes before the DOM', () => {
  const dom = liveDom('<button>Câu 4/8</button>' + LIVE_HTML);
  const doc = dom.window.document;
  assert.equal(ai.findCurrentBlock(doc), null);
  doc.querySelectorAll('app-question-for-student-at-full-test').forEach((e,i) => { if (i) e.remove(); });
  assert.equal(ai.findCurrentBlock(doc), null);
  assert.equal(ai.extractQuestions(doc).length, 0);
});

test('live: bank result and explanation use displayed letters even if B comes before A', async () => {
  const dom = liveDom(LIVE_HTML.replace('>A</button>', '>X</button>').replace('>B</button>', '>A</button>').replace('>X</button>', '>B</button>'));
  const env = freshEnv({ fetch: scriptedFetch([openAIResponse('{"explanation":"Kiểm tra"}')]) });
  const [q] = ai.extractQuestions(dom.window.document);
  const api = bankApi([{ type: 'mc', q: q.q, opts: ['3','4'], a: [1] }]);
  const r = await ai.analyzeQuestion(q, CFG, { azaApi: api, explainBank: true });
  assert.equal(r.answerText, 'A. 4');
  const prompt = JSON.parse(env.fetch.calls[0].body).messages[1].content;
  assert.match(prompt, /ngân hàng: A\. 4/);
  assert.doesNotMatch(prompt, /Đáp án chính thức trên trang/);
});

test('live: shuffled options and nested true/false controls follow page order', async () => {
  const dom = liveDom(LIVE_HTML.replaceAll('<button type="button">Đúng</button><button type="button">Sai</button>',
    '<div><button>Đúng</button><button>Sai</button></div>'));
  freshEnv({ document: dom.window.document, location: dom.window.location });
  const [mc, tf] = ai.extractQuestions(dom.window.document);
  const r = await ai.analyzeQuestion(mc, CFG, { azaApi: bankApi([{ type: 'mc', q: mc.q, opts: ['4', '3'], a: [0] }]) });
  assert.equal(r.answerText, 'B. 4');
  assert.equal(tf.type, 'tf');
  const t = await ai.analyzeQuestion(tf, CFG, { azaApi: bankApi([{ type: 'tf', q: tf.q, st: [
    { t: 'Mặt Trăng tự phát sáng', v: false }, { t: 'Trái Đất quay quanh Mặt Trời', v: true }
  ] }]) });
  assert.deepEqual(t.answer, { a: true, b: false });
});

/* ------------------------------------------------------------------ */
/* High-level analysis                                                 */
/* ------------------------------------------------------------------ */

const DOM = reviewDom();

function domEnv() {
  // window intentionally omitted: jsdom Image cannot load remote URLs offline, and
  // AI analysis tests should not wait for image fetch timeouts.
  return freshEnv({ document: DOM.window.document, location: DOM.window.location });
}

function qFromDom(index = 0) {
  const doc = DOM.window.document;
  const blocks = ai.findReviewBlocks(doc);
  return ai.extractQuestion(blocks[index], index);
}

function bankApi(items, score = 0.96) {
  return {
    rank: () => items.map((_, i) => ({ i, c: score })),
    decide: (rk) => rk.map((r) => r.i),
    getBK: () => items
  };
}

test('strict bank: a similar but different stem falls back to AI', async () => {
  const env = domEnv();
  env.fetch = scriptedFetch([openAIResponse('{"answer":"B"}')]);
  const q = ai.extractQuestions(liveDom(LIVE_HTML).window.document)[0];
  const api = bankApi([{ type:'mc', q:'Tính giá trị của biểu thức 2 + 3 bằng bao nhiêu?', opts:['3','4'], a:[0] }], 0.95);
  const r = await ai.analyzeQuestion(q, {provider:'groq',apiKey:'k',model:'m',maxRetries:0},{azaApi:api});
  assert.equal(r.source, 'ai');
  assert.equal(env.fetch.calls.length, 1);
});

test('strict bank: a near-exact stem still uses the bank', async () => {
  const q = ai.extractQuestions(liveDom(LIVE_HTML).window.document)[0];
  const api = bankApi([{ type:'mc', q:q.q, opts:['3','4'], a:[1] }], 0.99);
  assert.equal((await ai.analyzeQuestion(q, {provider:'groq',apiKey:'k',model:'m',maxRetries:0},{azaApi:api})).source, 'bank');
});

test('scan cache: repeated extraction reuses the result until the DOM changes', async () => {
  const dom = liveDom(LIVE_HTML);
  freshEnv({document:dom.window.document, location:dom.window.location, window:dom.window});
  const a = ai.extractCurrentLive(dom.window.document, dom.window);
  const b = ai.extractCurrentLive(dom.window.document, dom.window);
  assert.equal(a, b);
  assert.equal(I.scanStats().cached, 1);
  assert.equal(I.scanStats().queries, 1);
  dom.window.document.querySelector('app-question-content-box').textContent = 'Câu 1: Tính 9 nhân 9?';
  ai.invalidateScan();
  const c = ai.extractCurrentLive(dom.window.document, dom.window);
  assert.notEqual(c, a);
  assert.equal(I.scanStats().queries, 2);
});

test('analyzeQuestion: bank-first returns bank answer without calling AI', async () => {
  const env = domEnv();
  env.fetch = scriptedFetch([openAIResponse('{"answer":"B"}')]);
  const q = qFromDom(0);
  const api = bankApi([{ type: 'mc', q: 'Tính giá trị của 2+2 bằng bao nhiêu?', opts: ['3', '4', '5'], a: [1] }]);
  const r = await ai.analyzeQuestion(q, { provider: 'groq', apiKey: '', maxRetries: 0 }, { azaApi: api });
  assert.equal(r.source, 'bank');
  assert.equal(r.answerText, 'B. 4');
  assert.equal(r.comparison.status, 'match');
  assert.equal(env.fetch.calls.length, 0, 'AI must not be called when bank matches');
});

test('analyzeQuestion: bank match with explainBank calls AI for explanation', async () => {
  const env = domEnv();
  env.fetch = scriptedFetch([openAIResponse('{"answer":"B","explanation":"Vì 2+2=4.","steps":["Cộng hai số"],"confidence":0.95}')]);
  const q = qFromDom(0);
  const api = bankApi([{ type: 'mc', q: 'Tính giá trị của 2+2 bằng bao nhiêu?', opts: ['3', '4', '5'], a: [1] }]);
  const r = await ai.analyzeQuestion(q, { ...CFG, cacheTtlDays: 7 }, { azaApi: api, explainBank: true });
  assert.equal(r.source, 'bank+ai');
  assert.equal(r.answerText, 'B. 4');
  assert.equal(r.explanation, 'Vì 2+2=4.');
  assert.equal(r.provider, 'groq');
  assert.equal(env.fetch.calls.length, 1);
  const body = JSON.parse(env.fetch.calls[0].init.body);
  assert.match(body.messages[1].content, /Đáp án chính thức trên trang: B\. 4/);
});

test('analyzeQuestion: bank match, no key + explainBank -> warns without throwing', async () => {
  const env = freshEnv();
  env.fetch = scriptedFetch([openAIResponse('{}')]);
  const q = qFromDom(0);
  const api = bankApi([{ type: 'mc', q: 'Tính giá trị của 2+2 bằng bao nhiêu?', opts: ['3', '4', '5'], a: [1] }]);
  const r = await ai.analyzeQuestion(q, { provider: 'groq', apiKey: '', maxRetries: 0 }, { azaApi: api, explainBank: true });
  assert.equal(r.source, 'bank');
  assert.match(r.warning, /Nhập API Key/);
  assert.equal(env.fetch.calls.length, 0);
});

test('analyzeQuestion: falls back to AI, normalizes JSON, caches second call', async () => {
  const env = domEnv();
  env.fetch = scriptedFetch([openAIResponse(JSON.stringify({
    answer: 'B',
    confidence: 0.92,
    explanation: '2 + 2 = 4 nên chọn B.',
    steps: ['Thực hiện phép cộng', 'Đối chiếu đáp án'],
    notes: 'Kiểm tra lại nếu đề đổi số.'
  }), { total: 321 })]);
  const q = qFromDom(0);
  const api = bankApi([], 0.2);
  const cfg = { ...CFG, maxRetries: 0 };
  const r = await ai.analyzeQuestion(q, cfg, { azaApi: api });
  assert.equal(r.source, 'ai');
  assert.deepEqual(r.answer, [1]);
  assert.equal(r.answerText, 'B. 4');
  assert.equal(r.explanation, '2 + 2 = 4 nên chọn B.');
  assert.deepEqual(r.steps, ['Thực hiện phép cộng', 'Đối chiếu đáp án']);
  assert.equal(r.confidence, 0.92);
  assert.equal(r.comparison.status, 'match');
  assert.equal(r.cached, false);
  assert.equal(r.usage.totalTokens, 321);
  assert.equal(env.fetch.calls.length, 1);
  const prompt = JSON.parse(env.fetch.calls[0].init.body).messages[1].content;
  assert.match(prompt, /Tính giá trị/);
  assert.match(prompt, /B\. 4/);
  assert.match(prompt, /Loại câu hỏi: trắc nghiệm/);

  // Second call: served from cache, no new fetch.
  env.fetch = async () => { throw new Error('fetch should not be called again'); };
  const r2 = await ai.analyzeQuestion(q, cfg, { azaApi: api });
  assert.equal(r2.cached, true);
  assert.equal(r2.source, 'ai');
  assert.equal(r2.explanation, '2 + 2 = 4 nên chọn B.');
  assert.equal(r2.id, 'q1');
  assert.deepEqual(r2.options, q.options);
  assert.equal(ai.quota.summary(I.normalizeConfig(cfg), 'groq').used, 1, 'cache hit saves quota');
});

test('patch: a known mismatch cannot be reused from either live or review cache', async () => {
  const env = freshEnv({fetch:scriptedFetch(['A','A','B'].map(answer => openAIResponse(JSON.stringify({answer}))))});
  const [live] = ai.extractQuestions(liveDom(LIVE_HTML).window.document);
  live.q = 'Câu thử cache đối chiếu 2+2';
  const review = {...live,live:false,official:{kind:'mc',letters:['B']}};
  await ai.analyzeQuestion(live,CFG);
  assert.equal((await ai.analyzeQuestion(review,CFG)).comparison.status,'mismatch');
  assert.equal(ai.cache.stats().entries,0);
  assert.equal((await ai.analyzeQuestion(review,CFG)).comparison.status,'mismatch');
  assert.equal(ai.cache.stats().entries,0);
  assert.equal((await ai.analyzeQuestion(live,CFG,{fast:true})).answerText,'B. 4');
  assert.equal(env.fetch.calls.length,3);
});

test('analyzeQuestion: AI answer mismatch with official is flagged; bad JSON warns', async () => {
  const env = domEnv();
  const q = qFromDom(0);
  const api = bankApi([], 0.1);

  env.fetch = scriptedFetch([openAIResponse('{"answer":"C","confidence":0.8,"explanation":"Sai"}')]);
  const r = await ai.analyzeQuestion(q, { ...CFG, maxRetries: 0 }, { azaApi: api });
  assert.equal(r.comparison.status, 'mismatch');
  assert.equal(r.answerText, 'C. 5');

  env.fetch = scriptedFetch([openAIResponse('Sorry, I cannot help with that.')]);
  const r2 = await ai.analyzeQuestion({ ...q, id: 'q-raw', q: q.q + ' (câu khác)' }, { ...CFG, maxRetries: 0 }, { azaApi: api, forceAI: true });
  assert.equal(r2.source, 'ai');
  assert.equal(r2.answerText, '');
  assert.match(r2.warning, /không trả về JSON/i);
  assert.equal(r2.raw, 'Sorry, I cannot help with that.');
});

test('analyzeQuestion: TF and SA through AI', async () => {
  const env = domEnv();
  const api = bankApi([], 0);

  env.fetch = scriptedFetch([openAIResponse('{"statementAnswers":[{"label":"a","value":true},{"label":"b","value":false}],"confidence":0.9,"explanation":"Trái Đất quay quanh Mặt Trời; Mặt Trăng phản xạ ánh sáng."}')]);
  const rTf = await ai.analyzeQuestion(qFromDom(1), { ...CFG, maxRetries: 0 }, { azaApi: api });
  assert.equal(rTf.type, 'tf');
  assert.equal(rTf.comparison.status, 'match');
  assert.deepEqual(rTf.answer, { a: true, b: false });

  env.fetch = scriptedFetch([openAIResponse('{"answer":"42","confidence":0.99,"explanation":"7 × 6 = 42"}')]);
  const rSa = await ai.analyzeQuestion(qFromDom(2), { ...CFG, maxRetries: 0 }, { azaApi: api });
  assert.equal(rSa.type, 'sa');
  assert.equal(rSa.answerText, '42');
  assert.equal(rSa.comparison.status, 'match');
});

test('analyzeQuestion: images are collected as data for vision models', async () => {
  const env = domEnv();
  // Force image conversion to use the short data: URL path directly.
  const dom = new JSDOM(`<!doctype html><body><app-question-for-student-at-review-page data-sticky-question-id="qi">
    <app-question-content-box>Câu 1: Hình vẽ bên có mấy góc?</app-question-content-box>
    <img src="data:image/png;base64,iVBORw0KGgo=" alt="hinh" width="200" height="200">
  </app-question-for-student-at-review-page></body>`, { url: 'https://azota.vn/test/answer-test/x' });
  env.document = dom.window.document;
  env.window = dom.window;
  const q = ai.extractQuestions(dom.window.document)[0];
  assert.equal(q.images.length, 1);
  const imgs = await ai.collectImageData(q, 2);
  assert.equal(imgs.length, 1);
  assert.equal(imgs[0].mimeType, 'image/png');
  assert.equal(imgs[0].base64, 'iVBORw0KGgo=');

  env.fetch = scriptedFetch([openAIResponse('{"answer":"4","confidence":0.7,"explanation":"Có 4 góc."}')]);
  const r = await ai.analyzeQuestion(q, { ...CFG, maxRetries: 0 }, { azaApi: bankApi([], 0) });
  assert.equal(r.images, 1);
  const body = JSON.parse(env.fetch.calls[0].init.body);
  const userContent = body.messages[1].content;
  assert.ok(Array.isArray(userContent));
  assert.equal(userContent[1].image_url.url, 'data:image/png;base64,iVBORw0KGgo=');
});

test('analyzeQuestion: forceAI bypasses bank even when matched', async () => {
  const env = domEnv();
  env.fetch = scriptedFetch([openAIResponse('{"answer":"B","confidence":0.5,"explanation":"AI"}')]);
  const q = qFromDom(0);
  const api = bankApi([{ type: 'mc', q: 'Tính giá trị của 2+2 bằng bao nhiêu?', opts: ['3', '4', '5'], a: [1] }]);
  const r = await ai.analyzeQuestion(q, { ...CFG, maxRetries: 0 }, { azaApi: api, forceAI: true });
  assert.equal(r.source, 'ai');
});

test('analyzeAll: sequential with progress, stops on QUOTA', async () => {
  const env = domEnv();
  const qs = ai.extractQuestions(DOM.window.document);
  let progress = [];
  env.fetch = scriptedFetch([
    openAIResponse('{"answer":"B","confidence":0.9,"explanation":"a"}'),
    openAIResponse('{"answer":"42","confidence":0.9,"explanation":"b"}')
  ]);
  const cfg = { ...CFG, maxRetries: 0, limits: { ...ai.DEFAULT_LIMITS, groq: 2 } };
  const out = await ai.analyzeAll(qs, cfg, {
    azaApi: bankApi([], 0),
    delayMs: 0,
    onProgress: (p) => progress.push(p.index),
    onResult: () => {}
  });
  assert.equal(out.length, 3, 'stops as soon as quota is exhausted');
  assert.deepEqual(progress, [0, 1, 2]);
  assert.equal(out[0].source, 'ai');
  assert.equal(out[1].source, 'ai');
  assert.equal(out[2].source, 'error');
  assert.equal(out[2].code, 'QUOTA');
  assert.equal(env.fetch.calls.length, 2, 'quota stops further requests');
});

test('analyzeAll: abort stops loop', async () => {
  const env = freshEnv();
  const qs = [0, 1, 2].map((i) => ({ id: 'q' + i, index: i, type: 'sa', q: 'Câu ' + i, options: [], statements: [], official: { kind: '', raw: '' }, images: [] }));
  const ac = new AbortController();
  env.fetch = scriptedFetch([openAIResponse('{"answer":"x","explanation":"y"}')]);
  const out = await ai.analyzeAll(qs, { ...CFG, maxRetries: 0 }, {
    azaApi: bankApi([], 0), delayMs: 0, signal: ac.signal,
    onResult: () => ac.abort()
  });
  assert.equal(out.length, 1);
});

test('prompt: buildQuestionPrompt embeds type, options, statements, official', () => {
  const mc = ai.buildQuestionPrompt(qFromDom(0), { knownAnswer: 'B. 4' });
  assert.equal(mc[0].role, 'system');
  assert.match(mc[0].content, /JSON/);
  assert.match(mc[1].content, /A\. 3/);
  assert.match(mc[1].content, /B\. 4/);
  assert.match(mc[1].content, /Đáp án chính thức trên trang: B\. 4/);
  const tf = ai.buildQuestionPrompt(qFromDom(1), {});
  assert.match(tf[1].content, /Loại câu hỏi: đúng\/sai/);
  assert.match(tf[1].content, /a\. Trái Đất quay quanh Mặt Trời/);
  const sa = ai.buildQuestionPrompt(qFromDom(2), {});
  assert.match(sa[1].content, /Loại câu hỏi: trả lời ngắn/);
});

test('no API key hardcoded anywhere in module source', async () => {
  const { readFileSync } = await import('node:fs');
  for (const rel of ['../azota-modules/ai-core.js', '../azota-modules/ai-ui.js', '../azota-assistant-v5.js']) {
    let text;
    try { text = readFileSync(new URL(rel, import.meta.url), 'utf8'); } catch (e) { continue; }
    assert.equal(/gsk_[A-Za-z0-9]{20,}|sk-or-v1-[A-Za-z0-9]{20,}|sk-proj-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}/.test(text), false, `${rel} must not contain a real-looking API key`);
  }
});
