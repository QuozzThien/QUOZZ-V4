// Installed by build-v5 inside V4's closure, before start() loads the bank.
const autoAI = (() => {
  const AI = window.AZA_AI;
  let active = false, lastPick = null;
  const enabled = () => active && autoUnlocked && !autoRunning;

  function install(box, startButton, stopButton) {
    const mode = btn('', () => {
      if (!autoUnlocked) return;
      if (autoRunning) { logAuto('Bấm STOP để dừng Auto V4 trước.'); return; }
      setMode(!active);
    });
    const note = h('div', 'aza-note', 'Auto AI chỉ chọn câu đang xem và lưu đáp án AI. Bạn tự chuyển câu và nộp bài.');
    const v4Note = box.firstElementChild;
    function paintMode() {
      mode.textContent = active ? '🤖 Auto AI – tự chọn: BẬT' : '🤖 Auto AI: Chỉ hiện đáp án';
      mode.classList.toggle('go', active);
      mode.setAttribute('aria-pressed', String(active));
      startButton.disabled = bAutoMode.disabled = v4Note.hidden = active;
    }
    function setMode(next) {
      if (active === next) return;
      active = next;
      blockedHref = location.href;
      paintMode();
      logAuto(active ? 'Auto AI đang theo dõi câu hiện tại.' : 'Đã tắt Auto AI.');
      window.dispatchEvent(new Event('aza-auto-ai'));
    }
    box.prepend(mode, note);
    stopButton.addEventListener('click', () => setMode(false));
    box.lastElementChild.addEventListener('click', () => setMode(false));
    paintMode();
  }

  // V4's legacy importer discards short stems and strips units from short
  // answers. Tagged entries have already been read directly from the page.
  const text = x => typeof x === 'string' && !!x.trim();
  function readTagged(r, out) {
    if (r.ai !== 'pending' && r.ai !== 'verified') return false;
    if (!text(r.q)) return true;
    const it = { type:r.type, q:r.q, ai:r.ai, parts:[r.q], imageKey:r.imageKey || '' };
    if (r.type === 'sa' && Array.isArray(r.answers) && r.answers.length === 1 && text(r.answers[0])) {
      it.ans = r.answers.slice();
    } else if (r.type === 'mc' && Array.isArray(r.opts) && r.opts.length >= 2 && r.opts.every(text) &&
        Array.isArray(r.a) && r.a.length && r.a.every(i => Number.isInteger(i) && i >= 0 && i < r.opts.length)) {
      it.opts = r.opts.slice(); it.a = r.a.slice();
      it.parts.push(...it.opts);
    } else if (r.type === 'tf' && Array.isArray(r.stmts) && r.stmts.length &&
        r.stmts.every(s => s && text(s.t) && typeof s.v === 'boolean')) {
      it.st = r.stmts.map(s => ({t:s.t, v:s.v}));
      it.parts.push(...it.st.map(s => s.t));
    } else return true;
    out.push(it);
    return true;
  }

  function taggedRaw(it) {
    const data = it.type === 'mc' ? {opts:it.opts, a:it.a} :
      it.type === 'tf' ? {stmts:it.st} : {answers:it.ans};
    return {type:it.type, q:it.q, ai:it.ai, imageKey:it.imageKey, ...data};
  }

  function matches(it, q) {
    if (it.type !== q.type || it.q !== q.q || (it.imageKey || '') !== (q.imageKey || '')) return null;
    return AI.alignBankItem({...q, live:true}, it);
  }

  function exact(q) {
    for (const it of BK) {
      const hit = matches(it, q);
      if (hit) return hit;
    }
    return null;
  }

  function persist(next) {
    try {
      localStorage.setItem('apa_bank', JSON.stringify(next));
    } catch (_) {
      logAuto('Không lưu được ngân hàng. Kiểm tra bộ nhớ trình duyệt.');
      return false;
    }
    userBank = next;
    bankCount = loadBank(next);
    cache.clear(); matched.clear(); missed.clear(); lastPaintKey = '';
    renderStats();
    schedule();
    return true;
  }

  function save(q, r) {
    const entry = {type:q.type, q:q.q, ai:'pending', imageKey:q.imageKey};
    if (q.type === 'mc') {
      entry.opts = q.options.map(o => o.text);
      entry.a = r.answer;
    } else if (q.type === 'tf') {
      entry.stmts = q.statements.map(s => ({t:s.text, v:r.answer[s.label]}));
    } else entry.answers = [r.answerText];
    const rows = store.get('apa_bank', null);
    if (rows !== null && !Array.isArray(rows)) return false;
    const bank = rows || userBank;
    const candidate = canon([entry])[0];
    if (!candidate) return false;
    const fp = fingerprint(candidate);
    if (canon(bank).some(it => fingerprint(it) === fp)) return false;
    return persist(bank.concat(entry));
  }

  const selection = '.selected-answer,[aria-pressed="true"],[aria-checked="true"],[aria-selected="true"],input:checked';
  const selected = el => el.matches(selection) || !!el.querySelector(selection);
  function usable(el) {
    if (!el || !el.isConnected || el.closest('[hidden],[inert],[disabled],[aria-disabled="true"],[aria-hidden="true"],.aza-ui')) return false;
    if (el.form && el.type === 'submit') return false;
    for (let p = el; p; p = p.parentElement) {
      const style = getComputedStyle(p);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
    }
    return true;
  }

  function targets(q, r, inspecting = false) {
    const a = r.answer;
    if (!a || q.incompleteTF || r.warning || (r.source === 'ai' && q.images.length > r.images)) return null;
    const parsed = r.source === 'ai' && AI.finalAnswer(r.raw, q);
    if (q.type === 'sa') {
      const inputs = q.el.querySelectorAll('input:not([type]),input[type="text"],input[type="number"],textarea,[contenteditable="true"]');
      const input = inputs[0];
      const value = Array.isArray(a) && a.length === 1 ? a[0] : a;
      if (inputs.length !== 1 || !text(value) || (!inspecting && (input.readOnly || !usable(input)))) return null;
      if (parsed && !['string','number'].includes(typeof parsed.answer)) return null;
      const read = () => 'value' in input ? input.value : input.textContent;
      if (!inspecting && (read() || (input.maxLength > 0 && value.length > input.maxLength))) return null;
      return {input, value, confirmed: () => input.isConnected && read() === value && input.validity?.valid !== false};
    }
    const rows = q.type === 'tf' ? q.statements : q.options;
    if (q.controls.length !== rows.length || new Set(rows.map(o => o.label)).size !== rows.length) return null;
    let all, picks;
    if (q.type === 'tf') {
      if (!rows.every(o => typeof a[o.label] === 'boolean')) return null;
      all = q.controls.flat();
      picks = q.controls.map((pair,i) => {
        const wanted = a[rows[i].label] ? 'đúng' : 'sai';
        const found = pair.filter(b => b.textContent.trim().toLowerCase() === wanted);
        return found.length === 1 ? found[0] : null;
      });
    } else {
      if (!Array.isArray(a) || !a.length) return null;
      if (a.length > 1 && !q.controls.every(row => row.querySelector('input[type="checkbox"],[role="checkbox"]'))) return null;
      if (parsed) {
        const labels = String(parsed.answer).toUpperCase().split(/\s*[,;&/]\s*/).map(x => x.trim());
        if (labels.length !== a.length || labels.some((label,i) => rows[a[i]]?.label !== label)) return null;
      }
      all = q.controls.map((row,i) => {
        const buttons = [...row.querySelectorAll('button,[role="button"]')].filter(b => b.textContent.trim().toUpperCase() === rows[i].label);
        if (buttons.length === 1) return buttons[0];
        const inputs = row.querySelectorAll('input[type="radio"],input[type="checkbox"]');
        return !buttons.length && inputs.length === 1 ? inputs[0] : null;
      });
      picks = a.map(i => all[i]);
    }
    if (all.some(b => !b) || picks.some(b => !b)) return null;
    if (!inspecting && (picks.some(b => !usable(b)) || selected(q.el))) return null;
    const chosen = b => selected(b) || (q.type === 'mc' && selected(q.controls[all.indexOf(b)]));
    const confirmed = (count = picks.length) => all.every(b =>
      b.isConnected && chosen(b) === picks.slice(0,count).includes(b));
    return {picks, chosen, confirmed};
  }

  function retryShown(q) {
    const scope = q.el.closest('main,[role="main"],app-take-training') || q.el.parentElement;
    if (!scope) return false;
    return [...scope.querySelectorAll('button')].some(b =>
      b.textContent.trim() === 'Thử lại' && usable(b) &&
      !b.closest('aside,nav,.item-answer,.aza-splash,[role="dialog"],[role="alert"],[role="status"]') &&
      (b.parentElement === scope || b.matches('[azt-track-service^="take-training"],button.btn-primary:not(.btn-sm)')));
  }

  async function applyAutoAnswer(q, r, isCurrent) {
    const valid = () => enabled() && q.live && q.el.isConnected && isCurrent();
    if (!valid() || retryShown(q)) return false;
    const plan = targets(q, r);
    if (!plan) return false;
    if (plan.input) {
      const input = plan.input;
      if ('value' in input) input.value = plan.value;
      else input.textContent = plan.value;
      input.dispatchEvent(new Event('input', {bubbles:true}));
      if (!valid()) return false;
      input.dispatchEvent(new Event('change', {bubbles:true}));
    } else {
      for (const [index,b] of plan.picks.entries()) {
        if (!valid() || !usable(b) || !plan.confirmed(index)) return false;
        b.click();
        if (!plan.chosen(b)) await sleep(90);
        if (!plan.chosen(b)) return false;
      }
    }
    await sleep(25);
    if (!valid() || !plan.confirmed()) return false;
    const pending = r.source === 'ai' ? save(q, r) : r.match?.item.ai === 'pending';
    if (pending) {
      r.ai = 'pending';
      lastPick = {id:q.id, step:q.index, path:location.pathname, signature:AI.questionSignature(q)};
    }
    logAuto('Câu ' + (q.index+1) + ': đã chọn' + (pending ? ' · AI chưa xác minh' : r.source === 'ai' ? ' · chưa lưu' : ' · ngân hàng'));
    return true;
  }

  function grade(q, item) {
    if (q.live) {
      if (!lastPick || location.pathname !== lastPick.path || q.id !== lastPick.id || q.index !== lastPick.step ||
          lastPick.signature !== AI.questionSignature(q) || AI.currentStep(document) !== q.index+1) return '';
      if (!targets(q, AI.formatBankAnswer(item), true)?.confirmed()) return '';
      return retryShown(q) ? 'mismatch' : '';
    }
    if (q.official.kind !== q.type) return '';
    if (q.type === 'sa') {
      const clean = x => x.trim().toLowerCase().replace(/(\d),(\d)/g,'$1.$2');
      return q.official.answers.some(x => clean(x) === clean(item.ans[0])) ? 'match' : 'mismatch';
    }
    const result = AI.formatBankAnswer(item);
    const status = AI.compareWithOfficial(result, q).status;
    if (status === 'match' && q.type === 'tf' && Object.keys(q.official.values).length !== q.statements.length) return '';
    return status;
  }

  function reconcile(questions) {
    if (questions[0]?.live && (!lastPick || lastPick.id !== questions[0].id || !retryShown(questions[0]))) return false;
    if (!questions.length || !userBank.some(r => r?.ai === 'pending')) return false;
    const bank = store.get('apa_bank', null);
    if (!Array.isArray(bank)) return false;
    const wrong = [];
    let changed = false;
    const next = bank.flatMap(raw => {
      if (raw?.ai !== 'pending') return [raw];
      const it = canon([raw])[0];
      if (!it) return [raw];
      for (const q of questions) {
        const hit = matches(it,q);
        if (!hit) continue;
        const status = grade(q,hit);
        if (status === 'mismatch') { changed = true; wrong.push(q); return []; }
        if (status === 'match') { changed = true; return [{...raw, ai:'verified'}]; }
      }
      return [raw];
    });
    if (!changed || !persist(next)) return false;
    wrong.forEach(q => AI.cache.removeAnswers(q));
    if (wrong.length) logAuto('Đã loại ' + wrong.length + ' đáp án AI sai.');
    lastPick = null;
    return !!wrong.length;
  }

  return {install, enabled, exact, readTagged, toRaw:taggedRaw, applyAutoAnswer, reconcile};
})();
