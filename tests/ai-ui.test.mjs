import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { jsonResponse, openAIResponse } from './helpers.mjs';

const BUNDLE = readFileSync(new URL('../azota-assistant-v5.js', import.meta.url), 'utf8');
const V4 = readFileSync(new URL('../legacy-v3/v3-new.js', import.meta.url), 'utf8').replace(/^\uFEFF/, '');
const V4_SHA256 = '9fc9c16bbd6f5b75d69a7362264bbd327288c5c4fec186bb942f504d5477dcd2';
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

test('bundle: V4 core is embedded verbatim, bookmarklet targets the v5 release tag', () => {
  const v4Hash = createHash('sha256').update(V4.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
  assert.equal(v4Hash, V4_SHA256, 'legacy-v3/v3-new.js must stay untouched');
  assert.ok(BUNDLE.replace(/\r\n/g, '\n').includes(V4.replace(/\r\n/g, '\n')), 'bundle must embed the unchanged V4 source');
  assert.ok(BUNDLE.indexOf('AI CORE') < BUNDLE.indexOf('V4 CORE (unchanged)'));
  assert.ok(BUNDLE.indexOf('V4 CORE (unchanged)') < BUNDLE.indexOf('AI UI'));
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
    await w.AZA_AI.saveConfig({ provider: 'groq', apiKey: 'gsk_test_live_key_1234567890', sendImages: false, maxRetries: 0 });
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
    Object.assign(ui.state.cfg, { apiKey: 'gsk_test_auto', autoExplainBank: true });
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
