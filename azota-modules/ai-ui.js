/* Azota Assistant V5 — AI panel UI
 * The Auto AI menu bridge applies confirmed answers in opt-in mode only.
 */
(function () {
  'use strict';

  if (!/(^|\.)azota\.vn$/i.test(location.hostname)) return;

  var AI = window.AZA_AI;
  if (!AI) { console.warn('[AZA AI] core chưa nạp'); return; }

  // Đã có UI từ lần nạp trước: chỉ bật/tắt panel.
  if (window.__AZA5_AI_UI__) {
    try { window.__AZA5_AI_UI__.toggle(); } catch (e) {}
    return;
  }

  var ROOT_ID = 'aza-ai-root';
  if (document.getElementById(ROOT_ID)) return;

  var state = {
    cfg: null,
    open: false,
    tab: 'review',
    results: [],
    current: null,
    busy: false,
    abort: null,
    status: '',
    statusErr: false,
    progress: ''
  };

  var els = {};
  var followed = '', followTimer, toastTimer, autoRequest;
  function bridge() { return window.__AZA4__ && window.__AZA4__.autoAI; }
  function selecting() { return !!(bridge() && bridge().enabled()); }
  function following() { return state.cfg && state.cfg.autoNext && !bridge()?.running(); }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function btn(text, cls, fn) {
    var b = el('button', 'aza-ai-btn' + (cls ? ' ' + cls : ''), text);
    b.type = 'button';
    if (fn) b.onclick = fn;
    return b;
  }
  function row() {
    var r = el('div', 'aza-ai-row');
    for (var i = 0; i < arguments.length; i++) r.appendChild(arguments[i]);
    return r;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  var css = [
    '#aza-ai-root.aza-ui{position:fixed!important;right:0!important;bottom:0!important;top:auto!important;left:auto!important;display:block!important;align-items:initial!important;touch-action:auto!important;width:0!important;height:0!important;padding:0!important;margin:0!important;z-index:2147483647!important}',
    '#aza-ai-root .aza-ai-fab{position:fixed;right:18px;bottom:18px;width:42px;height:42px;border-radius:50%;border:1px solid #00ff9c;background:#02130b;color:#00ff9c;font-size:20px;line-height:1;cursor:pointer;z-index:2147483647;box-shadow:0 0 14px #00ff9c88;display:grid;place-items:center;padding:0;touch-action:manipulation;user-select:none}',
    '#aza-ai-root .aza-ai-fab:active{transform:scale(.94)}',
    '#aza-ai-root .aza-ai-toast{position:fixed;top:calc(env(safe-area-inset-top,0px) + 14px);left:50%;transform:translateX(-50%);z-index:2147483647;max-width:min(92vw,640px);width:max-content;pointer-events:none;background:transparent;color:#fff;text-align:center;font:700 17px/1.4 system-ui,sans-serif;overflow-wrap:anywhere;text-shadow:-1px -1px 2px #05120c,1px -1px 2px #05120c,-1px 1px 2px #05120c,1px 1px 2px #05120c,0 2px 6px #000}',
    '#aza-ai-root .aza-ai-toast strong{display:block;color:#63ffc0;font-size:13px;letter-spacing:.04em}',
    '#aza-ai-root .aza-ai-toast[hidden]{display:none!important}',
    '#aza-ai-root .aza-ai-panel{position:fixed;right:16px;bottom:68px;width:min(94vw,390px);max-height:min(82vh,660px);display:flex;flex-direction:column;background:rgba(2,10,6,.97);color:#00ff9c;border:1px solid #00ff9c;border-radius:12px;box-shadow:0 0 22px rgba(0,255,156,.35),inset 0 0 18px rgba(0,255,156,.05);font:12px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow:hidden;z-index:2147483647;box-sizing:border-box}',
    '#aza-ai-root .aza-ai-panel[hidden]{display:none!important}',
    '#aza-ai-root .aza-ai-panel *{box-sizing:border-box}',
    '#aza-ai-root .aza-ai-head{display:flex;align-items:center;gap:6px;padding:7px 9px;border-bottom:1px solid #00ff9c;flex:0 0 auto}',
    '#aza-ai-root .aza-ai-title{flex:1;font-weight:700;letter-spacing:.4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 0 6px #00ff9c}',
    '#aza-ai-root .aza-ai-dot{width:8px;height:8px;border-radius:50%;background:#00ff9c;box-shadow:0 0 7px #00ff9c;flex:0 0 auto}',
    '#aza-ai-root .aza-ai-dot.off{background:#ffb000;box-shadow:0 0 7px #ffb000}',
    '#aza-ai-root .aza-ai-x{width:24px;height:24px;border:1px solid #00ff9c;background:transparent;color:#00ff9c;border-radius:4px;font:inherit;font-size:13px;line-height:1;padding:0;cursor:pointer}',
    '#aza-ai-root .aza-ai-tabs{display:flex;border-bottom:1px solid rgba(0,255,156,.35);flex:0 0 auto}',
    '#aza-ai-root .aza-ai-tab{flex:1;padding:7px 4px;border:0;border-bottom:2px solid transparent;background:transparent;color:#00ff9c;font:inherit;font-size:11px;cursor:pointer;opacity:.7}',
    '#aza-ai-root .aza-ai-tab.on{opacity:1;border-bottom-color:#00ff9c;background:rgba(0,255,156,.08);font-weight:700}',
    '#aza-ai-root .aza-ai-body{flex:1 1 auto;overflow-y:auto;padding:9px;min-height:80px}',
    '#aza-ai-root .aza-ai-foot{flex:0 0 auto;padding:5px 9px;font-size:10px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-top:1px solid rgba(0,255,156,.35)}',
    '#aza-ai-root .aza-ai-status{flex:0 0 auto;padding:5px 9px;font-size:10px;color:#00ff9c;border-top:1px solid rgba(0,255,156,.35);white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.4}',
    '#aza-ai-root .aza-ai-card{border:1px solid rgba(0,255,156,.35);border-radius:8px;padding:8px;margin-bottom:8px;background:rgba(0,0,0,.35)}',
    '#aza-ai-root .aza-ai-card.err{border-color:#ff5c5c}',
    '#aza-ai-root .aza-ai-card-head{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:5px}',
    '#aza-ai-root .aza-ai-no{font-weight:700}',
    '#aza-ai-root .aza-ai-tag{font-size:10px;padding:1px 6px;border:1px solid currentColor;border-radius:10px;opacity:.9}',
    '#aza-ai-root .aza-ai-tag.bank{border-color:#00e5ff;color:#00e5ff}',
    '#aza-ai-root .aza-ai-tag.ai{border-color:#00ff9c;color:#00ff9c}',
    '#aza-ai-root .aza-ai-tag.cache{border-color:#ffb000;color:#ffb000}',
    '#aza-ai-root .aza-ai-tag.bad{border-color:#ff5c5c;color:#ff5c5c}',
    '#aza-ai-root .aza-ai-q{white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:5px;opacity:.95}',
    '#aza-ai-root .aza-ai-answer{border-left:3px solid #00ff9c;background:rgba(0,255,156,.09);padding:5px 7px;border-radius:0 5px 5px 0;white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:5px;font-weight:700}',
    '#aza-ai-root .aza-ai-answer.bad{border-left-color:#ff5c5c;background:rgba(255,92,92,.09)}',
    '#aza-ai-root .aza-ai-label{font-size:10px;opacity:.7;margin:5px 0 2px;text-transform:uppercase;letter-spacing:.4px}',
    '#aza-ai-root .aza-ai-exp{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px;opacity:.94}',
    '#aza-ai-root .aza-ai-steps{margin:4px 0 0 16px;padding:0;font-size:11px;opacity:.9}',
    '#aza-ai-root .aza-ai-warn{border:1px solid #ffb000;color:#ffb000;border-radius:5px;padding:4px 6px;margin:5px 0;font-size:11px;white-space:pre-wrap;overflow-wrap:anywhere}',
    '#aza-ai-root .aza-ai-ok{color:#00ff9c;font-size:11px;margin:5px 0}',
    '#aza-ai-root .aza-ai-bad{color:#ffb000;font-size:11px;margin:5px 0;white-space:pre-wrap}',
    '#aza-ai-root .aza-ai-note{font-size:10px;opacity:.72;line-height:1.45;margin:4px 0 8px;white-space:pre-wrap}',
    '#aza-ai-root .aza-ai-btn{display:block;width:100%;padding:7px 8px;margin:4px 0;border:1px solid #00ff9c;background:rgba(0,0,0,.35);color:#00ff9c;border-radius:6px;font:inherit;font-size:11px;text-align:left;cursor:pointer;text-shadow:0 0 4px rgba(0,255,156,.35)}',
    '#aza-ai-root .aza-ai-btn:active{transform:translateY(1px)}',
    '#aza-ai-root .aza-ai-btn.primary{background:#00ff9c;color:#000;font-weight:700;text-shadow:none}',
    '#aza-ai-root .aza-ai-btn.danger{border-color:#ff5c5c;color:#ff5c5c}',
    '#aza-ai-root .aza-ai-btn.small{display:inline-block;width:auto;padding:3px 7px;margin:3px 4px 0 0;font-size:10px}',
    '#aza-ai-root .aza-ai-btn[disabled]{opacity:.45;cursor:not-allowed}',
    '#aza-ai-root .aza-ai-row{display:flex;gap:6px}',
    '#aza-ai-root .aza-ai-row>*{flex:1;min-width:0}',
    '#aza-ai-root .aza-ai-in, #aza-ai-root .aza-ai-sel{width:100%;padding:7px 8px;margin:0 0 6px;border:1px solid rgba(0,255,156,.55);border-radius:6px;background:#000;color:#00ff9c;font:inherit;font-size:12px}',
    '#aza-ai-root .aza-ai-sel{padding:6px}',
    '#aza-ai-root .aza-ai-field{display:block;font-size:10px;opacity:.75;margin:6px 0 2px}',
    '#aza-ai-root .aza-ai-check{display:flex;align-items:flex-start;gap:6px;font-size:11px;margin:5px 0;cursor:pointer}',
    '#aza-ai-root .aza-ai-check input{flex:0 0 auto;margin:2px 0 0;accent-color:#00ff9c}',
    '#aza-ai-root details{border:1px solid rgba(0,255,156,.3);border-radius:6px;padding:5px 7px;margin:6px 0}',
    '#aza-ai-root summary{cursor:pointer;font-size:11px;font-weight:700}',
    '#aza-ai-root .aza-ai-kv{display:flex;justify-content:space-between;gap:8px;font-size:11px;margin:3px 0}',
    '#aza-ai-root .aza-ai-kv b{font-weight:700}',
    '#aza-ai-root .aza-ai-progress{font-size:11px;color:#ffb000;margin:4px 0;white-space:pre-wrap}',
    '#aza-ai-root .aza-ai-empty{opacity:.7;font-size:11px;padding:8px 2px}',
    '#aza-ai-root .aza-ai-preview{display:flex;gap:5px;flex-wrap:wrap;margin-top:5px}',
    '#aza-ai-root .aza-ai-preview img{max-width:72px;max-height:72px;border:1px solid rgba(0,255,156,.4);border-radius:4px;background:#000}',
    '@media (max-width:600px){#aza-ai-root .aza-ai-panel{left:8px;right:8px;width:auto;bottom:64px;max-height:74vh}#aza-ai-root .aza-ai-fab{right:12px;bottom:12px}}',
    '@media (prefers-reduced-motion:reduce){#aza-ai-root *{animation:none!important;transition:none!important}}'
  ].join('\n');

  function typeLabel(t) { return t === 'mc' ? 'TN' : t === 'tf' ? 'ĐS' : 'TL'; }
  function pct(v) { return Math.round((Number(v) || 0) * 100) + '%'; }

  function providerLabel(id) {
    var p = AI.getPreset(id);
    return p ? p.label : id;
  }

  function currentModel() {
    if (!state.cfg) return '';
    return state.cfg.model || '';
  }

  function setStatus(msg, isErr) {
    state.status = String(msg || '');
    state.statusErr = !!isErr;
    if (els.status) {
      els.status.textContent = state.status;
      els.status.style.color = state.statusErr ? '#ffb000' : '#00ff9c';
    }
  }

  function updateFooter() {
    if (!els.foot || !state.cfg) return;
    var cfg = state.cfg;
    var q = AI.quota.summary(cfg, cfg.provider);
    var quota = q.unlimited ? 'không giới hạn' : (q.used + '/' + q.limit);
    var model = currentModel() || 'chưa chọn model';
    var key = cfg.apiKey ? '' : ' · chưa có key';
    els.foot.textContent = 'AI: ' + providerLabel(cfg.provider) + ' · ' + model + ' · quota ' + quota + key;
    if (els.dot) els.dot.classList.toggle('off', !cfg.apiKey);
  }

  function copyText(text, okMsg) {
    var t = String(text || '');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function () { setStatus(okMsg || 'Đã copy.'); }, function () { fallbackCopy(t, okMsg); });
    } else fallbackCopy(t, okMsg);
  }
  function fallbackCopy(t, okMsg) {
    try {
      var ta = document.createElement('textarea');
      ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      setStatus(okMsg || 'Đã copy.');
    } catch (e) { window.prompt('Copy:', t); }
  }

  /* ------------------------------------------------------------------ */
  /* Review tab                                                          */
  /* ------------------------------------------------------------------ */

  function questionsNow() {
    return AI.canAnalyze(location, document) ? AI.extractQuestions(document) : [];
  }

  // Angular can reuse a question element or change the entire task in place.
  // Keep result cards and pending requests bound to the original content.
  function syncQuestions(qs) {
    var key = JSON.stringify([location.pathname, qs[0] && qs[0].live && AI.currentStep(document), qs.map(function (q) {
      return [q.live, q.id, q.index, q.q, q.options, q.statements, q.official, q.images.map(function (img) { return img.src; })];
    })]);
    if (state.current !== key) {
      if (state.current !== null) {
        cancelAnalysis();
        state.results = [];
        setProgress('');
        setStatus('');
      }
      state.current = key;
      return true;
    }
    return false;
  }

  // A fetch may resolve even after cancellation. Only the controller currently
  // owned by the panel may update cards, progress or busy state.
  function beginAnalysis() {
    clearTimeout(followTimer);
    state.busy = true;
    state.abort = new AbortController();
    return state.abort;
  }

  function cancelAnalysis() {
    var previous = state.abort;
    state.abort = null;
    state.busy = false;
    if (previous) previous.abort();
  }

  function hideToast() {
    clearTimeout(toastTimer);
    els.toast.hidden = true;
    clear(els.toast);
  }

  function showToast(q, result) {
    hideToast();
    var source = result.source === 'bank' ? 'Ngân hàng' : result.cached ? 'AI · Cache' : 'AI';
    if (result.ai === 'pending' || result.match?.item.ai === 'pending') source += ' · AI chưa xác minh';
    var text = result.answerText || result.warning || 'Chưa có đáp án';
    if (q.type === 'tf' && result.answer) {
      text = q.statements.map(function (s) {
        var v = result.answer[s.label];
        return s.label + '. ' + (v === true ? 'Đúng' : v === false ? 'Sai' : '?');
      }).join(' · ');
    }
    els.toast.appendChild(el('strong', '', 'Câu ' + (q.index + 1) + ' · ' + source));
    els.toast.appendChild(el('span', '', text.length > 160 ? text.slice(0, 157) + '…' : text));
    els.toast.hidden = false;
    toastTimer = setTimeout(hideToast, 8000);
  }

  function activeQuestion(qs) {
    if (!qs.length) return null;
    var block = AI.findCurrentBlock(document, window);
    return qs.find(function (q) { return q.el === block; });
  }

  function liveKey(q) {
    if (!q || !q.live) return '';
    var r = q.el.getBoundingClientRect();
    if (r.bottom > r.top && (r.bottom <= 0 || r.top >= window.innerHeight)) return '';
    return JSON.stringify([location.pathname, q.index, q.id, q.q, q.options, q.statements, q.images.map(function (img) { return img.src; })]);
  }

  var previousStep;
  function currentLive() {
    if (!following()) return null;
    var q = AI.extractCurrentLive(document, window);
    if (!q || !AI.currentStep(document)) return q;
    // A progress counter can change before an unnumbered Angular block.
    var signature = AI.questionSignature(q);
    if (previousStep && previousStep.path === location.pathname && previousStep.el === q.el &&
        previousStep.index !== q.index && previousStep.signature === signature) return null;
    previousStep = {path: location.pathname, el: q.el, index: q.index, signature: signature};
    return q;
  }

  function followQuestion(q, reset) {
    var key = liveKey(q);
    if (!reset && key === followed) return;
    followed = key;
    clearTimeout(followTimer);
    hideToast();
    if (autoRequest && autoRequest === state.abort) {
      cancelAnalysis();
      setStatus('');
      if (state.open) renderReviewBody();
    }
    if (!key || reset) return;
    // Let Angular finish swapping the content and avoid requests while scrolling.
    followTimer = setTimeout(function () {
      if (following() && !state.busy && followed === key) analyzeCurrent(key);
    }, 20);
  }

  function resultCard(r, q) {
    var card = el('div', 'aza-ai-card' + (r.source === 'error' ? ' err' : ''));
    var head = el('div', 'aza-ai-card-head');
    head.appendChild(el('span', 'aza-ai-no', 'Câu ' + ((r.index || 0) + 1)));
    head.appendChild(el('span', 'aza-ai-tag', typeLabel(r.type)));
    if (r.source === 'bank') head.appendChild(el('span', 'aza-ai-tag bank', 'NGÂN HÀNG · ' + pct(r.confidence)));
    else if (r.source === 'bank+ai') head.appendChild(el('span', 'aza-ai-tag bank', 'NGÂN HÀNG + AI'));
    else if (r.source === 'ai') head.appendChild(el('span', 'aza-ai-tag ai', 'AI · ' + pct(r.confidence)));
    else if (r.source === 'error') head.appendChild(el('span', 'aza-ai-tag bad', 'LỖI'));
    if (r.cached) head.appendChild(el('span', 'aza-ai-tag cache', 'CACHE'));
    if (r.ai === 'pending' || r.match?.item.ai === 'pending') head.appendChild(el('span', 'aza-ai-tag', 'AI · chưa xác minh'));
    card.appendChild(head);

    if (r.q) card.appendChild(el('div', 'aza-ai-q', r.q.length > 420 ? r.q.slice(0, 420) + '…' : r.q));

    if (r.source === 'error') {
      card.appendChild(el('div', 'aza-ai-warn', r.error || 'Lỗi không xác định.'));
      return card;
    }

    if (r.answerText) {
      card.appendChild(el('div', 'aza-ai-label', r.source === 'bank' || r.source === 'bank+ai' ? 'Đáp án từ ngân hàng' : 'Đáp án AI đề xuất'));
      card.appendChild(el('div', 'aza-ai-answer', r.answerText));
    } else if (r.warning) {
      card.appendChild(el('div', 'aza-ai-warn', r.warning));
    }

    if (r.comparison && r.comparison.status === 'match') {
      card.appendChild(el('div', 'aza-ai-ok', '✓ Khớp đáp án trên trang' + (r.comparison.detail ? ' · ' + r.comparison.detail : '')));
    } else if (r.comparison && r.comparison.status === 'mismatch') {
      card.appendChild(el('div', 'aza-ai-bad', '⚠ Khác đáp án trên trang · ' + r.comparison.detail));
    }

    if (r.explanation) {
      card.appendChild(el('div', 'aza-ai-label', 'Lời giải'));
      card.appendChild(el('div', 'aza-ai-exp', r.explanation));
    }
    if (r.steps && r.steps.length) {
      var ol = el('ol', 'aza-ai-steps');
      r.steps.forEach(function (s) { ol.appendChild(el('li', '', s)); });
      card.appendChild(ol);
    }
    if (r.notes) card.appendChild(el('div', 'aza-ai-note', 'Lưu ý: ' + r.notes));
    if (r.warning && r.answerText) card.appendChild(el('div', 'aza-ai-warn', r.warning));
    if (r.images) card.appendChild(el('div', 'aza-ai-note', 'Đã gửi ' + r.images + ' hình ảnh cho AI.'));
    if (r.provider && r.source !== 'bank') card.appendChild(el('div', 'aza-ai-note', 'Nguồn: ' + r.provider + (r.model ? ' / ' + r.model : '') + (r.latency ? ' · ' + r.latency + 'ms' : '')));

    var actions = el('div');
    if (r.fast && !r.explanation && q) {
      actions.appendChild(btn('🤖 Xem lời giải', 'small', function () { analyzeCurrent(null, q.id); }));
    }
    if (r.source === 'bank' && state.cfg && state.cfg.apiKey) {
      var bExplain = btn('🤖 Giải thích bằng AI', 'small', function () {
        if (syncQuestions(questionsNow())) { renderReviewBody(); return; }
        if (!q) { setStatus('Không tìm thấy câu hỏi trên trang để giải thích.', true); return; }
        if (state.busy) { setStatus('Đang bận, đợi xong đã.', true); return; }
        var request = beginAnalysis();
        setStatus('Đang xin AI giải thích câu ' + ((r.index || 0) + 1) + '...');
        updateBusyUI();
        AI.explainBankAnswer(q, r.match.item, state.cfg, { signal: request.signal }).then(function (ex) {
          if (request !== state.abort) return;
          r.source = 'bank+ai';
          r.explanation = ex.explanation;
          r.steps = ex.steps;
          r.notes = ex.notes;
          r.provider = ex.provider;
          r.model = ex.model;
          r.latency = ex.latency;
          if (ex.cached) r.cached = true;
          state.busy = false;
          setStatus('Đã có lời giải câu ' + ((r.index || 0) + 1) + '.');
          renderReviewBody();
          updateFooter();
        }).catch(function (e) {
          if (request !== state.abort) return;
          state.busy = false;
          r.warning = 'Không giải thích được: ' + e.message;
          setStatus(e.message, true);
          renderReviewBody();
        });
      });
      actions.appendChild(bExplain);
    }
    var bCopy = btn('Copy', 'small', function () {
      var lines = ['Câu ' + ((r.index || 0) + 1) + ' [' + typeLabel(r.type) + ']', r.q || ''];
      if (r.answerText) lines.push('Đáp án: ' + r.answerText);
      if (r.explanation) lines.push('Lời giải: ' + r.explanation);
      if (r.steps && r.steps.length) lines.push('Các bước:\n' + r.steps.map(function (s, i) { return (i + 1) + '. ' + s; }).join('\n'));
      copyText(lines.join('\n'), 'Đã copy câu ' + ((r.index || 0) + 1) + '.');
    });
    actions.appendChild(bCopy);
    if (q && q.el && q.el.scrollIntoView) {
      actions.appendChild(btn('Tới câu', 'small', function () { q.el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }));
    }
    card.appendChild(actions);
    return card;
  }

  function renderReviewBody(qs) {
    if (!els.reviewBody) return;
    clear(els.reviewBody);
    qs = qs || questionsNow();
    syncQuestions(qs);
    if (!qs.length) {
      els.reviewBody.appendChild(el('div', 'aza-ai-empty', 'Chưa thấy câu hỏi. Mở trang làm bài hoặc xem đáp án và đợi đề tải xong.'));
      return;
    }
    var live = qs[0].live;
    els.reviewBody.appendChild(el('div', 'aza-ai-note',
      (live ? 'Chế độ làm bài: ' : 'Chế độ ôn tập: ') + qs.length + ' câu trên trang. Ưu tiên ngân hàng V4.' +
      (live ? (selecting() ? ' Auto AI: dùng START/STOP trong AUTO. Luyện tập tự nộp sau câu cuối đúng; bài cuộn tự tay nộp.' : ' AI chỉ đề xuất, không tự chọn hay nộp bài. Bật tự chọn trong AUTO.') : ' Câu chưa khớp hoặc độ tương đồng thấp mới gọi AI.')));

    var bCur = btn('🔍 Phân tích câu đang xem', 'primary', function () { analyzeCurrent(); });
    var bAll = btn('⚡ Quét toàn bộ trang (' + qs.length + ' câu)', '', function () { analyzeAllNow(); });
    var bStop = btn('■ Dừng', 'danger', function () {
      if (bridge()?.running()) bridge().stop();
      cancelAnalysis();
      setProgress('');
      setStatus('Đã dừng phân tích.');
      renderReviewBody();
    });
    bCur.disabled = state.busy || !!bridge()?.running();
    bAll.disabled = bCur.disabled || !qs.length;
    bStop.disabled = !bCur.disabled;
    els.reviewBody.appendChild(row(bCur, bAll));
    els.reviewBody.appendChild(bStop);

    if (!state.cfg || !state.cfg.apiKey) {
      els.reviewBody.appendChild(el('div', 'aza-ai-warn', 'Chưa có API Key. Câu khớp ngân hàng vẫn xem được; câu chưa khớp cần cấu hình key trong tab Cấu hình.'));
    }

    if (!state.results.length) {
      els.reviewBody.appendChild(el('div', 'aza-ai-empty', 'Chưa có kết quả. Bấm "Phân tích câu đang xem" hoặc "Quét toàn bộ trang".'));
      return;
    }
    var list = el('div');
    var byId = new Map(qs.map(function (q) { return [q.id, q]; }));
    state.results.forEach(function (r) { list.appendChild(resultCard(r, byId.get(r.id))); });
    els.reviewBody.appendChild(list);
  }

  function setProgress(t) {
    state.progress = t || '';
    var p = document.getElementById('aza-ai-progress-line');
    if (p) { p.textContent = state.progress; p.style.display = state.progress ? '' : 'none'; }
  }

  function upsertResult(r) {
    for (var i = 0; i < state.results.length; i++) {
      var x = state.results[i];
      if ((x.id && x.id === r.id) || (x.index === r.index && x.q === r.q)) {
        if (x.explanation && !r.explanation && x.answerText === r.answerText &&
            AI.questionSignature(x) === AI.questionSignature(r)) {
          r = Object.assign({}, r, {explanation:x.explanation, steps:x.steps, notes:x.notes});
        }
        state.results[i] = r;
        return;
      }
    }
    state.results.push(r);
    state.results.sort(function (a, b) { return (a.index || 0) - (b.index || 0); });
  }

  async function resolveAuto(q, current, signal) {
    if (!bridge()?.running() || signal.aborted || !current()) return false;
    state.busy = true;
    state.current = null;
    state.results = state.results.filter(function (r) {
      return r.id === q.id && r.index === q.index && AI.questionSignature(r) === AI.questionSignature(q);
    });
    hideToast();
    setStatus('Auto AI đang tra câu ' + (q.index + 1) + '…');
    if (state.open) renderReviewBody();
    var commitCache;
    try {
      var r = await AI.analyzeQuestion(q, Object.assign({}, state.cfg, {autoExplainBank:false}), {
        azaApi: window.__AZA4__, fast:true, signal:signal, deferCache:function (save) { commitCache = save; }
      });
      if (!current()) return false;
      var applied = await bridge().applyAutoAnswer(q, r, current);
      if (!current()) return false;
      if (applied && commitCache) commitCache();
      upsertResult(r);
      showToast(q, r);
      setStatus(applied ? 'Đã chọn câu ' + (q.index+1) : 'Không xác nhận được lựa chọn. Auto đã dừng.', !applied);
      return applied;
    } catch (e) {
      if (current()) {
        setStatus(e.message, true);
        showToast(q, {warning:e.message});
        upsertResult({id:q.id, index:q.index, q:q.q, type:q.type, source:'error', error:e.message});
      }
      throw e;
    } finally {
      state.busy = false;
      if (state.open) renderReviewBody();
      updateFooter();
    }
  }

  function analyzeCurrent(autoKey, explainId) {
    if (state.busy || bridge()?.running()) return;
    if (!state.cfg) { setStatus('Đang tải cấu hình...', true); return; }
    var qs = autoKey && !state.open ? null : questionsNow();
    if (qs) syncQuestions(qs);
    var q = !qs ? currentLive() : explainId ? qs.find(function (x) { return x.id === explainId; }) : activeQuestion(qs);
    if (autoKey && liveKey(q) !== autoKey) { followQuestion(q); return; }
    if (!q) { setStatus('Đang đợi câu hiện tại tải xong.', true); return; }
    var request = beginAnalysis();
    if (autoKey) autoRequest = request;
    var cfg = autoKey ? Object.assign({}, state.cfg, { autoExplainBank: false }) : state.cfg;
    setStatus('Đang phân tích câu ' + (q.index + 1) + '...');
    if (qs) renderReviewBody(qs);
    else {
      state.current = null;
      state.results = state.results.filter(function (r) {
        return r.id === q.id && r.index === q.index && AI.questionSignature(r) === AI.questionSignature(q);
      });
    }
    function stillCurrent() {
      if (request !== state.abort) return false;
      if (autoKey) {
        followQuestion(currentLive());
        if (request !== state.abort) return false;
      }
      return true;
    }
    AI.analyzeQuestion(q, cfg, {
      azaApi: window.__AZA4__, signal: request.signal, fast: !!autoKey, explainBank: !!explainId
    }).then(function (r) {
      if (!stillCurrent()) return;
      autoRequest = null;
      state.busy = false;
      upsertResult(r);
      if (autoKey) showToast(q, r);
      if (!r.answerText || (r.source === 'ai' && r.warning)) setStatus(r.warning || 'Chưa có đáp án.', true);
      else setStatus('Xong câu ' + (q.index + 1) + ' · nguồn: ' + (r.source === 'bank' ? 'ngân hàng' : 'AI') + (r.cached ? ' (cache)' : ''));
      setProgress('');
      if (state.open) renderReviewBody();
      updateFooter();
    }).catch(function (e) {
      if (!stillCurrent()) return;
      autoRequest = null;
      state.busy = false;
      upsertResult({ id: q.id, index: q.index, type: q.type, q: q.q, source: 'error', error: e.message, code: e.code });
      if (autoKey) showToast(q, { warning: 'Chưa tra được. Mở bảng AI để xem chi tiết.' });
      setStatus(e.message, true);
      setProgress('');
      if (state.open) renderReviewBody();
      updateFooter();
    });
  }

  function analyzeAllNow() {
    if (state.busy) return;
    if (!state.cfg) { setStatus('Đang tải cấu hình...', true); return; }
    var qs = questionsNow();
    syncQuestions(qs);
    if (!qs.length) { setStatus('Không tìm thấy câu hỏi trên trang.', true); return; }
    var request = beginAnalysis();
    state.results = [];
    setStatus('Bắt đầu quét ' + qs.length + ' câu...');
    setProgress('0/' + qs.length);
    renderReviewBody(qs);
    var done = 0;
    AI.analyzeAll(qs, state.cfg, {
      azaApi: window.__AZA4__,
      signal: request.signal,
      delayMs: 350,
      onProgress: function (p) {
        if (request !== state.abort) return;
        setProgress('Đang xử lý ' + (p.index + 1) + '/' + p.total + '...');
        var line = document.getElementById('aza-ai-progress-line');
        if (line) line.textContent = 'Đang xử lý ' + (p.index + 1) + '/' + p.total + '...';
      },
      onResult: function (r) {
        if (request !== state.abort) return;
        done++;
        upsertResult(r);
        setProgress('Đã xử lý ' + done + '/' + qs.length + '...');
        renderReviewBody();
      }
    }).then(function () {
      if (request !== state.abort) return;
      state.busy = false;
      state.results.sort(function (a, b) { return (a.index || 0) - (b.index || 0); });
      var ok = state.results.filter(function (r) { return r.source !== 'error'; }).length;
      var errs = state.results.filter(function (r) { return r.source === 'error'; }).length;
      setStatus('Xong ' + ok + '/' + qs.length + ' câu' + (errs ? ' · ' + errs + ' lỗi' : '') + '.');
      setProgress('');
      renderReviewBody();
      updateFooter();
    }).catch(function (e) {
      if (request !== state.abort) return;
      state.busy = false;
      setStatus(e.message, true);
      setProgress('');
      renderReviewBody();
      updateFooter();
    });
  }

  function updateBusyUI() {
    if (els.reviewBody) renderReviewBody();
  }

  /* ------------------------------------------------------------------ */
  /* Settings tab                                                        */
  /* ------------------------------------------------------------------ */

  function field(labelText, input) {
    var wrap = el('div');
    wrap.appendChild(el('label', 'aza-ai-field', labelText));
    wrap.appendChild(input);
    return wrap;
  }

  function check(labelText, checked, onChange) {
    var lab = el('label', 'aza-ai-check');
    var inp = document.createElement('input');
    inp.type = 'checkbox'; inp.checked = !!checked;
    inp.onchange = function () { if (onChange) onChange(inp.checked); };
    lab.appendChild(inp);
    lab.appendChild(el('span', '', labelText));
    lab._input = inp;
    return lab;
  }

  var cancelModelLookup;
  function renderSettings() {
    if (!els.settingsBody || !state.cfg) return;
    if (cancelModelLookup) cancelModelLookup();
    clear(els.settingsBody);
    var cfg = state.cfg;
    var preset = AI.getPreset(cfg.provider) || {};

    // Provider
    var sel = el('select', 'aza-ai-sel');
    AI.getProviders().forEach(function (p) {
      var o = document.createElement('option');
      o.value = p.id; o.textContent = p.label;
      if (p.id === cfg.provider) o.selected = true;
      sel.appendChild(o);
    });
    els.settingsBody.appendChild(field('Nhà cung cấp', sel));

    // Key
    var keyIn = el('input', 'aza-ai-in');
    keyIn.type = 'password'; keyIn.autocomplete = 'off'; keyIn.spellcheck = false;
    keyIn.placeholder = preset.requiresKey ? 'Dán API Key vào đây' : 'Không bắt buộc với endpoint tự nhập';
    keyIn.value = cfg.apiKey || '';
    var eye = btn('Hiện', 'small', function () {
      if (keyIn.type === 'password') { keyIn.type = 'text'; eye.textContent = 'Ẩn'; }
      else { keyIn.type = 'password'; eye.textContent = 'Hiện'; }
    });
    var keyWrap = field('API Key (chỉ lưu trên thiết bị, không gửi lên GitHub)', keyIn);
    keyWrap.appendChild(eye);
    els.settingsBody.appendChild(keyWrap);
    {
      var keyNote = el('div', 'aza-ai-note');
      keyNote.appendChild(document.createTextNode('Lấy key tại: '));
      var a = document.createElement('a');
      a.href = preset.keyUrl; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.textContent = preset.keyUrl; a.style.color = '#00e5ff';
      keyNote.hidden = !preset.keyUrl;
      keyNote.appendChild(a);
      els.settingsBody.appendChild(keyNote);
    }

    // Base URL
    var baseIn = el('input', 'aza-ai-in');
    baseIn.type = 'url'; baseIn.autocomplete = 'off'; baseIn.spellcheck = false;
    baseIn.placeholder = preset.baseUrl || 'https://.../v1';
    baseIn.value = cfg.baseUrl || '';
    els.settingsBody.appendChild(field('Base URL (để trống = mặc định của provider)', baseIn));

    // Model
    var modelIn = el('input', 'aza-ai-in');
    modelIn.type = 'text'; modelIn.autocomplete = 'off'; modelIn.spellcheck = false;
    modelIn.placeholder = 'Chọn phía trên hoặc nhập ID model';
    modelIn.value = cfg.model || '';
    var dlId = 'aza-ai-models';
    var dl = document.createElement('datalist'); dl.id = dlId;
    var picker = el('select', 'aza-ai-sel');
    picker.setAttribute('aria-label', 'Chọn model');
    var modelRequest, modelTimer, catalog = [];
    var tierLabel = { free:'Miễn phí', unknown:'Chưa rõ giá', paid:'Trả phí' };
    var summary = el('div', 'aza-ai-note');
    var freeOnly = check('Chỉ miễn phí', false, populateModels);
    function populateModels() {
      var free = catalog.filter(function (m) { return m.tier === 'free'; });
      var list = freeOnly._input.checked ? free : catalog;
      clear(dl);
      clear(picker);
      summary.textContent = catalog.length ? (free.length ? free.length + '/' + catalog.length + ' model miễn phí.' :
        'Không có model được xác nhận miễn phí trong ' + catalog.length + ' model.') + ' Quyền dùng tùy API Key.' :
        'Dán API Key để tự tải model hoặc bấm tải lại.';
      picker.add(new Option('Chọn model (' + list.length + ')', ''));
      list.forEach(function (m) {
        picker.add(new Option(tierLabel[m.tier] + ' · ' + m.id, m.id));
        dl.appendChild(new Option(tierLabel[m.tier], m.id));
      });
      picker.value = list.some(function (m) { return m.id === modelIn.value; }) ? modelIn.value : '';
      if (freeOnly._input.checked && !picker.value) modelIn.value = '';
    }
    populateModels();
    picker.onchange = function () { modelIn.value = picker.value; };
    modelIn.oninput = function () {
      if (freeOnly._input.checked) { freeOnly._input.checked = false; populateModels(); }
      picker.value = modelIn.value;
      if (picker.selectedIndex < 0) picker.selectedIndex = 0;
    };
    var loadSlot = el('div');
    els.settingsBody.appendChild(loadSlot);
    els.settingsBody.appendChild(summary);
    els.settingsBody.appendChild(freeOnly);
    els.settingsBody.appendChild(field('Chọn model', picker));
    modelIn.setAttribute('list', dlId);
    els.settingsBody.appendChild(field('Model (có thể nhập tay)', modelIn));
    els.settingsBody.appendChild(dl);

    // Toggles
    var sendImages = check('Gửi hình ảnh câu hỏi cho AI (nếu model hỗ trợ vision)', cfg.sendImages);
    var autoExplain = check('Tự động nhờ AI giải thích câu khớp ngân hàng (tốn quota)', cfg.autoExplainBank);
    var autoAnalyze = check('Tự phân tích câu đang xem khi mở bảng AI', cfg.autoAnalyze);
    var autoNext = check('Tự tra khi chuyển câu và hiện thông báo nổi (chỉ gọi AI nếu chưa khớp ngân hàng)', cfg.autoNext);
    var persistKey = check('Lưu API Key trên thiết bị (mã hoá AES-GCM). Bỏ chọn = chỉ phiên này', cfg.persistKey);
    els.settingsBody.appendChild(sendImages);
    els.settingsBody.appendChild(autoExplain);
    els.settingsBody.appendChild(autoAnalyze);
    els.settingsBody.appendChild(autoNext);
    els.settingsBody.appendChild(persistKey);

    // Advanced
    var det = document.createElement('details');
    det.appendChild(el('summary', '', 'Nâng cao · timeout, retry, hạn mức, cache'));
    var timeoutIn = el('input', 'aza-ai-in'); timeoutIn.type = 'number'; timeoutIn.min = '5'; timeoutIn.max = '180'; timeoutIn.step = '1'; timeoutIn.value = Math.round(cfg.timeoutMs / 1000);
    var retryIn = el('input', 'aza-ai-in'); retryIn.type = 'number'; retryIn.min = '0'; retryIn.max = '5'; retryIn.step = '1'; retryIn.value = cfg.maxRetries;
    var tempIn = el('input', 'aza-ai-in'); tempIn.type = 'number'; tempIn.min = '0'; tempIn.max = '1.5'; tempIn.step = '0.1'; tempIn.value = cfg.temperature;
    var tokensIn = el('input', 'aza-ai-in'); tokensIn.type = 'number'; tokensIn.min = '128'; tokensIn.max = '8192'; tokensIn.step = '64'; tokensIn.value = cfg.maxTokens;
    var ttlIn = el('input', 'aza-ai-in'); ttlIn.type = 'number'; ttlIn.min = '1'; ttlIn.max = '90'; ttlIn.step = '1'; ttlIn.value = cfg.cacheTtlDays;
    var cacheMaxIn = el('input', 'aza-ai-in'); cacheMaxIn.type = 'number'; cacheMaxIn.min = '20'; cacheMaxIn.max = '3000'; cacheMaxIn.step = '10'; cacheMaxIn.value = cfg.cacheMax;
    var limitIn = el('input', 'aza-ai-in'); limitIn.type = 'number'; limitIn.min = '0'; limitIn.max = '1000000'; limitIn.step = '1'; limitIn.value = cfg.limits[cfg.provider] !== undefined ? cfg.limits[cfg.provider] : (preset.freeLimit || 0);
    det.appendChild(row(field('Timeout (giây)', timeoutIn), field('Số lần retry', retryIn)));
    det.appendChild(row(field('Temperature', tempIn), field('Max tokens', tokensIn)));
    det.appendChild(row(field('Cache TTL (ngày)', ttlIn), field('Cache tối đa (mục)', cacheMaxIn)));
    det.appendChild(field('Hạn mức request/ngày cho ' + preset.label + ' (0 = không giới hạn)', limitIn));
    det.appendChild(el('div', 'aza-ai-note', 'Hạn mức miễn phí chỉ là tham khảo và có thể thay đổi theo provider/tài khoản. Module đếm request theo ngày trên thiết bị này và chặn khi vượt hạn mức; HTTP 429 sẽ tự tạm nghỉ.'));
    els.settingsBody.appendChild(det);

    // Quota
    var q = AI.quota.summary(cfg, cfg.provider);
    var qCard = el('div', 'aza-ai-card');
    qCard.appendChild(el('div', 'aza-ai-label', 'Hạn mức hôm nay (' + q.date + ')'));
    qCard.appendChild(el('div', 'aza-ai-answer', (q.unlimited ? q.used + ' request · không giới hạn' : q.used + '/' + q.limit + ' request · còn ' + q.remaining) + ' · ' + q.tokens + ' token'));
    qCard.appendChild(btn('Đặt lại bộ đếm hạn mức', 'small', function () { AI.quota.reset(cfg.provider); setStatus('Đã đặt lại bộ đếm hạn mức.'); renderSettings(); updateFooter(); }));
    els.settingsBody.appendChild(qCard);

    // Actions
    function readForm() {
      var provider = sel.value;
      var limits = Object.assign({}, state.cfg.limits);
      limits[provider] = Math.max(0, parseInt(limitIn.value, 10) || 0);
      return {
        provider: provider,
        apiKey: keyIn.value.trim(),
        baseUrl: baseIn.value.trim(),
        model: modelIn.value.trim(),
        sendImages: sendImages._input.checked,
        autoExplainBank: autoExplain._input.checked,
        autoAnalyze: autoAnalyze._input.checked,
        autoNext: autoNext._input.checked,
        persistKey: persistKey._input.checked,
        timeoutMs: Math.max(5, parseFloat(timeoutIn.value) || 45) * 1000,
        maxRetries: Math.max(0, parseInt(retryIn.value, 10) || 0),
        temperature: parseFloat(tempIn.value) || 0,
        maxTokens: parseInt(tokensIn.value, 10) || 1400,
        cacheTtlDays: parseInt(ttlIn.value, 10) || 7,
        cacheMax: parseInt(cacheMaxIn.value, 10) || 400,
        limits: limits
      };
    }

    var bSave = btn('💾 Lưu cấu hình', 'primary', function () {
      var patch = readForm();
      setStatus('Đang lưu cấu hình...');
      AI.saveConfig(patch).then(function (next) {
        state.cfg = next;
        setStatus('Đã lưu cấu hình (mã hoá trên thiết bị).');
        renderAll();
        updateFooter();
      }).catch(function (e) {
        setStatus(e.message, true);
      });
    });

    var bTest = btn('🔌 Kiểm tra kết nối', '', function () {
      var patch = readForm();
      if (!patch.model) { setStatus('Hãy chọn model trước khi kiểm tra kết nối.', true); return; }
      setStatus('Đang lưu và kiểm tra kết nối...');
      bTest.disabled = true;
      AI.saveConfig(patch).then(function (next) {
        state.cfg = next;
        // Avoid re-rendering here: it can start a background lookup and make
        // the connection test wait behind a second request.
        updateFooter();
        return AI.testConnection(next);
      }).then(function (r) {
        bTest.disabled = false;
        setStatus('✓ Kết nối OK · ' + r.latency + 'ms · ' + r.model + ' · "' + (r.reply || '').slice(0, 40) + '"');
        updateFooter();
      }).catch(function (e) {
        bTest.disabled = false;
        setStatus('✗ ' + e.message, true);
        updateFooter();
      });
    });

    cancelModelLookup = function () {
      clearTimeout(modelTimer);
      if (modelRequest) modelRequest.abort();
      modelRequest = null;
      bModels.disabled = false;
    };
    function resetModels() {
      cancelModelLookup();
      modelIn.value = '';
      catalog = [];
      freeOnly._input.checked = false;
      populateModels();
      setStatus('');
    }
    // Only key entry schedules discovery. Do not send a saved key to a URL
    // while it is being edited; a manual reload is available at any time.
    baseIn.oninput = resetModels;
    keyIn.oninput = function () {
      resetModels();
      if (keyIn.value.trim() && (baseIn.value.trim() || AI.getPreset(sel.value).baseUrl)) {
        modelTimer = setTimeout(loadModels, 550);
      }
    };
    var bModels = btn('📥 Tải danh sách model theo API Key', '', loadModels);
    function loadModels() {
      if (!picker.isConnected || !state.open || state.tab !== 'settings') return;
      cancelModelLookup();
      var patch = readForm();
      var request = modelRequest = new AbortController();
      bModels.disabled = true;
      setStatus('Đang tải danh sách model...');
      AI.fetchModelCatalog(patch, request.signal).then(function (list) {
        if (request !== modelRequest || !picker.isConnected) return;
        bModels.disabled = false;
        catalog = list;
        populateModels();
        if (!list.length) { setStatus('Provider không trả về model nào.', true); return; }
        setStatus('Đã tải ' + list.length + ' model. Chọn model rồi lưu cấu hình.');
      }).catch(function (e) {
        if (request !== modelRequest || !picker.isConnected) return;
        bModels.disabled = false;
        setStatus('Không tải được model: ' + e.message, true);
      });
    }

    loadSlot.appendChild(bModels);
    els.settingsBody.appendChild(bSave);
    els.settingsBody.appendChild(bTest);

    var bClearKey = btn('Xoá API Key', 'danger', function () {
      AI.saveConfig({ apiKey: '' }).then(function (next) {
        state.cfg = next;
        setStatus('Đã xoá API Key.');
        renderAll();
        updateFooter();
      }).catch(function (e) { setStatus(e.message, true); });
    });
    var bClearCfg = btn('Xoá toàn bộ cấu hình AI', 'danger', function () {
      AI.clearConfig().then(function () {
        return AI.getConfig();
      }).then(function (next) {
        state.cfg = next;
        setStatus('Đã xoá cấu hình AI. API Key cũng đã bị xoá khỏi thiết bị.');
        renderAll();
        updateFooter();
      }).catch(function (e) { setStatus(e.message, true); });
    });
    els.settingsBody.appendChild(row(bClearKey, bClearCfg));

    els.settingsBody.appendChild(el('div', 'aza-ai-note',
      'Bảo mật: API Key chỉ nằm trong localStorage/sessionStorage của trình duyệt (mã hoá AES-GCM khi có WebCrypto), không có key nào trong mã nguồn và không được gửi lên GitHub. Không chia sẻ thiết bị đang lưu key.'));

    // Khi đổi provider: điền lại preset gợi ý (không tự lưu).
    sel.onchange = function () {
      var p = AI.getPreset(sel.value) || {};
      baseIn.placeholder = p.baseUrl || 'https://.../v1';
      keyNote.hidden = !p.keyUrl;
      a.href = a.textContent = p.keyUrl || '';
      keyIn.placeholder = p.requiresKey ? 'Dán API Key vào đây' : 'Không bắt buộc với endpoint tự nhập';
      keyIn.type = 'password'; eye.textContent = 'Hiện';
      keyIn.value = sel.value === cfg.provider ? cfg.apiKey : '';
      baseIn.value = sel.value === cfg.provider ? cfg.baseUrl : '';
      resetModels();
      limitIn.value = state.cfg.limits[sel.value] !== undefined ? state.cfg.limits[sel.value] : (p.freeLimit || 0);
    };
  }

  /* ------------------------------------------------------------------ */
  /* Cache tab                                                           */
  /* ------------------------------------------------------------------ */

  function renderCache() {
    if (!els.cacheBody || !state.cfg) return;
    clear(els.cacheBody);
    var s = AI.cache.stats();
    var cfg = state.cfg;
    var card = el('div', 'aza-ai-card');
    card.appendChild(el('div', 'aza-ai-label', 'Số mục cache'));
    card.appendChild(el('div', 'aza-ai-answer', s.entries + ' mục · ' + (s.bytes / 1024).toFixed(1) + ' KB'));
    card.appendChild(el('div', 'aza-ai-note', 'TTL ' + cfg.cacheTtlDays + ' ngày · tối đa ' + cfg.cacheMax + ' mục. Cache giúp tiết kiệm quota khi xem lại cùng câu.'));
    els.cacheBody.appendChild(card);
    els.cacheBody.appendChild(btn('🗑 Xoá cache', 'danger', function () {
      AI.cache.clear();
      setStatus('Đã xoá cache AI.');
      renderCache();
    }));
    els.cacheBody.appendChild(btn('Đặt lại bộ đếm hạn mức hôm nay', '', function () {
      AI.quota.reset();
      setStatus('Đã đặt lại bộ đếm hạn mức.');
      renderCache();
      updateFooter();
    }));
    els.cacheBody.appendChild(el('div', 'aza-ai-note', 'Cache chỉ lưu kết quả phân tích trên thiết bị này, không gửi đi đâu. Xoá cache không xoá API Key.'));
  }

  /* ------------------------------------------------------------------ */
  /* Shell                                                               */
  /* ------------------------------------------------------------------ */

  function switchTab(tab) {
    if (tab !== 'settings' && cancelModelLookup) cancelModelLookup();
    state.tab = tab;
    ['review', 'settings', 'cache'].forEach(function (t) {
      if (els.tabs[t]) els.tabs[t].classList.toggle('on', t === tab);
      if (els.panes[t]) els.panes[t].hidden = t !== tab;
    });
    if (tab === 'review') renderReviewBody();
    else if (tab === 'settings') renderSettings();
    else if (tab === 'cache') renderCache();
  }

  function renderAll() {
    if (!state.cfg) return;
    if (bridge() && AI.isReviewPage(location, document)) bridge().reconcile(questionsNow());
    followQuestion(currentLive(), !bridge()?.running());
    switchTab(state.tab);
    updateFooter();
  }

  function setOpen(open) {
    if (!open && cancelModelLookup) cancelModelLookup();
    state.open = !!open;
    if (els.panel) els.panel.hidden = !state.open;
    if (els.fab) els.fab.textContent = state.open ? '✕' : '🤖';
    if (state.open) {
      switchTab(state.tab);
      updateFooter();
      if (state.tab === 'review' && state.cfg && state.cfg.autoAnalyze && AI.canAnalyze(location, document) && !state.results.length && !state.busy) {
        analyzeCurrent();
      }
    }
  }

  function toggle() { setOpen(!state.open); }

  function shutdown() {
    cancelAnalysis();
    clearTimeout(followTimer);
    clearTimeout(toastTimer);
    hideToast();
    setOpen(false);
    if (bridge()?.running()) bridge().stop();
    var v4 = document.querySelector('.aza-ui:not(.aza-ai-ui)');
    if (v4) v4.classList.remove('open');
    var splash = document.querySelector('.aza-splash');
    if (splash) splash.remove();
    followed = '';
    window.dispatchEvent(new Event('aza-tool-shutdown'));
  }

  function buildShell() {
    var style = document.createElement('style');
    style.id = 'aza-ai-style';
    style.textContent = css;
    document.head.appendChild(style);

    var root = document.createElement('div');
    root.id = ROOT_ID;
    root.className = 'aza-ui aza-ai-ui';
    document.body.appendChild(root);
    els.root = root;

    els.toast = el('div', 'aza-ai-toast');
    els.toast.hidden = true;
    els.toast.setAttribute('role', 'status');
    els.toast.setAttribute('aria-live', 'polite');
    els.toast.setAttribute('aria-atomic', 'true');
    root.appendChild(els.toast);

    var fab = el('button', 'aza-ai-fab', '🤖');
    fab.type = 'button';
    fab.title = 'Azota AI V5';
    fab.setAttribute('aria-label', 'Mở bảng AI');
    fab.onclick = toggle;
    root.appendChild(fab);
    els.fab = fab;

    var panel = el('div', 'aza-ai-panel');
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Azota AI V5');
    root.appendChild(panel);
    els.panel = panel;

    var head = el('div', 'aza-ai-head');
    els.dot = el('span', 'aza-ai-dot');
    head.appendChild(els.dot);
    head.appendChild(el('div', 'aza-ai-title', 'AZOTA//AI V5'));
    var stopTool = el('button', 'aza-ai-stop', 'Tắt tool');
    stopTool.type = 'button'; stopTool.title = 'Đóng bảng AI và menu V4, không tải lại trang';
    stopTool.onclick = shutdown;
    head.appendChild(stopTool);
    var x = el('button', 'aza-ai-x', '✕');
    x.type = 'button'; x.onclick = function () { setOpen(false); };
    head.appendChild(x);
    panel.appendChild(head);

    var tabs = el('div', 'aza-ai-tabs');
    els.tabs = {};
    [['review', 'Phân tích'], ['settings', 'Cấu hình'], ['cache', 'Cache']].forEach(function (t) {
      var b = el('button', 'aza-ai-tab', t[1]);
      b.type = 'button';
      b.onclick = function () { switchTab(t[0]); };
      tabs.appendChild(b);
      els.tabs[t[0]] = b;
    });
    panel.appendChild(tabs);

    var body = el('div', 'aza-ai-body');
    els.panes = {};
    ['review', 'settings', 'cache'].forEach(function (t) {
      var pane = el('div');
      pane.hidden = t !== state.tab;
      body.appendChild(pane);
      els.panes[t] = pane;
      if (t === 'review') { els.reviewBody = pane; }
      if (t === 'settings') { els.settingsBody = pane; }
      if (t === 'cache') { els.cacheBody = pane; }
    });
    panel.appendChild(body);

    var status = el('div', 'aza-ai-progress');
    status.id = 'aza-ai-progress-line';
    status.style.display = 'none';
    panel.appendChild(status);

    var foot = el('div', 'aza-ai-foot');
    panel.appendChild(foot);
    els.foot = foot;

    // Dòng trạng thái riêng (xuống dòng được để đọc hết lỗi trên mobile).
    var statusLine = el('div', 'aza-ai-status');
    panel.appendChild(statusLine);
    els.status = statusLine;

    // Escape đóng panel.
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.open) setOpen(false);
    });

    // Ẩn FAB/panel khi V4 đang hiện intro (giữ nguyên trải nghiệm intro 100%).
    function syncSplash() {
      var sp = document.querySelector('.aza-splash');
      root.style.visibility = sp ? 'hidden' : 'visible';
    }
    syncSplash();
    var obs = new MutationObserver(function () { syncSplash(); });
    obs.observe(document.body, { childList: true, subtree: false });
    setInterval(syncSplash, 1000);

    var refreshTimer, scrollTimer;
    window.addEventListener('aza-auto-finished', function () {
      AI.invalidateScan();
      if (state.open) renderReviewBody();
    });
    window.addEventListener('aza-auto-wrong', function () {
      hideToast();
      state.results = [];
      setStatus('Azota báo sai. Auto đã dừng.', true);
      if (state.open) renderReviewBody();
    });
    window.addEventListener('aza-auto-ai', function () {
      cancelAnalysis();
      followQuestion(null, true);
      if (state.cfg) {
        followQuestion(currentLive(), !bridge()?.running());
        if (state.open) renderReviewBody();
      }
    });
    function refresh() {
      AI.invalidateScan();
      if (bridge()?.running()) return;
      var live = currentLive();
      if (bridge() && (live || AI.isReviewPage(location, document))) {
        if (bridge().reconcile(live ? [live] : questionsNow())) {
          hideToast();
          state.results = [];
          if (state.open) renderReviewBody();
        }
      }
      if ((state.open && state.tab === 'review') || (state.busy && state.abort !== autoRequest)) {
        var qs = questionsNow();
        if (syncQuestions(qs)) renderReviewBody(qs);
      }
      followQuestion(live);
    }
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !e.defaultPrevented) shutdown();
    });
    window.addEventListener('scroll', function (e) {
      if (!following() || !AI.isLivePage(location, document)) return;
      if (e.target.closest && e.target.closest('.aza-ui')) return;
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(refresh, 20);
    }, { capture: true, passive: true });
    new MutationObserver(function (records) {
      if (refreshTimer || !state.cfg) return;
      if (!state.busy && (!state.open || state.tab !== 'review') && !followed &&
          !(following() && AI.isLivePage(location, document)) && !AI.isReviewPage(location, document)) return;
      if (!records.some(function (r) {
        var target = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        if (!target || target.closest('.aza-ui,.aza-splash,.aza-badge')) return false;
        return r.type !== 'characterData' || !/^\s*\d{1,2}:\d{2}(?::\d{2})?\s*$/.test(r.target.data);
      })) return;
      refreshTimer = setTimeout(function () {
        refreshTimer = null;
        refresh();
      }, 20);
    }).observe(document.body, { childList: true, characterData: true, subtree: true,
      attributes: true, attributeFilter: ['hidden', 'aria-busy', 'aria-hidden', 'src', 'data-sticky-question-id'] });

    window.__AZA5_AI_UI__ = {
      resolveAuto: resolveAuto,
      toggle: toggle,
      open: function () { setOpen(true); },
      close: function () { setOpen(false); },
      shutdown: shutdown,
      state: state
    };
  }

  function init() {
    if (!document.body) { setTimeout(init, 50); return; }
    buildShell();
    AI.getConfig().then(function (cfg) {
      state.cfg = cfg;
      renderAll();
      // Mặc định không tự gọi AI khi mở panel; người dùng bấm nút.
    }).catch(function (e) {
      state.cfg = AI._internals.normalizeConfig({});
      renderAll();
      setStatus('Không đọc được cấu hình cũ: ' + e.message, true);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
