// "Dịch AI": gọi dịch vụ ngoài. Chỉ CHẠY trong service worker (sw.js) — key không bao giờ xuống content script.
// popup.html nạp file này chỉ để lấy tên/mặc định của từng nhà cung cấp (PROVIDERS), không gọi API từ popup.
// Thuần JS, không đụng chrome.* ⇒ test được bằng Node (test/ai.test.cjs).
const D2CAI = (() => {
  const PROVIDERS = {
    anthropic: { label: 'Anthropic (Claude)', model: 'claude-sonnet-5-5', keyHint: 'sk-ant-…', modelHint: 'claude-sonnet-5-5 · claude-haiku-4-5' },
    openai: { label: 'OpenAI', model: '', keyHint: 'sk-…', modelHint: 'nhập tên model, vd. bản gpt-… mini mới nhất' },
    gemini: { label: 'Google Gemini', model: 'gemini-3.8-flash', keyHint: 'AIza…', modelHint: 'gemini-3.8-flash · gemini-4-…' },
    openrouter: { label: 'OpenRouter', model: 'anthropic/claude-sonnet-5.5', keyHint: 'sk-or-…', modelHint: 'nhà/model, vd. anthropic/claude-sonnet-5.5' },
    deepl: { label: 'DeepL (chuyên dịch)', model: '', keyHint: '…:fx (key Free có đuôi :fx)', modelHint: 'không cần model' },
  };

  // Tên ngôn ngữ cho lời dặn AI; mã DeepL (target EN/PT phải ghi vùng).
  const NAMES = {
    vi: 'Vietnamese', en: 'English', zh: 'Chinese (Simplified)', 'zh-Hant': 'Chinese (Traditional)', ja: 'Japanese', ko: 'Korean',
    th: 'Thai', id: 'Indonesian', fr: 'French', de: 'German', es: 'Spanish', pt: 'Portuguese', it: 'Italian', ru: 'Russian', hi: 'Hindi',
  };
  const DEEPL_SRC = { 'zh-Hant': 'ZH' };
  const DEEPL_TGT = { en: 'EN-US', pt: 'PT-BR', zh: 'ZH-HANS', 'zh-Hant': 'ZH-HANT' };
  const langName = (c) => NAMES[c] || c;

  function systemPrompt(from, to) {
    return `You are a professional translator. Translate the user's text from ${langName(from)} to ${langName(to)}.
Output ONLY the translation — no explanations, no quotes, no notes. Preserve line breaks, blank lines, indentation and list markers exactly. Keep names, code, URLs and numbers unchanged. Match the register of the source (casual chat stays casual).`;
  }

  /** Dựng yêu cầu HTTP cho từng nhà cung cấp. cfg = { provider, model, key }. */
  function request(cfg, text, from, to) {
    const p = cfg.provider;
    const model = (cfg.model || PROVIDERS[p]?.model || '').trim();
    const json = (o) => JSON.stringify(o);
    switch (p) {
      case 'anthropic':
        return {
          url: 'https://api.anthropic.com/v1/messages',
          init: {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-api-key': cfg.key,
              'anthropic-version': '2023-06-01',
              'anthropic-dangerous-direct-browser-access': 'true', // gọi từ extension, không qua máy chủ trung gian
            },
            body: json({ model, max_tokens: 4096, system: systemPrompt(from, to), messages: [{ role: 'user', content: text }] }),
          },
        };
      case 'openai':
      case 'gemini':
      case 'openrouter': {
        const url = {
          openai: 'https://api.openai.com/v1/chat/completions',
          gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
          openrouter: 'https://openrouter.ai/api/v1/chat/completions',
        }[p];
        const headers = { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` };
        if (p === 'openrouter') headers['x-title'] = '2WayTrans';
        return {
          url,
          init: {
            method: 'POST',
            headers,
            body: json({ model, messages: [{ role: 'system', content: systemPrompt(from, to) }, { role: 'user', content: text }] }),
          },
        };
      }
      case 'deepl': {
        const free = /:fx$/.test(cfg.key.trim());
        return {
          url: free ? 'https://api-free.deepl.com/v2/translate' : 'https://api.deepl.com/v2/translate',
          init: {
            method: 'POST',
            headers: { 'content-type': 'application/json', authorization: `DeepL-Auth-Key ${cfg.key.trim()}` },
            body: json({
              text: [text],
              source_lang: DEEPL_SRC[from] || from.toUpperCase(),
              target_lang: DEEPL_TGT[to] || to.toUpperCase(),
              preserve_formatting: true,
            }),
          },
        };
      }
      default:
        throw new Error(`Không biết nhà cung cấp "${p}".`);
    }
  }

  /** Bóc bản dịch từ JSON trả về. */
  function parse(provider, data) {
    if (provider === 'anthropic') {
      if (data.stop_reason === 'refusal') throw new Error('Claude từ chối dịch đoạn này.');
      return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    }
    if (provider === 'deepl') return (data.translations || []).map((t) => t.text).join('\n');
    // OpenAI / Gemini / OpenRouter: chat completions
    const m = data.choices?.[0]?.message;
    if (!m) throw new Error('Dịch vụ trả về dữ liệu lạ, không có câu trả lời.');
    return typeof m.content === 'string' ? m.content : (m.content || []).map((c) => c.text || '').join('');
  }

  /** Lời báo lỗi tiếng Việt từ mã HTTP + thân lỗi (Gemini trả MẢNG ở gốc). */
  function describeError(provider, status, body) {
    let msg = '';
    try {
      const o = JSON.parse(body);
      const e = (Array.isArray(o) ? o[0] : o)?.error;
      msg = typeof e === 'string' ? e : e?.message || o?.message || '';
    } catch { msg = (body || '').slice(0, 160); }
    const label = PROVIDERS[provider]?.label || provider;
    if (status === 401 || status === 403 || /api key|invalid.*key|authentication/i.test(msg)) return `${label}: API key không đúng hoặc đã bị thu hồi.`;
    if (status === 402 || /insufficient_quota|exceeded your current quota/i.test(msg)) return `${label}: tài khoản hết tiền / hết hạn mức.`;
    if (status === 456) return 'DeepL: đã dùng hết hạn mức ký tự tháng này.';
    if (status === 429) return `${label}: gọi quá nhanh hoặc hết hạn mức, thử lại sau.`;
    if (status === 404) return `${label}: không tìm thấy model "${msg ? msg : ''}". Kiểm tra tên model trong phần Dịch AI.`;
    if (status >= 500) return `${label}: máy chủ đang lỗi (${status}), thử lại sau.`;
    return `${label} trả lỗi ${status}${msg ? `: ${msg}` : ''}`;
  }

  // ---------- Danh sách model ----------
  /** Yêu cầu lấy danh sách model; null nếu hãng không có (DeepL). OpenRouter không cần key. */
  function modelsRequest(provider, key) {
    const k = (key || '').trim();
    switch (provider) {
      case 'anthropic':
        return { url: 'https://api.anthropic.com/v1/models?limit=100', init: { headers: { 'x-api-key': k, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' } } };
      case 'openai':
        return { url: 'https://api.openai.com/v1/models', init: { headers: { authorization: `Bearer ${k}` } } };
      case 'gemini':
        return { url: 'https://generativelanguage.googleapis.com/v1beta/openai/models', init: { headers: { authorization: `Bearer ${k}` } } };
      case 'openrouter':
        return { url: 'https://openrouter.ai/api/v1/models', init: { headers: {} } };
      default:
        return null;
    }
  }

  /** Lọc còn model dịch được chữ → [{ id, label }], mới/hợp lý lên đầu. */
  function parseModels(provider, data) {
    const rows = Array.isArray(data?.data) ? data.data : [];
    switch (provider) {
      case 'anthropic':
        return rows.map((m) => ({ id: m.id, label: m.display_name || m.id }));
      case 'openai': {
        const keep = /^(gpt-|chatgpt-|o\d)/;
        const skip = /audio|realtime|tts|transcribe|image|search|embedding|whisper|dall-e|moderation|instruct/;
        return rows.filter((m) => keep.test(m.id) && !skip.test(m.id)).sort((a, b) => (b.created || 0) - (a.created || 0)).map((m) => ({ id: m.id, label: m.id }));
      }
      case 'gemini': {
        const skip = /embedding|tts|image|audio|live|veo|imagen|aqa/;
        const ids = [...new Set(rows.map((m) => String(m.id || '').replace(/^models\//, '')).filter((id) => id.startsWith('gemini') && !skip.test(id)))];
        return ids.sort().map((id) => ({ id, label: id }));
      }
      case 'openrouter':
        return rows
          .filter((m) => !/:batch$/.test(m.id) && (!m.architecture?.output_modalities || m.architecture.output_modalities.includes('text')))
          .map((m) => ({ id: m.id, label: m.name || m.id }))
          .sort((a, b) => a.label.localeCompare(b.label));
      default:
        return [];
    }
  }

  async function listModels(provider, key, fetchFn = fetch) {
    const req = modelsRequest(provider, key);
    if (!req) return [];
    if (provider !== 'openrouter' && !(key || '').trim()) throw new Error('Dán API key trước rồi mới tải được danh sách.');
    let res;
    try { res = await fetchFn(req.url, req.init); } catch { throw new Error(`Không kết nối được tới ${PROVIDERS[provider].label}. Kiểm tra mạng.`); }
    const body = await res.text();
    if (!res.ok) throw new Error(describeError(provider, res.status, body));
    let data;
    try { data = JSON.parse(body); } catch { throw new Error('Danh sách trả về không đọc được.'); }
    return parseModels(provider, data);
  }

  /** Dịch. fetchFn để test thay thế. Trả chuỗi đã trim. */
  async function translate(cfg, text, from, to, fetchFn = fetch) {
    if (!cfg?.key) throw new Error('Chưa có API key.');
    if (cfg.provider !== 'deepl' && !(cfg.model || PROVIDERS[cfg.provider]?.model)) throw new Error('Chưa nhập tên model.');
    const { url, init } = request(cfg, text, from, to);
    let res;
    try {
      res = await fetchFn(url, init);
    } catch (e) {
      throw new Error(`Không kết nối được tới ${PROVIDERS[cfg.provider]?.label || cfg.provider}. Kiểm tra mạng.`);
    }
    const body = await res.text();
    if (!res.ok) throw new Error(describeError(cfg.provider, res.status, body));
    let data;
    try { data = JSON.parse(body); } catch { throw new Error('Dịch vụ trả về dữ liệu không đọc được.'); }
    const out = parse(cfg.provider, data).trim();
    if (!out) throw new Error('Dịch vụ không trả về bản dịch.');
    return out;
  }

  return { PROVIDERS, langName, systemPrompt, request, parse, describeError, translate, modelsRequest, parseModels, listModels };
})();
if (typeof module !== 'undefined') module.exports = D2CAI;
