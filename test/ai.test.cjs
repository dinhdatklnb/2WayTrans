// node --test test/   — kiểm phần dựng yêu cầu / bóc trả lời của Dịch AI, không gọi mạng.
const test = require('node:test');
const assert = require('node:assert/strict');
const AI = require('../ext/ai.js');

const fakeFetch = (status, body) => async (url, init) => ({ ok: status >= 200 && status < 300, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)), _url: url, _init: init });

test('anthropic: đúng header, system prompt, bóc content text', async () => {
  const calls = [];
  const f = async (url, init) => { calls.push({ url, init }); return (await fakeFetch(200, { content: [{ type: 'text', text: '  Hello there  ' }], stop_reason: 'end_turn' })()); };
  const out = await AI.translate({ provider: 'anthropic', key: 'sk-ant-x', model: '' }, 'Chào bạn', 'vi', 'en', f);
  assert.equal(out, 'Hello there');
  const { url, init } = calls[0];
  assert.equal(url, 'https://api.anthropic.com/v1/messages');
  assert.equal(init.headers['x-api-key'], 'sk-ant-x');
  assert.equal(init.headers['anthropic-dangerous-direct-browser-access'], 'true');
  const body = JSON.parse(init.body);
  assert.equal(body.model, 'claude-sonnet-5-5'); // mặc định khi model trống
  assert.match(body.system, /from Vietnamese to English/);
  assert.equal(body.messages[0].content, 'Chào bạn');
});

test('anthropic: refusal → lỗi tiếng Việt', async () => {
  await assert.rejects(
    AI.translate({ provider: 'anthropic', key: 'k' }, 'x', 'vi', 'en', fakeFetch(200, { content: [], stop_reason: 'refusal' })),
    /từ chối/,
  );
});

test('openai/gemini/openrouter: chat completions, Bearer, bóc choices', async () => {
  for (const [provider, host] of [['openai', 'api.openai.com'], ['gemini', 'generativelanguage.googleapis.com'], ['openrouter', 'openrouter.ai']]) {
    let seen;
    const f = async (url, init) => { seen = { url, init }; return fakeFetch(200, { choices: [{ message: { role: 'assistant', content: 'Hi' } }] })(); };
    const out = await AI.translate({ provider, key: 'K', model: 'm-1' }, 'Chào', 'vi', 'en', f);
    assert.equal(out, 'Hi');
    assert.ok(seen.url.includes(host), provider);
    assert.equal(seen.init.headers.authorization, 'Bearer K');
    const body = JSON.parse(seen.init.body);
    assert.equal(body.model, 'm-1');
    assert.equal(body.messages[0].role, 'system');
    assert.equal(body.messages[1].content, 'Chào');
  }
});

test('openai: model trống → báo chưa nhập model, không gọi mạng', async () => {
  let called = false;
  await assert.rejects(AI.translate({ provider: 'openai', key: 'K', model: '' }, 'x', 'vi', 'en', async () => { called = true; }), /model/);
  assert.equal(called, false);
});

test('deepl: key :fx → api-free, mã ngôn ngữ EN-US, bóc translations', async () => {
  let seen;
  const f = async (url, init) => { seen = { url, init }; return fakeFetch(200, { translations: [{ detected_source_language: 'VI', text: 'See you' }] })(); };
  const out = await AI.translate({ provider: 'deepl', key: 'abc:fx' }, 'Hẹn gặp', 'vi', 'en', f);
  assert.equal(out, 'See you');
  assert.equal(seen.url, 'https://api-free.deepl.com/v2/translate');
  assert.equal(seen.init.headers.authorization, 'DeepL-Auth-Key abc:fx');
  const body = JSON.parse(seen.init.body);
  assert.deepEqual(body.text, ['Hẹn gặp']);
  assert.equal(body.source_lang, 'VI');
  assert.equal(body.target_lang, 'EN-US');
  // key Pro → api.deepl.com; zh-Hant target
  assert.equal(AI.request({ provider: 'deepl', key: 'abc' }, 'x', 'en', 'zh-Hant').url, 'https://api.deepl.com/v2/translate');
  assert.equal(JSON.parse(AI.request({ provider: 'deepl', key: 'abc' }, 'x', 'en', 'zh-Hant').init.body).target_lang, 'ZH-HANT');
});

