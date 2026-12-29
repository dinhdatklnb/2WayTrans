// Dùng chung cho content script và popup. Content script không có `import`, nên để global D2C.
// Dịch bằng Translator API + LanguageDetector có sẵn trong Chrome 138+ — chạy trên máy,
// chữ không gửi đi đâu.
const D2C = (() => {
  const DEFAULTS = { mine: 'vi', other: 'en', bubble: true };
  const LANGS = ['vi', 'en', 'zh', 'zh-Hant', 'ja', 'ko', 'th', 'id', 'fr', 'de', 'es', 'pt', 'it', 'ru', 'hi'];
  // Dấu chỉ tiếng Việt có — dùng khi LanguageDetector chưa sẵn hoặc không chắc.
  const VI_CHARS = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;
  const displayNames = new Intl.DisplayNames(['vi'], { type: 'language' });

  const name = (code) => {
    const n = displayNames.of(code) || code;
    return n.charAt(0).toUpperCase() + n.slice(1);
  };
  const base = (code) => (code || '').split('-')[0];

  async function getSettings() {
    return { ...DEFAULTS, ...(await chrome.storage.sync.get(DEFAULTS)) };
  }

  let detectorP = null;
  async function detect(text) {
    if ('LanguageDetector' in self) {
      try {
        if (!detectorP) detectorP = LanguageDetector.create();
        const [top] = await (await detectorP).detect(text.slice(0, 1000));
        if (top && top.detectedLanguage !== 'und' && top.confidence >= 0.5) return top.detectedLanguage;
      } catch {
        detectorP = null;
      }
    }
    return VI_CHARS.test(text) ? 'vi' : null;
  }

  // Là ngôn ngữ của mình → dịch sang ngôn ngữ kia; còn lại → dịch về ngôn ngữ của mình.
  async function pickDirection(text, s) {
    const lang = await detect(text);
    if (base(lang) === base(s.mine)) return { from: s.mine, to: s.other };
    return { from: lang || s.other, to: s.mine };
  }

  const translators = new Map();
  function getTranslator(from, to, onProgress) {
    const key = `${from}>${to}`;
    if (!translators.has(key)) {
      const p = (async () => {
        if (!('Translator' in self)) {
          throw new Error('Trình duyệt chưa có Translator API (cần Chrome 138 trở lên).');
        }
        const opts = { sourceLanguage: from, targetLanguage: to };
        if ((await Translator.availability(opts)) === 'unavailable') {
          throw new Error(`Chrome chưa hỗ trợ dịch ${name(from)} → ${name(to)}.`);
        }
        return Translator.create({
          ...opts,
          monitor(m) {
            m.addEventListener('downloadprogress', (e) => onProgress?.(e.loaded));
          },
        });
      })();
      translators.set(key, p);
      p.catch(() => translators.delete(key));
    }
    return translators.get(key);
  }

  // Đầu dòng giữ nguyên, không đưa vào bộ dịch: thụt lề + dấu đầu dòng (-, *, •, 1., 2) …).
  const LINE = /^(\s*(?:[-*•◦▪‣·–]\s+|\d{1,3}[.)]\s+)?)([\s\S]*?)(\s*)$/;

  // Bộ dịch của Chrome gộp nhiều dòng thành một đoạn ⇒ dịch TỪNG DÒNG rồi ghép lại đúng chỗ
  // xuống dòng cũ. Dòng trống, thụt lề, dấu đầu dòng giữ nguyên.
  async function translateLines(t, text) {
    // Dịch lần lượt (không bắn song song): chưa rõ bộ dịch thật chịu nhiều lệnh cùng lúc ra sao.
    const out = [];
    for (const line of text.split('\n')) {
      const [, head, body, tail] = line.match(LINE);
      out.push(body ? head + (await t.translate(body)).trim() + tail : line);
    }
    return out.join('\n');
  }

  async function translate(text, dir, onProgress) {
    try {
      const t = await getTranslator(dir.from, dir.to, onProgress);
      return await translateLines(t, text);
    } catch (e) {
      // create() lần đầu phải tải gói, mà tải gói đòi người dùng vừa bấm/gõ.
      if (e?.name === 'NotAllowedError') {
        throw new Error('Chưa có gói dịch. Bấm biểu tượng 2WayTrans trên thanh công cụ → "Tải gói dịch".');
      }
      throw e;
    }
  }

  async function availability(from, to) {
    if (!('Translator' in self)) return 'unavailable';
    return Translator.availability({ sourceLanguage: from, targetLanguage: to });
  }

  // "Dịch AI": mọi việc dính tới API key đều làm trong service worker (sw.js); ở đây chỉ gửi/nhận message.
  const ai = {
    call: (msg) => new Promise((res) => {
      try {
        chrome.runtime.sendMessage(msg, (r) => res(r || { ok: false, error: chrome.runtime.lastError?.message || 'Không liên lạc được với extension — thử tải lại trang.' }));
      } catch (e) { res({ ok: false, error: 'Extension vừa được cập nhật — tải lại trang để dùng tiếp.' }); }
    }),
    status: () => ai.call({ type: 'ai-status' }),
    translate: (text, dir) => ai.call({ type: 'ai-translate', text, from: dir.from, to: dir.to }),
    save: (cfg) => ai.call({ type: 'ai-save', ...cfg }),
    clear: () => ai.call({ type: 'ai-clear' }),
    unlock: (pass) => ai.call({ type: 'ai-unlock', pass }),
    models: (provider, key) => ai.call({ type: 'ai-models', provider, key }),
    lock: () => ai.call({ type: 'ai-lock' }),
    openPopup: () => ai.call({ type: 'open-popup' }),
  };

  return { DEFAULTS, LANGS, name, getSettings, detect, pickDirection, getTranslator, translate, translateLines, availability, ai };
})();
