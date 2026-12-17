import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { jsonResponse, openAIResponse } from './helpers.mjs';

const BUNDLE = readFileSync(new URL('../azota-assistant-v5.js', import.meta.url), 'utf8');
const V4 = readFileSync(new URL('../legacy-v3/v3-new.js', import.meta.url), 'utf8').replace(/^\uFEFF/, '');
const V4_SHA256 = '9fc9c16bbd6f5b75d69a7362264bbd327288c5c4fec186bb942f504d5477dcd2';
const BRANDED_DISPLAY = `  // PUBLIC DISPLAY MODULE
  if (!window.__AZA_PUBLIC_DISPLAY__) {
    const displayScript = document.createElement('script');
    displayScript.src = 'https://cdn.jsdelivr.net/gh/QuozzThien/toolbuffban@main/azota-modules/display.js';
    displayScript.onerror = () => console.warn('[AZA] Display load failed');
    document.head.appendChild(displayScript);
  }

`;
const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 5000, label = 'condition') {
  const start = Date.now();
  for (;;) {
    let v;
    try { v = await fn(); } catch (e) { v = false; }
    if (v) return v;
    if (Date.now() - start > timeout) throw new Error('waitFor timeout: ' + label);
    await sleep(20);
  }
}

function makeDom({ url, html, fetchMock }) {
  const vc = new VirtualConsole();
  // jsdom lacks canvas 2d (V4 splash rain) and alert; both are irrelevant here.
  vc.on('jsdomError', () => {});
  const dom = new JSDOM(html, { url, runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  if (fetchMock) w.fetch = fetchMock;
  // jsdom does not expose TextEncoder/TextDecoder or SubtleCrypto; modern browsers do.
  if (!w.TextEncoder) w.TextEncoder = TextEncoder;
  if (!w.TextDecoder) w.TextDecoder = TextDecoder;
  try { Object.defineProperty(w, 'crypto', { value: webcrypto, configurable: true }); } catch (e) {}
  return dom;
}

function runBundle(dom, code = BUNDLE) {
  const s = dom.window.document.createElement('script');
  s.textContent = code;
  dom.window.document.body.appendChild(s);
  s.remove();
}

function buttonByText(scope, text) {
  return Array.from(scope.querySelectorAll('button')).find((b) => b.textContent.includes(text));
}

function visibleCards(root) {
  return Array.from(root.querySelectorAll('.aza-ai-card')).filter((c) => !c.closest('[hidden]'));
}

function activePane(root) {
  return root.querySelector('.aza-ai-body > div:not([hidden])');
}

const REVIEW_HTML = `<!doctype html><html><head><title>Azota review</title></head><body>
  <app-question-for-student-at-review-page data-sticky-question-id="q1">
    <app-question-content-box>Câu 1: Tính giá trị của biểu thức 2 + 2 bằng bao nhiêu?</app-question-content-box>
    <div class="answers">
      <div class="answer"><span class="answer-label">A</span><azt-dynamic-hook>3</azt-dynamic-hook></div>
      <div class="answer"><span class="answer-label">B</span><azt-dynamic-hook>4</azt-dynamic-hook></div>
    </div>
    <div class="keyText">Đáp án đúng: B</div>
  </app-question-for-student-at-review-page>
  <app-question-for-student-at-review-page data-sticky-question-id="q2">
    <app-question-content-box>Câu 2: Kết quả của phép nhân 7 × 6 là bao nhiêu?</app-question-content-box>
    <div class="keyText">Đáp án được chấp nhận: 42</div>
  </app-question-for-student-at-review-page>
</body></html>`;

test('bundle: removing Auto AI hooks restores exact V4, bookmarklet targets the v5 release tag', () => {
  const v4Hash = createHash('sha256').update(V4.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
  assert.equal(v4Hash, V4_SHA256, 'legacy-v3/v3-new.js must stay untouched');
  const stripped = BUNDLE.replace(/\r\n/g, '\n').replace(/\/\* V5 hook \*\/[\s\S]*?\/\* end hook \*\//g, '');
  const v4Unbranded = V4.replace(/\r\n/g, '\n').replace(BRANDED_DISPLAY, '');
  assert.ok(stripped.includes(v4Unbranded), 'no edits beyond the V5 hooks and brand strip');
  assert.ok(BUNDLE.indexOf('AI CORE') < BUNDLE.indexOf('V4 CORE'));
  assert.ok(BUNDLE.indexOf('V4 CORE') < BUNDLE.indexOf('AI UI'));
  const bm = readFileSync(new URL('../bookmarklet-v5.txt', import.meta.url), 'utf8').trim();
  assert.match(bm, /^javascript:/);
  assert.ok(bm.includes(`https://cdn.jsdelivr.net/gh/QuozzThien/QUOZZ-V4@v${VERSION}/azota-assistant-v5.js`));
  assert.match(bm, /__AZA5_AI_UI__/);
});

test('integration: V4 intact + AI panel flow on a review page', async () => {
  const calls = [];
  const fetchMock = async (url, init) => {
    const u = String(url);
    calls.push({ url: u, method: (init && init.method) || 'GET', headers: (init && init.headers) || {}, body: init && init.body ? JSON.parse(init.body) : null });
    if (u.endsWith('/models')) {
      return jsonResponse({ data: [{ id: 'llama-3.3-70b-versatile' }, { id: 'mock-model-2' }] });
    }
    const messages = (init && init.body && JSON.parse(init.body).messages) || [];
    const userText = String((messages[1] && messages[1].content) || '');
    if (/^ping$/i.test(userText.trim())) return openAIResponse('pong', { total: 5 });
    if (/phép nhân 7 × 6/.test(userText)) {
      return openAIResponse(JSON.stringify({ answer: '42', confidence: 0.98, explanation: '7 × 6 = 42.', steps: ['Nhân 7 với 6'] }), { total: 200 });
    }
    if (/Đáp án chính thức trên trang/.test(userText)) {
      return openAIResponse(JSON.stringify({ answer: 'B', confidence: 0.95, explanation: '2 + 2 = 4 nên chọn B.', steps: ['Cộng 2 và 2'] }), { total: 150 });
    }
    return openAIResponse(JSON.stringify({ answer: 'B', confidence: 0.9, explanation: 'Mặc định.' }));
  };

  const dom = makeDom({ url: 'https://azota.vn/test/answer-test/abc', html: REVIEW_HTML, fetchMock });
  const w = dom.window;
  try {
    runBundle(dom);
    await waitFor(() => w.__AZA5_AI_UI__ && w.__AZA5_AI_UI__.state.cfg, 4000, 'AI UI init');

    // --- V4 intact ---
    assert.equal(w.__AZA4_LOADED__, true);
    const v4 = w.__AZA4__;
    for (const k of ['parseAny', 'loadBank', 'filterNew', 'exportBank', 'rank', 'decide', 'getBK', 'isPractice']) {
      assert.equal(typeof v4[k], 'function', 'V4 API ' + k);
    }
    const parsed = v4.parseAny('Câu 1: 2 + 2 bằng mấy?\nA. 3\nB. 4\nĐáp án đúng: B');
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].a[0], 1);
    const v4Ui = Array.from(w.document.querySelectorAll('.aza-ui')).find((e) => e.id !== 'aza-ai-root');
    assert.ok(v4Ui, 'V4 menu UI must still exist');
    assert.ok(w.document.querySelector('.aza-splash'), 'V4 intro must still show');

    // --- AI shell ---
    const ai = w.AZA_AI;
    assert.equal(ai.VERSION, VERSION);
    const root = w.document.getElementById('aza-ai-root');
    assert.ok(root);
    assert.ok(root.classList.contains('aza-ui'));
    assert.equal(root.style.visibility, 'hidden', 'AI UI hidden while V4 intro is visible');

    // End splash (user taps intro) -> AI FAB becomes visible.
    w.document.querySelector('.aza-splash').click();
    await waitFor(() => !w.document.querySelector('.aza-splash') && root.style.visibility === 'visible', 4000, 'splash ends');

    root.querySelector('.aza-ai-fab').click();
    const panel = root.querySelector('.aza-ai-panel');
    assert.equal(panel.hidden, false);
    assert.match(panel.textContent, /AZOTA\/\/AI V5/);
    assert.match(panel.textContent, /Chế độ ôn tập: 2 câu trên trang/);

    // --- No API key yet: AI fallback surfaces a clear error card ---
    buttonByText(root, 'Phân tích câu đang xem').click();
    await waitFor(() => visibleCards(root).some((c) => c.classList.contains('err')), 3000, 'no-key error card');
    assert.match(visibleCards(root).find((c) => c.classList.contains('err')).textContent, /Chưa nhập API Key cho Groq/);
    assert.equal(calls.length, 0, 'no network call without API key');

    // --- Settings tab ---
    buttonByText(root, 'Cấu hình').click();
    const keyIn = root.querySelector('input[type="password"]');
    assert.ok(keyIn, 'API key field');
    assert.equal(root.querySelectorAll('input.aza-ai-in').length >= 4, true);
    keyIn.value = 'gsk_test_ui_key_1234567890';
    root.querySelector('input[list="aza-ai-models"]').value = 'llama-3.3-70b-versatile';
    buttonByText(root, 'Lưu cấu hình').click();
    await waitFor(() => /Đã lưu cấu hình/.test(root.textContent), 3000, 'config saved');

    const rawStored = w.localStorage.getItem('aza_ai_cfg_v2');
    assert.ok(rawStored && !rawStored.includes('gsk_test_ui_key'), 'key must be encrypted at rest');
    assert.equal(JSON.parse(rawStored).v, 2, 'WebCrypto available -> AES-GCM blob');
    const savedCfg = await ai.getConfig();
    assert.equal(savedCfg.apiKey, 'gsk_test_ui_key_1234567890');
    assert.match(panel.textContent, /AI: Groq · llama-3\.3-70b-versatile · quota 0\/1000/);

    // Test connection button
    buttonByText(root, 'Kiểm tra kết nối').click();
    await waitFor(() => /Kết nối OK/.test(root.textContent), 4000, 'connection test');
    const connCall = calls.find((c) => c.url.includes('/chat/completions'));
    assert.ok(connCall);
    assert.equal(connCall.headers.Authorization, 'Bearer gsk_test_ui_key_1234567890');
    const connBody = connCall.body;
    assert.equal(connBody.model, 'llama-3.3-70b-versatile');
    assert.equal(connBody.messages[1].content, 'ping');
    assert.equal(ai.quota.summary(savedCfg, 'groq').used, 1);

    // Fetch models button
    buttonByText(root, 'Tải danh sách model').click();
    await waitFor(() => /Đã tải 2 model/.test(root.textContent), 4000, 'models loaded');
    assert.equal(root.querySelectorAll('#aza-ai-models option').length, 2);

    // --- Review tab: bank-first ---
    buttonByText(root, 'Phân tích').click();
    const loaded = v4.loadBank([{ type: 'mc', q: 'Tính giá trị của biểu thức 2 + 2 bằng bao nhiêu?', opts: ['3', '4'], a: ['B'] }]);
    assert.equal(loaded, 1);
    const callsBeforeBank = calls.length;
    buttonByText(root, 'Phân tích câu đang xem').click();
    await waitFor(() => {
      const c = visibleCards(root)[0];
      return c && !c.classList.contains('err') && /B\. 4/.test(c.textContent) && /Khớp đáp án trên trang/.test(c.textContent);
    }, 3000, 'bank result card');
    assert.equal(visibleCards(root).filter((c) => c.classList.contains('err')).length, 0, 'old error card replaced');
    let card = visibleCards(root)[0];
    assert.match(card.textContent, /NGÂN HÀNG/);
    assert.match(card.textContent, /Đáp án từ ngân hàng/);
    assert.equal(calls.length, callsBeforeBank, 'bank match must not call AI');

    // Explain with AI button on bank card
    const explainBtn = buttonByText(card, 'Giải thích bằng AI');
    assert.ok(explainBtn, 'explain button visible when key is configured');
    explainBtn.click();
    await waitFor(() => /NGÂN HÀNG \+ AI/.test(visibleCards(root)[0].textContent), 4000, 'bank+ai result');
    card = visibleCards(root)[0];
    assert.match(card.textContent, /2 \+ 2 = 4 nên chọn B/);
    assert.match(card.textContent, /Cộng 2 và 2/);
    assert.equal(calls.length, callsBeforeBank + 1);
    assert.match(JSON.stringify(calls[calls.length - 1].body), /Đáp án chính thức trên trang: B\. 4/);

    // --- Scan whole page: q1 bank, q2 AI fallback ---
    buttonByText(root, 'Quét toàn bộ trang').click();
    await waitFor(() => /Xong 2\/2 câu/.test(root.textContent), 6000, 'analyze all done');
    const cards = visibleCards(root);
    assert.equal(cards.length, 2);
    assert.match(cards[0].textContent, /NGÂN HÀNG/);
    assert.match(cards[0].textContent, /B\. 4/);
    assert.match(cards[1].textContent, /AI · 98%/);
    assert.match(cards[1].textContent, /42/);
    assert.match(cards[1].textContent, /7 × 6 = 42/);
    assert.match(cards[1].textContent, /Khớp đáp án trên trang/);
    assert.equal(calls.length, callsBeforeBank + 2, 'only q2 needed an AI call');
    assert.match(JSON.stringify(calls[calls.length - 1].body), /phép nhân 7 × 6/);
    assert.match(root.textContent, /AI: Groq · llama-3\.3-70b-versatile · quota 3\/1000/, 'connection test + explain + q2 answer');

    // --- Cache tab ---
    buttonByText(root, 'Cache').click();
    await waitFor(() => /2 mục ·/.test(activePane(root).textContent), 2000, 'cache stats');
    buttonByText(root, 'Xoá cache').click();
    await waitFor(() => /Đã xoá cache AI/.test(root.textContent) && /0 mục ·/.test(activePane(root).textContent), 2000, 'cache cleared');

    // --- Closing panel ---
    root.querySelector('.aza-ai-x').click();
    assert.equal(panel.hidden, true);
    assert.equal(w.__AZA5_AI_UI__.state.open, false);

    // --- Bookmark clicked again: no duplicate UI, V4 stays single, AI toggles ---
    const uiCount = w.document.querySelectorAll('.aza-ui').length;
    runBundle(dom);
    await sleep(50);
    assert.equal(w.document.querySelectorAll('#aza-ai-root').length, 1, 'AI root must not be duplicated');
    assert.equal(w.document.querySelectorAll('.aza-ui').length, uiCount, 'V4 UI must not be duplicated');
    assert.equal(w.__AZA4_LOADED__, true);
    assert.equal(w.__AZA5_AI_UI__.state.open, true, 'second bookmark click toggles AI panel');
    assert.equal(v4Ui.classList.contains('open'), false, 'V4 menu still responds to the aza-menu event (closed by second click)');
    assert.equal(w.document.getElementById('aza-ai-root').style.visibility, 'visible', 'no splash while V4 menu is open');
  } finally {
    dom.window.close();
  }
});

test('guard: bundle does nothing on non-azota.vn hosts', async () => {
  const dom = makeDom({ url: 'https://example.com/test/answer-test/x', html: '<!doctype html><html><body></body></html>' });
  const w = dom.window;
  try {
    runBundle(dom);
    await sleep(30);
    assert.equal(w.__AZA4_LOADED__, undefined);
    assert.equal(w.__AZA4__, undefined);
    assert.equal(w.__AZA5_AI_UI__, undefined);
    assert.equal(w.document.getElementById('aza-ai-root'), null);
  } finally {
    dom.window.close();
  }
});

test('live test page: AI suggests answers without clicking or filling anything on the page', async () => {
  const LIVE_HTML = `<!doctype html><html><body>
    <app-question-for-student-at-full-test data-sticky-question-id="L1">
      <app-question-content-box>Câu 1: Tính giá trị của biểu thức 2 + 2?</app-question-content-box>
      <app-question-answer-view-for-student-at-full-test>
        <div class="list-answer">
          <div class="item-answer"><button type="button" class="opt-a">A</button><span>3</span></div>
          <div class="item-answer"><button type="button" class="opt-b">B</button><span>4</span></div>
        </div>
      </app-question-answer-view-for-student-at-full-test>
    </app-question-for-student-at-full-test>
    <app-question-for-student-at-full-test data-sticky-question-id="L2">
      <app-question-content-box>Câu 2: Kết quả của phép nhân 7 × 6 là bao nhiêu?</app-question-content-box>
      <app-question-answer-view-for-student-at-full-test><input type="text" class="sa-input"></app-question-answer-view-for-student-at-full-test>
    </app-question-for-student-at-full-test>
  </body></html>`;
  let pageClicks = 0;
  const calls = [];
  const fetchMock = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : {};
    calls.push({ url: String(url), body });
    const userText = String((body.messages && body.messages[1] && body.messages[1].content) || '');
    if (/phép nhân 7 × 6/.test(userText)) {
      return openAIResponse(JSON.stringify({ answer: '42', confidence: 0.97, explanation: '7 × 6 = 42.', steps: ['Nhân 7 với 6'] }), { total: 120 });
    }
    if (/biểu thức 2 \+ 2/.test(userText)) {
      return openAIResponse(JSON.stringify({ answer: 'B', confidence: 0.91, explanation: '2 + 2 = 4 nên chọn B.', steps: ['Cộng 2 và 2'] }), { total: 110 });
    }
    return openAIResponse(JSON.stringify({ answer: 'B', confidence: 0.5, explanation: 'Mặc định.' }));
  };

  const dom = makeDom({ url: 'https://azota.vn/test/take/abc', html: LIVE_HTML, fetchMock });
  const w = dom.window;
  try {
    w.document.querySelectorAll('.opt-a,.opt-b,.sa-input').forEach((el) => {
      el.addEventListener('click', () => { pageClicks++; });
      el.addEventListener('input', () => { pageClicks++; });
    });
    runBundle(dom);
    await waitFor(() => w.__AZA5_AI_UI__ && w.__AZA5_AI_UI__.state.cfg, 4000, 'AI UI init');
    const root = w.document.getElementById('aza-ai-root');
    w.document.querySelector('.aza-splash').click();
    await waitFor(() => !w.document.querySelector('.aza-splash'), 4000, 'splash ends');

    root.querySelector('.aza-ai-fab').click();
    const panel = root.querySelector('.aza-ai-panel');
    assert.equal(panel.hidden, false);
    assert.match(panel.textContent, /Chế độ làm bài: 2 câu trên trang/);
    assert.match(panel.textContent, /không tự chọn hay nộp bài/);
    assert.ok(buttonByText(root, 'Phân tích câu đang xem'));
    assert.ok(buttonByText(root, 'Quét toàn bộ trang'));

    // Configure API key (encrypted) + state refresh.
    await w.AZA_AI.saveConfig({ provider: 'groq', model:'test-chat', apiKey: 'gsk_test_live_key_1234567890', sendImages: false, maxRetries: 0 });
    w.__AZA5_AI_UI__.state.cfg = await w.AZA_AI.getConfig();

    // Analyze current question: AI suggestion shown, page untouched.
    buttonByText(root, 'Phân tích câu đang xem').click();
    await waitFor(() => {
      const c = visibleCards(root)[0];
      return c && /AI · 91%/.test(c.textContent) && /B\. 4/.test(c.textContent);
    }, 4000, 'live AI card');
    let card = visibleCards(root)[0];
    assert.match(card.textContent, /Đáp án AI đề xuất/);
    assert.match(card.textContent, /2 \+ 2 = 4 nên chọn B/);
    assert.doesNotMatch(card.textContent, /Khớp đáp án trên trang|Khác đáp án trên trang/);
    assert.equal(pageClicks, 0, 'AI must never click options or type into inputs');
    assert.equal(calls.length, 1);

    // Scan whole page: Q1 AI, Q2 AI (short answer).
    buttonByText(root, 'Quét toàn bộ trang').click();
    await waitFor(() => /Xong 2\/2 câu/.test(root.textContent), 6000, 'live analyze all done');
    const cards = visibleCards(root);
    assert.equal(cards.length, 2);
    assert.match(cards[1].textContent, /AI · 97%/);
    assert.match(cards[1].textContent, /42/);
    assert.match(cards[1].textContent, /7 × 6 = 42/);
    assert.equal(pageClicks, 0, 'page still untouched after full scan');
    assert.equal(w.document.querySelector('.sa-input').value, '');
    assert.equal(w.document.querySelectorAll('.selected-answer').length, 0);
  } finally {
    dom.window.close();
  }
});

test('live: switching steps drops late answers and shows the actual step number', async () => {
  let resolveRequest;
  const dom = makeDom({
    url: 'https://azota.vn/test/take-training/abc',
    html: `<main><button>Câu 4/8</button><app-question-content-box>Tính 3 × 4</app-question-content-box>
      <input value="bài làm cá nhân"></main>`,
    fetchMock: async () => new Promise(resolve => { resolveRequest = resolve; })
  });
  const w = dom.window;
  try {
    runBundle(dom);
    await waitFor(() => w.__AZA5_AI_UI__?.state.cfg);
    const ui = w.__AZA5_AI_UI__;
    ui.state.cfg.apiKey = 'gsk_test_step';
    ui.state.cfg.model = 'test-chat';
    ui.open();
    const root = w.document.getElementById('aza-ai-root');
    buttonByText(root, 'Phân tích câu đang xem').click();
    await waitFor(() => resolveRequest);
    const previous = ui.state.abort.signal;
    w.document.querySelector('main button').textContent = 'Câu 5/8';
    w.document.querySelector('app-question-content-box').textContent = 'Tính 5 × 4';
    await waitFor(() => previous.aborted, 2000, 'observer invalidates previous step');
    resolveRequest(openAIResponse('{"answer":"12"}'));
    await new Promise(resolve => setImmediate(resolve));
    await waitFor(() => !ui.state.busy);
    assert.equal(visibleCards(root).length, 0);
    resolveRequest = null;
    buttonByText(root, 'Phân tích câu đang xem').click();
    await waitFor(() => resolveRequest);
    resolveRequest(openAIResponse('{"answer":"20"}'));
    await waitFor(() => !ui.state.busy);
    assert.equal(visibleCards(root)[0].querySelector('.aza-ai-no').textContent, 'Câu 5');
    assert.equal(w.document.querySelector('main input').value, 'bài làm cá nhân');
  } finally {
    w.close();
  }
});

test('auto next: closed panel checks bank before AI, ignores a late answer and shows one transparent toast', async () => {
  const requests = [];
  const dom = makeDom({
    url: 'https://azota.vn/test/take/abc',
    html: `<main><button>Câu 1/6</button><app-question-content-box>Câu 1: Đề đầu</app-question-content-box><input value="draft"></main>`,
    fetchMock: (url, init) => new Promise(resolve => requests.push({resolve, init}))
  });
  const w = dom.window, doc = w.document;
  function next(n, text) {
    doc.querySelector('main button').textContent = `Câu ${n}/6`;
    doc.querySelector('app-question-content-box').textContent = `Câu ${n}: ${text}`;
  }
  try {
    runBundle(dom);
    await waitFor(() => w.__AZA5_AI_UI__?.state.cfg);
    const ui = w.__AZA5_AI_UI__;
    Object.assign(ui.state.cfg, { apiKey: 'gsk_test_auto', model:'test-chat', autoExplainBank: true });
    w.__AZA4__.loadBank([{type:'sa', q:'Thủ đô nước Việt Nam là gì?', answers:['Hà Nội']}]);
    doc.querySelector('.aza-splash').click();
    await waitFor(() => !doc.querySelector('.aza-splash'));
    next(2, 'Thủ đô nước Việt Nam là gì?');
    const toast = await waitFor(() => doc.querySelector('.aza-ai-toast:not([hidden])'), 2000, 'bank toast');
    assert.match(toast.textContent, /Câu 2.*Hà Nội/s);
    assert.equal(w.getComputedStyle(toast).backgroundColor, 'rgba(0, 0, 0, 0)');
    assert.equal(w.getComputedStyle(toast).pointerEvents, 'none');
    assert.equal(requests.length, 0);
    next(3, 'Bảy nhân tám bằng bao nhiêu?');
    await waitFor(() => requests.length === 1);
    next(4, 'Sáu nhân năm bằng bao nhiêu?');
    await waitFor(() => requests.length === 2);
    assert.ok(requests[0].init.signal.aborted);
    requests[1].resolve(openAIResponse('{"answer":"30"}'));
    await waitFor(() => !toast.hidden && /Câu 4.*30/s.test(toast.textContent));
    requests[0].resolve(openAIResponse('{"answer":"56"}'));
    await new Promise(resolve => setImmediate(resolve));
    assert.doesNotMatch(toast.textContent, /56/);
    assert.equal(doc.querySelector('main input').value, 'draft');
    assert.equal(ui.state.open, false);
    assert.equal(doc.querySelectorAll('.aza-ai-toast').length, 1);
    ui.open();
    const root = doc.getElementById('aza-ai-root');
    buttonByText(root, 'Cấu hình').click();
    const toggle = [...root.querySelectorAll('label')].find(l => /Tự tra khi chuyển câu/.test(l.textContent));
    toggle.querySelector('input').click();
    buttonByText(root, 'Lưu cấu hình').click();
    await waitFor(() => /Đã lưu cấu hình/.test(root.textContent));
    assert.equal((await w.AZA_AI.getConfig()).autoNext, false);
    assert.ok(toast.hidden);
    ui.close();
    next(5, 'Mười cộng ba bằng bao nhiêu?');
    await sleep(750);
    assert.equal(requests.length, 2);
  } finally { w.close(); }
});

test('auto next: fast scrolling to a new question triggers one lookup, not one per scroll event', async t => {
  const prompts = [];
  const dom = makeDom({
    url: 'https://azota.vn/test/take/scroll',
    html: ['Một', 'Hai', 'Ba'].map((text,i) => `<app-question-for-student-at-full-test>
      <app-question-content-box>Câu ${i+1}: ${text}</app-question-content-box><input>
    </app-question-for-student-at-full-test>`).join(''),
    fetchMock: async (_, init) => { prompts.push(init.body); return openAIResponse('{"answer":"2"}'); }
  });
  const w = dom.window;
  let pos = 0;
  w.document.querySelectorAll('app-question-for-student-at-full-test').forEach((el, i) => {
    el.getBoundingClientRect = () => ({ top: (i-pos)*900 + 200, bottom: (i-pos)*900 + 550 });
  });
  try {
    runBundle(dom);
    await waitFor(() => w.__AZA5_AI_UI__?.state.cfg);
    w.__AZA5_AI_UI__.state.cfg.apiKey = 'gsk_test_scroll';
    w.__AZA5_AI_UI__.state.cfg.model = 'test-chat';
    w.document.querySelector('.aza-splash').click();
    await waitFor(() => !w.document.querySelector('.aza-splash'));
    pos = 1;
    const start = performance.now();
    for (let i=0; i<3; i++) w.dispatchEvent(new w.Event('scroll'));
    await waitFor(() => prompts.length, 2000, 'scroll lookup');
    const elapsed = Math.round(performance.now() - start);
    t.diagnostic('Scroll to mock request: ' + elapsed + ' ms');
    assert.ok(elapsed < 350, 'no stacked 140 + 300 ms waits');
    assert.match(prompts[0], /Hai/);
    w.dispatchEvent(new w.Event('scroll'));
    await sleep(750);
    assert.equal(prompts.length, 1);
    assert.match(w.document.querySelector('.aza-ai-toast').textContent, /Câu 2.*AI.*2/s);
  } finally { w.close(); }
});

test('shutdown: a single button and Esc close both menus without reloading', async t => {
  const p = await autoPage(t);
  const ui = p.w.__AZA5_AI_UI__;
  ui.open();
  const v4 = p.doc.querySelector('.aza-ui:not(.aza-ai-ui)');
  v4?.classList.add('open');
  const url = p.w.location.href;
  const stop = buttonByText(p.doc, 'Tắt tool');
  assert.ok(stop, 'shutdown button');
  stop.click();
  assert.equal(ui.state.open, false);
  assert.equal(v4?.classList.contains('open'), false);
  assert.equal(p.doc.querySelector('.aza-ai-toast').hidden, true);
  assert.equal(p.w.location.href, url);
  v4?.classList.add('open');
  p.w.dispatchEvent(new p.w.KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
  assert.equal(v4?.classList.contains('open'), false);
});

test('unbranded: no display module, brand headers or admin links', async t => {
  const dom = makeDom({url:'https://azota.vn/test/take/abc',html:'<main></main>'});
  const w = dom.window;
  t.after(() => w.close());
  runBundle(dom);
  assert.equal([...w.document.querySelectorAll('script[src]')].some(s => /toolbuffban/.test(s.src)), false);
  for (const token of ['toolbuffban','HTTP-Referer','X-Title','QUOZZ CONTROL','admin.html','demo.html']) {
    assert.equal(BUNDLE.includes(token), false, token);
  }
  const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(/admin\.html|demo\.html/.test(index), false);
});

test('auto lookup: resumes after STOP while the AI toggle stays on', async t => {
  const p = await autoPage(t);
  p.mode.click();
  p.doc.querySelector('app-question-content-box').textContent = 'Câu 2: Tính 5 nhân 5?';
  p.doc.querySelector('main button').textContent = 'Câu 2/8';
  p.w.dispatchEvent(new p.w.Event('aza-auto-finished'));
  await waitFor(() => p.calls.length >= 1 && !p.doc.querySelector('.aza-ai-toast').hidden, 2200, 'background lookup after STOP');
  assert.match(p.doc.querySelector('.aza-ai-toast').textContent, /Câu 2/);
});

test('auto lookup: does not duplicate requests while Auto is running', async t => {
  const p = await autoPage(t, {bank:[{type:'mc',q:autoStem,opts:['3','4'],a:[1]}]});
  p.start();
  await waitFor(() => p.actions.includes('Kiểm tra'), 2500);
  const before = p.calls.length;
  p.doc.querySelector('app-question-content-box').textContent = 'Câu 3: Tính 6 nhân 6?';
  await sleep(350);
  assert.equal(p.calls.length, before);
});

const autoStem = 'Tính giá trị của biểu thức 2 + 2 bằng bao nhiêu?';
const autoMC = `<app-question-content-box>Câu 1: ${autoStem}</app-question-content-box>
  <div class="item-answer"><button>B</button><span>4</span></div>
  <div class="item-answer"><button>A</button><span>3</span></div>`;

async function autoPage(t, { html = autoMC, locked = false, bank = [], accept = true,
  answer = {answer:'B'}, fetchMock, review = false, scroll = false } = {}) {
  const calls = [], clicks = [], actions = [];
  const dom = makeDom({
    url: 'https://azota.vn/vi/test/' + (review ? 'answer-test' : scroll ? 'take' : 'take-training') + '/abc',
    html: review ? REVIEW_HTML : scroll ? `<main>${html}<button class="btn-sm btn-primary">Nộp bài</button></main>` :
      `<main azt-track-service="take-training"><button>Câu 1/8</button><app-question-for-student-at-step-page>${html}</app-question-for-student-at-step-page><button class="btn-primary">Kiểm tra</button></main>`,
    fetchMock: async (_, init) => {
      calls.push(init);
      return fetchMock ? fetchMock(init) : openAIResponse(JSON.stringify(answer));
    }
  });
  const w = dom.window, doc = w.document;
  t.after(() => w.close());
  w.localStorage.setItem('apa_bank', JSON.stringify(bank));
  w.localStorage.setItem('apa_on', 'false');
  w.localStorage.setItem('apa_autostart','false');
  w.localStorage.setItem('apa_speed',JSON.stringify({mult:6}));
  const visible = () => ({width:120,height:36,top:180,bottom:216});
  w.HTMLElement.prototype.scrollIntoView = function () {};
  doc.querySelectorAll('main button').forEach(b => { b.getBoundingClientRect = visible; });
  // Emulate an already unlocked test profile without a production key.
  const testCode = BUNDLE.replace(/const AUTO_KEY = \{ HASH: '[^']+'/, "const AUTO_KEY = { HASH: 'fixture'");
  if (!locked) w.localStorage.setItem('apa_key_h', JSON.stringify('fixture'));
  doc.querySelector('main')?.addEventListener('click', e => {
    actions.push(e.target.textContent);
    if (!e.target.closest('.item-answer,app-question-for-student-at-step-page')) return;
    clicks.push(e.target.textContent);
    if (accept) e.target.classList.add('selected-answer');
  });
  runBundle(dom, testCode);
  await waitFor(() => w.__AZA5_AI_UI__?.state.cfg);
  const ui = w.__AZA5_AI_UI__;
  ui.state.cfg.apiKey = 'gsk_fixture';
  ui.state.cfg.model = 'test-chat';
  const mode = buttonByText(doc, 'Auto AI');
  assert.ok(mode, 'mode in AUTO menu');
  const startButton = buttonByText(doc,'START');
  function start() { mode.click(); startButton.click(); }
  return {w, doc, ui, mode, start, startButton, actions, calls, clicks, bank: () => JSON.parse(w.localStorage.getItem('apa_bank'))};
}

async function modelPage(t,fetchMock) {
  const dom = makeDom({url:'https://azota.vn/vi/test/take/abc',html:'<main></main>',fetchMock});
  const w = dom.window;
  t.after(()=>w.close());
  runBundle(dom);
  await waitFor(()=>w.__AZA5_AI_UI__?.state.cfg);
  w.__AZA5_AI_UI__.open();
  const root = w.document.getElementById('aza-ai-root');
  buttonByText(root,'Cấu hình').click();
  function type(input,value) {
    input.value=value;
    input.dispatchEvent(new w.Event('input',{bubbles:true}));
  }
  return {w,root,type,key:root.querySelector('input[type=password]'),base:root.querySelector('input[type=url]'),
    picker:root.querySelector('select[aria-label="Chọn model"]'),model:root.querySelector('input[list]')};
}

test('free picker: typing key loads all, free first, filters and sends only the selected ID',async t=>{
  const calls=[];
  const {w,root,key,picker,type,model}=await modelPage(t,async(url,init)=>{
    calls.push({url,init});
    return init.method==='GET'?jsonResponse({data:[
      {id:'a',access_tier:'paid'}, {id:'b'}, {id:'z',access_tier:'free'}
    ]}):openAIResponse('pong');
  });
  type(key,'partial');
  type(key,'fixture');
  await waitFor(()=>calls.length,1600,'automatic model lookup');
  assert.equal(calls[0].init.headers.Authorization,'Bearer fixture');
  assert.deepEqual([...picker.options].slice(1).map(o=>o.value),['z','b','a']);
  assert.match(picker.options[1].text,/Miễn phí/);
  assert.match(picker.options[2].text,/Chưa rõ/);
  assert.match(picker.options[3].text,/Trả phí/);
  assert.equal(model.value,'');
  buttonByText(root,'Kiểm tra kết nối').click();
  await waitFor(()=>/chọn model/i.test(w.__AZA5_AI_UI__.state.status));
  assert.equal(calls.length,1);
  assert.equal((await w.AZA_AI.getConfig()).apiKey,'');
  const filter=[...root.querySelectorAll('label')].find(l=>l.textContent.includes('Chỉ miễn phí'));
  filter.querySelector('input').click();
  assert.deepEqual([...picker.options].map(o=>o.value),['','z']);
  picker.value='z';
  picker.dispatchEvent(new w.Event('change'));
  buttonByText(root,'Kiểm tra kết nối').click();
  await waitFor(()=>calls.length===2);
  assert.equal(JSON.parse(calls[1].init.body).model,'z');
});

test('review picker: refreshing free-only results clears an ID that now costs money',async t=>{
  const calls=[];
  const {root,key,type,picker,model,w}=await modelPage(t,async (url,init)=>{
    calls.push(init.method);
    return jsonResponse({data:[{id:'changed',access_tier:calls.length===1?'free':'paid'}]});
  });
  type(key,'fixture');
  buttonByText(root,'Tải danh sách model').click();
  await waitFor(()=>picker.options.length===2);
  const label=[...root.querySelectorAll('label')].find(l=>l.textContent.includes('Chỉ miễn phí'));
  label.querySelector('input').click();
  picker.value='changed';
  picker.dispatchEvent(new w.Event('change'));
  assert.equal(model.value,'changed');
  buttonByText(root,'Tải danh sách model').click();
  await waitFor(()=>picker.options.length===1);
  assert.equal(model.value,'');
  buttonByText(root,'Kiểm tra kết nối').click();
  assert.match(w.__AZA5_AI_UI__.state.status,/chọn model/i);
  assert.deepEqual(calls,['GET','GET']);
});

test('free picker: stale key response cannot override new list, editing URL never auto-sends key',async t=>{
  const requests=[];
  const {root,key,base,type,picker,model,w}=await modelPage(t,(url,init)=>new Promise(resolve=>requests.push({init,resolve})));
  type(key,'old-key');
  buttonByText(root,'Tải danh sách model').click();
  await waitFor(()=>requests.length===1);
  type(key,'new-key');
  buttonByText(root,'Tải danh sách model').click();
  await waitFor(()=>requests.length===2);
  requests[1].resolve(jsonResponse({data:[{id:'new'}]}));
  await waitFor(()=>picker.querySelector('option[value="new"]'));
  requests[0].resolve(jsonResponse({data:[{id:'old'}]}));
  await sleep(30);
  assert.equal(picker.querySelector('option[value="old"]'),null);
  picker.value='new';
  picker.dispatchEvent(new w.Event('change'));
  type(key,'another-key');
  assert.equal(model.value,'');
  type(base,'https://example.org/v1');
  await sleep(900);
  assert.equal(requests.length,2);
  assert.equal(picker.querySelector('option[value="new"]'),null);
});

test('xKiro: choose a model using unsaved key, then use the selected model for chat', async t => {
  const requests = [];
  const dom = makeDom({url:'https://azota.vn/vi/test/take/abc',html:'<main></main>',
    fetchMock:async (url,init) => {
      requests.push({url,init});
      return url.endsWith('/models') ? jsonResponse({data:[{id:'openai/gpt-5.6-sol'},{id:'other/model'}]}) : openAIResponse('pong');
    }});
  const w=dom.window;
  t.after(()=>w.close());
  runBundle(dom);
  await waitFor(()=>w.__AZA5_AI_UI__?.state.cfg);
  w.__AZA5_AI_UI__.open();
  const root=w.document.getElementById('aza-ai-root');
  buttonByText(root,'Cấu hình').click();
  const provider = root.querySelector('select');
  const input=root.querySelector('input[type=password]');
  input.value='previous-provider-key';
  provider.value='xkiro';
  assert.equal(provider.value,'xkiro');
  provider.dispatchEvent(new w.Event('change'));
  assert.equal(input.value,'');
  input.value='xkiro-fixture';
  buttonByText(root,'Tải danh sách model').click();
  const select=await waitFor(()=>root.querySelector('select[aria-label="Chọn model"] option[value="other/model"]')?.parentElement);
  assert.equal(requests[0].url,'https://api.xkiro.com/v1/models');
  assert.equal(requests[0].init.headers.Authorization,'Bearer xkiro-fixture');
  assert.equal((await w.AZA_AI.getConfig()).apiKey,'');
  select.value='other/model';
  select.dispatchEvent(new w.Event('change'));
  buttonByText(root,'Kiểm tra kết nối').click();
  await waitFor(()=>requests.length===2);
  assert.equal(requests[1].url,'https://api.xkiro.com/v1/chat/completions');
  assert.equal(JSON.parse(requests[1].init.body).model,'other/model');
  assert.equal(requests[1].init.headers.Authorization,'Bearer xkiro-fixture');
});

test('unified Auto: START uses bank then AI, checks, advances and submits only a successful last step', async t => {
  const p = await autoPage(t, {bank:[{type:'mc',q:autoStem,opts:['3','4'],a:[1]}],
    fetchMock: () => openAIResponse('Đáp án: A')});
  const progress = p.doc.querySelector('main button'), control = p.doc.querySelector('main .btn-primary');
  progress.textContent = 'Câu 1/2';
  control.addEventListener('click', () => {
    const label = control.textContent;
    p.w.setTimeout(() => {
      if (label === 'Kiểm tra') control.textContent = progress.textContent === 'Câu 1/2' ? 'Câu tiếp' : 'Nộp bài';
      if (label === 'Câu tiếp') {
        progress.textContent = 'Câu 2/2';
        p.doc.querySelector('app-question-for-student-at-step-page').innerHTML = autoMC.replace('Câu 1:', 'Câu 2:').replace(autoStem, 'Chọn kết quả phép tính chín chia ba?');
        control.textContent = 'Kiểm tra';
      }
    },15);
  });
  p.mode.click();
  assert.equal(p.startButton.disabled,false);
  await sleep(160);
  assert.deepEqual(p.actions,[]);
  p.startButton.click();
  await waitFor(() => p.actions.includes('Nộp bài'),3000,'last step');
  assert.deepEqual(p.actions,['B','Kiểm tra','Câu tiếp','A','Kiểm tra','Nộp bài']);
  assert.equal(p.calls.length,1);
  assert.equal(p.bank().length,2);
});

test('unified Auto: an empty bank can start, incorrect result stops and removes the answer', async t => {
  const p = await autoPage(t);
  const b = p.doc.querySelector('main .btn-primary');
  p.doc.querySelector('main button').textContent = 'Câu 1/1';
  b.onclick = () => p.w.setTimeout(() => { b.textContent = 'Thử lại'; },20);
  p.start();
  await waitFor(() => p.actions.includes('Kiểm tra') && !p.bank().length,2000,'wrong grade');
  assert.deepEqual(p.actions,['B','Kiểm tra']);
  assert.equal(p.w.AZA_AI.cache.stats().entries,0);
});

test('unified Auto: invalid model output stops before checking or submitting', async t => {
  const p = await autoPage(t,{fetchMock:()=>openAIResponse('Không có đáp án rõ ràng')});
  p.start();
  await waitFor(() => p.calls.length === 2 && !p.ui.state.busy, 1500);
  assert.equal(p.calls.length,2);
  assert.deepEqual(p.actions,[]);
  assert.match(p.doc.querySelector('.aza-auto-log').textContent,/đáp án|model/i);
});

test('unified Auto: a pre-existing submit button is not a successful final grade', async t => {
  const p = await autoPage(t);
  p.doc.querySelector('main button').textContent = 'Câu 1/1';
  const submit = p.doc.createElement('button');
  submit.textContent = 'Nộp bài';
  submit.className = 'btn-primary';
  submit.getBoundingClientRect = () => ({height:40,width:140,top:500,bottom:540});
  p.doc.querySelector('main').appendChild(submit);
  p.start();
  await waitFor(() => p.actions.includes('Kiểm tra'));
  await sleep(150);
  assert.deepEqual(p.actions,['B','Kiểm tra']);
});

test('review: a recreated header submit is not confirmation by the grading controls', async t => {
  const p = await autoPage(t);
  p.doc.querySelector('main button').textContent = 'Câu 1/1';
  const check = p.doc.querySelector('main .btn-primary');
  const header = p.doc.createElement('header');
  header.innerHTML = '<button class="btn-primary">Nộp bài</button>';
  const size = () => ({height:40,width:140,top:50,bottom:90});
  header.firstChild.getBoundingClientRect = size;
  p.doc.querySelector('main').appendChild(header);
  check.onclick = () => {
    check.remove();
    header.innerHTML = '<button class="btn-primary">Nộp bài</button>';
    header.firstChild.getBoundingClientRect = size;
  };
  p.start();
  await waitFor(() => p.actions.includes('Kiểm tra'));
  await sleep(180);
  assert.deepEqual(p.actions,['B','Kiểm tra']);
});

test('review: resume scrolling skips answered choices and filled inputs before spending quota', async t => {
  const html = [autoMC.replace('<button>B','<button class="selected-answer">B'),
    '<app-question-content-box>Nhập đáp án phép nhân</app-question-content-box><input value="draft">',
    autoMC.replace('Câu 1:', 'Câu 3:').replace(autoStem,'Bốn trừ không bằng bao nhiêu?')]
    .map((body,i)=>`<app-question-for-student-at-full-test><div class="question-head">Câu ${i+1}</div>${body}</app-question-for-student-at-full-test>`).join('');
  const p = await autoPage(t,{scroll:true,html});
  p.start();
  await waitFor(()=>p.calls.length,2500);
  assert.match(p.calls[0].body,/Bốn trừ không/);
  await waitFor(()=>p.bank().length===1);
  assert.deepEqual(p.actions,['B']);
  assert.equal(p.calls.length,1);
  assert.equal(p.doc.querySelector('main input').value,'draft');
});

test('unified Auto: scroll processes each block exactly once and leaves submit untouched', async t => {
  const html = [autoStem,'Hãy tính giá trị hai nhân hai'].map((stem,i) =>
    `<app-question-for-student-at-full-test><div class="question-head">Câu ${i+1}</div>${autoMC.replace(autoStem,stem).replace('Câu 1:', '')}</app-question-for-student-at-full-test>`
  ).join('');
  const p = await autoPage(t,{scroll:true,html});
  p.start();
  await waitFor(() => p.bank().length === 2,3000,'scroll answers');
  assert.deepEqual(p.actions,['B','B']);
  assert.equal(p.calls.length,2);
});

test('Auto AI: locked AUTO cannot select, even on a direct click', async t => {
  const p = await autoPage(t, {locked:true});
  p.start();
  await sleep(250);
  assert.deepEqual(p.clicks, []);
  assert.equal(p.calls.length, 0);
  assert.equal(p.bank().length, 0);
});

test('Auto AI: shuffled MC confirmed once, tagged in V4, then discarded with wrong cache', async t => {
  const p = await autoPage(t);
  p.start();
  await waitFor(() => p.bank().length, 1500, 'saved choice');
  assert.deepEqual(p.clicks, ['B']);
  assert.equal(p.bank()[0].ai, 'pending');
  assert.deepEqual(p.bank()[0].a, [0]);
  assert.equal(p.w.__AZA4__.getBK().length, 1);
  assert.match(p.doc.querySelector('.aza-ai-toast').textContent, /chưa xác minh/i);
  assert.equal(p.w.AZA_AI.cache.stats().entries, 1);
  assert.ok(buttonByText(p.doc,'START').disabled);
  p.doc.querySelector('main button:last-child').textContent = 'Thử lại';
  await waitFor(() => !p.bank().length, 1500, 'removed incorrect entry');
  assert.equal(p.w.AZA_AI.cache.stats().entries, 0);
  assert.equal(p.w.__AZA4__.getBK().length, 0);
  assert.equal(p.clicks.filter(x => x === 'Nộp bài').length, 0);
});

test('Auto AI: reuse bank on shuffled labels without API call or duplicate', async t => {
  const bank = [{type:'mc',q:autoStem,opts:['3','4'],a:[1]}];
  const p = await autoPage(t, {bank});
  p.start();
  await waitFor(() => p.clicks.length);
  assert.deepEqual(p.clicks, ['B']);
  assert.equal(p.calls.length, 0);
  assert.deepEqual(p.bank(), bank);
});

test('Auto AI: a delayed step update must not assign the old stem to a new step', async t => {
  const p = await autoPage(t, {html:'<app-question-content-box>Tính ba nhân bốn</app-question-content-box><input>', answer:{answer:'12'}});
  const control = p.doc.querySelector('main .btn-primary');
  control.onclick = () => {
    if (p.doc.querySelector('main button').textContent !== 'Câu 1/8') return;
    if (control.textContent === 'Kiểm tra') control.textContent = 'Câu tiếp';
    else {
      control.textContent = 'Kiểm tra';
      p.doc.querySelector('main button').textContent = 'Câu 2/8';
      p.doc.querySelector('main input').value = '';
    }
  };
  p.start();
  await waitFor(() => p.bank().length === 1);
  await waitFor(() => p.doc.querySelector('main button').textContent === 'Câu 2/8');
  const input = p.doc.querySelector('main input');
  await sleep(320);
  assert.equal(input.value, '');
  p.doc.querySelector('app-question-content-box').textContent = 'Tính sáu cộng sáu';
  await waitFor(() => p.bank().length === 2, 1600, 'applied new content');
  assert.equal(input.value,'12');
});

test('Auto AI: changing a draft while waiting prevents overwriting the user', async t => {
  let finish;
  const p = await autoPage(t, {html:'<app-question-content-box>Tính ba nhân bốn</app-question-content-box><input>',
    fetchMock: () => new Promise(resolve => {finish=resolve;})});
  p.start();
  await waitFor(() => finish);
  const input = p.doc.querySelector('main input');
  input.value = 'draft';
  finish(openAIResponse('{"answer":"12"}'));
  await waitFor(() => !p.ui.state.busy);
  assert.equal(input.value,'draft');
  assert.equal(p.bank().length,0);
});

test('patch: an alert inside the exercise cannot invalidate a correct answer', async t => {
  const p = await autoPage(t);
  p.start();
  await waitFor(() => p.bank().length);
  p.doc.querySelector('main').insertAdjacentHTML('beforeend','<div role="alert">Mất mạng <button>Thử lại</button></div>');
  await sleep(180);
  assert.equal(p.bank().length,1);
});

test('patch: re-rendered selection and exercise retry still remove the wrong answer', async t => {
  const p = await autoPage(t);
  p.start();
  await waitFor(() => p.bank().length);
  const chosen = p.doc.querySelector('.item-answer .selected-answer');
  chosen.replaceWith(chosen.cloneNode(true));
  p.doc.querySelector('main button:last-child').textContent = 'Thử lại';
  await sleep(230);
  assert.equal(p.bank().length,0);
  assert.equal(p.w.AZA_AI.cache.stats().entries,0);
});

const tfPair = `<app-question-content-box>Xét hai phát biểu dưới đây</app-question-content-box>
    <div>a. Một cộng một bằng hai<button>Đúng</button><button>Sai</button></div>
    <div>b. Một bằng hai<button>Đúng</button><button>Sai</button></div>`;

test('patch: stop before overriding a manual pick during delayed TF confirmation', async t => {
  const p = await autoPage(t, {html:tfPair,accept:false,answer:{statementAnswers:{a:true,b:false}}});
  const buttons = p.doc.querySelectorAll('main div button');
  buttons[0].onclick = () => {
    p.w.setTimeout(() => buttons[2].classList.add('selected-answer'), 15);
    p.w.setTimeout(() => buttons[0].classList.add('selected-answer'), 40);
  };
  p.start();
  await waitFor(() => p.clicks.length && !p.ui.state.busy);
  assert.deepEqual(p.clicks,['Đúng']);
  assert.equal(p.bank().length,0);
});

test('patch: switching modes preserves a bank explanation for the same answer', async t => {
  const p = await autoPage(t, {bank:[{type:'mc',q:autoStem,opts:['4','3'],a:[0]}],
    answer:{answer:'B',explanation:'Hai cộng hai là bốn.'}});
  p.ui.state.cfg.autoExplainBank = true;
  p.ui.open();
  buttonByText(p.doc,'Phân tích câu đang xem').click();
  await waitFor(() => p.ui.state.results[0]?.explanation);
  p.ui.close();
  p.start();
  await waitFor(() => p.clicks.length && !p.ui.state.busy);
  assert.equal(p.ui.state.results[0].explanation,'Hai cộng hai là bốn.');
});

test('Auto AI: a retry control unrelated to this exercise is not a grade', async t => {
  const p = await autoPage(t);
  p.doc.body.insertAdjacentHTML('beforeend','<aside><button>Thử lại</button></aside>');
  p.start();
  await waitFor(() => p.clicks.length && !p.ui.state.busy);
  assert.equal(p.bank().length,1);
});

test('Auto AI: short answer fires input and stores the complete signed value', async t => {
  const p = await autoPage(t, {html:'<app-question-content-box>2 − 9 = ?</app-question-content-box><input>',answer:{answer:'-7'}});
  const input = p.doc.querySelector('main input');
  let typed;
  input.addEventListener('input', () => { typed = input.value; });
  p.start();
  await waitFor(() => p.bank().length, 1500, 'saved input');
  assert.equal(typed, '-7');
  assert.equal(p.bank()[0].ai, 'pending');
  assert.equal(p.w.__AZA4__.getBK()[0].ans[0], '-7');
});

test('Auto AI: true/false binds to statement labels and confirms every row', async t => {
  const p = await autoPage(t, {html:`<app-question-content-box>Xét các phát biểu sau đây</app-question-content-box>
    <div>b. Trăng phát sáng<button>Đúng</button><button>Sai</button></div>
    <div>a. Trái đất quay<button>Đúng</button><button>Sai</button></div>`,
    answer:{statementAnswers:{a:true,b:false}}});
  p.start();
  await waitFor(() => p.bank().length, 1500, 'saved true/false');
  assert.deepEqual(p.clicks,['Sai','Đúng']);
  assert.equal(p.bank()[0].ai,'pending');
  assert.deepEqual(p.bank()[0].stmts.map(s=>s.v),[false,true]);
});

for (const stop of ['STOP', 'KHOÁ LẠI', 'change']) {
  test(`Auto AI: ${stop} prevents a late response from clicking`, async t => {
    let finish;
    const p = await autoPage(t, {fetchMock: () => new Promise(resolve => {finish=resolve;})});
    p.start();
    await waitFor(() => finish);
    if (stop === 'change') p.doc.querySelector('main button').textContent = 'Câu 2/8';
    else buttonByText(p.doc,stop).click();
    finish(openAIResponse('{"answer":"B"}'));
    await sleep(230);
    assert.deepEqual(p.clicks,[]);
    assert.equal(p.bank().length,0);
  });
}

for (const [name, opts] of [
  ['patch: malformed TF row',{html:tfPair.replace('hai<button>Đúng</button><button>Sai</button></div>','hai<button>Đúng</button><button>Sai</button><button>Sai</button></div>'),answer:{statementAnswers:{a:true,b:false}}}],
  ['patch: multiple answers for radio buttons',{html:autoMC.replace(/<button>(A|B)<\/button>/g,'<input type="radio" name="pick"><span class="answer-label">$1</span>'),answer:{answer:'A,B'}}],
  ['existing answer',{html:autoMC.replace('<button>A','<button aria-pressed="true">A')}],
  ['ambiguous labels',{html:autoMC.replace('>A<','>B<')}],
  ['invalid AI label',{answer:{answer:'B,H'}}],
  ['unconfirmed click',{accept:false}]
]) {
  test(`Auto AI: ${name} cannot pollute bank`, async t => {
    const p = await autoPage(t, opts);
    p.start();
    await waitFor(() => !p.doc.querySelector('.aza-ai-toast').hidden, 1500);
    assert.deepEqual(p.clicks, opts.accept === false ? ['B'] : []);
    assert.equal(p.bank().length,0);
    assert.equal(p.w.AZA_AI.cache.stats().entries,0);
  });
}

test('Auto AI: review verifies shuffled options and removes only wrong pending entries', async t => {
  const other = {type:'sa',q:'Câu hỏi riêng trong kho của tôi',answers:['100']};
  const p = await autoPage(t, {review:true,bank:[
    {type:'mc',q:autoStem,opts:['4','3'],a:[0],ai:'pending'},
    {type:'sa',q:'Kết quả của phép nhân 7 × 6 là bao nhiêu?',answers:['41'],ai:'pending'}, other
  ]});
  await waitFor(() => p.bank().length === 2, 1500, 'review processed');
  assert.equal(p.bank()[0].ai,'verified');
  assert.deepEqual(p.bank()[1],other);
  assert.equal(p.calls.length,0);
});

test('page without questions: AI analysis buttons are hidden', async () => {
  const dom = makeDom({ url: 'https://azota.vn/class/123', html: '<!doctype html><html><body><div id="app">Trang lớp học</div></body></html>' });
  const w = dom.window;
  try {
    runBundle(dom);
    await waitFor(() => w.__AZA5_AI_UI__ && w.__AZA5_AI_UI__.state.cfg, 4000, 'AI UI init');
    const root = w.document.getElementById('aza-ai-root');
    root.querySelector('.aza-ai-fab').click();
    const panel = root.querySelector('.aza-ai-panel');
    assert.equal(panel.hidden, false);
    assert.match(panel.textContent, /Chưa thấy câu hỏi/);
    assert.equal(buttonByText(root, 'Phân tích câu đang xem'), undefined);
    assert.equal(buttonByText(root, 'Quét toàn bộ trang'), undefined);
    assert.equal(root.querySelectorAll('.aza-ai-card').length, 0);
  } finally {
    dom.window.close();
  }
});