test('lỗi HTTP → câu tiếng Việt đúng loại', async () => {
  const run = (provider, status, body) => AI.translate({ provider, key: 'K', model: 'm' }, 'x', 'vi', 'en', fakeFetch(status, body));
  await assert.rejects(run('openai', 401, { error: { message: 'Incorrect API key provided', type: 'invalid_request_error' } }), /key không đúng/);
  await assert.rejects(run('openai', 429, { error: { message: 'You exceeded your current quota', code: 'insufficient_quota' } }), /hết tiền/);
  await assert.rejects(run('gemini', 400, [{ error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } }]), /key không đúng/); // mảng ở gốc
  await assert.rejects(run('deepl', 456, ''), /hết hạn mức ký tự/);
  await assert.rejects(run('anthropic', 529, '{"error":{"message":"overloaded"}}'), /máy chủ đang lỗi/);
  await assert.rejects(AI.translate({ provider: 'openrouter', key: 'K', model: 'm' }, 'x', 'vi', 'en', async () => { throw new TypeError('Failed to fetch'); }), /Không kết nối/);
});

test('thiếu key / nhà cung cấp lạ', async () => {
  await assert.rejects(AI.translate({ provider: 'openai', key: '' }, 'x', 'vi', 'en'), /Chưa có API key/);
  assert.throws(() => AI.request({ provider: 'bing', key: 'k' }, 'x', 'vi', 'en'), /Không biết nhà cung cấp/);
});

test('system prompt giữ định dạng và chỉ trả bản dịch', () => {
  const p = AI.systemPrompt('en', 'vi');
  assert.match(p, /English to Vietnamese/);
  assert.match(p, /ONLY the translation/);
  assert.match(p, /line breaks/);
});

test('models: yêu cầu đúng host/header, OpenRouter không cần key, DeepL không có', async () => {
  assert.equal(AI.modelsRequest('anthropic', 'k').init.headers['x-api-key'], 'k');
  assert.match(AI.modelsRequest('openai', 'k').url, /api\.openai\.com\/v1\/models/);
  assert.match(AI.modelsRequest('gemini', 'k').url, /v1beta\/openai\/models/);
  assert.equal(AI.modelsRequest('openrouter', '').init.headers.authorization, undefined);
  assert.equal(AI.modelsRequest('deepl', 'k'), null);
  assert.deepEqual(await AI.listModels('deepl', 'k'), []);
  await assert.rejects(AI.listModels('openai', '', async () => { throw new Error('no'); }), /Dán API key/);
  const or = await AI.listModels('openrouter', '', fakeFetch(200, { data: [{ id: 'b/x:batch', name: 'B batch' }, { id: 'a/img', name: 'Img', architecture: { output_modalities: ['image'] } }, { id: 'z/zeta', name: 'Zeta' }, { id: 'a/alpha', name: 'Alpha' }] }));
  assert.deepEqual(or.map((m) => m.id), ['a/alpha', 'z/zeta']);
});

test('models: lọc OpenAI / Gemini / Anthropic', () => {
  const oa = AI.parseModels('openai', { data: [{ id: 'gpt-old', created: 1 }, { id: 'gpt-new', created: 9 }, { id: 'gpt-new-audio', created: 10 }, { id: 'text-embedding-3', created: 11 }, { id: 'o9-mini', created: 5 }] });
  assert.deepEqual(oa.map((m) => m.id), ['gpt-new', 'o9-mini', 'gpt-old']);
  const ge = AI.parseModels('gemini', { data: [{ id: 'models/gemini-4-neon' }, { id: 'gemini-3.8-flash' }, { id: 'models/gemini-embedding-2' }, { id: 'gemini-3.8-flash' }] });
  assert.deepEqual(ge.map((m) => m.id), ['gemini-3.8-flash', 'gemini-4-neon']);
  const an = AI.parseModels('anthropic', { data: [{ id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet 5.5' }] });
  assert.deepEqual(an, [{ id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' }]);
});
