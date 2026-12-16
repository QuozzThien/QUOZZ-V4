export function memStorage() {
  const m = new Map();
  return {
    getItem(k) { return m.has(String(k)) ? m.get(String(k)) : null; },
    setItem(k, v) { m.set(String(k), String(v)); },
    removeItem(k) { m.delete(String(k)); },
    clear() { m.clear(); },
    key(i) { return [...m.keys()][i] ?? null; },
    get length() { return m.size; },
    _map: m
  };
}

export function jsonResponse(obj, { status = 200, headers = {} } = {}) {
  const text = typeof obj === 'string' ? obj : JSON.stringify(obj);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    text: async () => text,
    json: async () => JSON.parse(text)
  };
}

export function scriptedFetch(steps) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url: String(url), init, body: init && init.body ? init.body : null });
    const step = steps.length > 1 ? steps.shift() : steps[0];
    if (!step) throw new Error('unexpected fetch');
    if (typeof step === 'function') return step(url, init);
    if (step instanceof Error) throw step;
    return step;
  };
  fn.calls = calls;
  return fn;
}

export function openAIResponse(content, { model = 'llama-3.3-70b-versatile', total = 123 } = {}) {
  return jsonResponse({
    model,
    choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 80, completion_tokens: 43, total_tokens: total }
  });
}

export function geminiResponse(content, { model = 'gemini-2.0-flash', total = 111 } = {}) {
  return jsonResponse({
    modelVersion: model,
    candidates: [{ content: { parts: [{ text: content }] }, finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: 60, candidatesTokenCount: 51, totalTokenCount: total }
  });
}
