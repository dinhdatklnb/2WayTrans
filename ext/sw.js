// Service worker: nơi DUY NHẤT giữ và dùng API key của "Dịch AI".
//
// Hai mức bảo mật, người dùng chọn lúc nhập key:
//  - Thường: key nằm ở chrome.storage.local (KHÔNG sync lên Google). Extension khác không đọc được,
//    nhưng chương trình chạy dưới tài khoản máy thì đọc được file profile.
//  - Khoá bằng mật khẩu: trên đĩa chỉ có bản mã AES-GCM (khoá dẫn từ mật khẩu bằng PBKDF2); key đã mở
//    chỉ nằm trong chrome.storage.session (RAM, mất khi đóng Chrome). Mỗi lần mở Chrome, lần đầu bấm
//    Dịch AI sẽ hỏi mật khẩu.
// Content script chỉ gửi chữ cần dịch qua message và nhận bản dịch — không bao giờ thấy key.
importScripts('ai.js');

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(pass, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 310_000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

async function encryptKey(apiKey, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await deriveKey(pass, salt);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, enc.encode(apiKey));
  return { salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

async function decryptKey(enc_, pass) {
  const k = await deriveKey(pass, unb64(enc_.salt));
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(enc_.iv) }, k, unb64(enc_.ct));
    return dec.decode(pt);
  } catch {
    return null; // sai mật khẩu (GCM không xác thực được)
  }
}

/** Cấu hình đã lưu: { provider, model, key? , enc? }. */
async function loadCfg() {
  const { ai } = await chrome.storage.local.get('ai');
  return ai && ai.provider ? ai : null;
}

/** Trả { cfg, key } nếu dùng được ngay; { locked: true } nếu cần mật khẩu; null nếu chưa cài. */
async function usable() {
  const cfg = await loadCfg();
  if (!cfg) return null;
  if (cfg.key) return { cfg, key: cfg.key };
  if (cfg.enc) {
    const { aiKey } = await chrome.storage.session.get('aiKey');
    return aiKey ? { cfg, key: aiKey } : { cfg, locked: true };
  }
  return null;
}

const fromOwnPage = (sender) => !sender.url || sender.url.startsWith(chrome.runtime.getURL(''));

chrome.runtime.onMessage.addListener((msg, sender, send) => {
  (async () => {
    switch (msg?.type) {
      case 'ai-status': {
        const u = await usable();
        const cfg = u?.cfg;
        // Không bao giờ trả key ra ngoài.
        return { ok: true, configured: !!cfg, locked: !!u?.locked, protected: !!cfg?.enc, provider: cfg?.provider || null, model: cfg?.model || null };
      }
      case 'ai-save': {
        if (!fromOwnPage(sender)) return { ok: false, error: 'Không được phép.' };
        const provider = String(msg.provider || '');
        if (!D2CAI.PROVIDERS[provider]) return { ok: false, error: 'Nhà cung cấp không hợp lệ.' };
        const key = String(msg.key || '').trim();
        if (!key) return { ok: false, error: 'Chưa nhập API key.' };
        const cfg = { provider, model: String(msg.model || '').trim() };
        if (msg.pass) {
          cfg.enc = await encryptKey(key, String(msg.pass));
          await chrome.storage.session.set({ aiKey: key }); // mở sẵn cho phiên này
        } else {
          cfg.key = key;
          await chrome.storage.session.remove('aiKey');
        }
        await chrome.storage.local.set({ ai: cfg });
        return { ok: true };
      }
      case 'ai-unlock': {
        if (!fromOwnPage(sender)) return { ok: false, error: 'Không được phép.' };
        const cfg = await loadCfg();
        if (!cfg?.enc) return { ok: false, error: 'Key không bị khoá.' };
        const key = await decryptKey(cfg.enc, String(msg.pass || ''));
        if (!key) return { ok: false, wrongPass: true, error: 'Sai mật khẩu.' };
        await chrome.storage.session.set({ aiKey: key });
        return { ok: true };
      }
      case 'ai-lock': { // khoá lại ngay (xoá key khỏi RAM)
        await chrome.storage.session.remove('aiKey');
        return { ok: true };
      }
      case 'ai-clear': {
        if (!fromOwnPage(sender)) return { ok: false, error: 'Không được phép.' };
        await chrome.storage.local.remove('ai');
        await chrome.storage.session.remove('aiKey');
        return { ok: true };
      }
      case 'ai-models': {
        // Danh sách model theo key người dùng vừa dán (chưa lưu) — chỉ nhận từ popup.
        if (!fromOwnPage(sender)) return { ok: false, error: 'Không được phép.' };
        const provider = String(msg.provider || '');
        if (!D2CAI.PROVIDERS[provider]) return { ok: false, error: 'Nhà cung cấp không hợp lệ.' };
        let key = String(msg.key || '');
        if (!key) { const u = await usable(); if (u?.cfg?.provider === provider && u.key) key = u.key; } // đổi model với key đã lưu
        const models = await D2CAI.listModels(provider, key);
        return { ok: true, models };
      }
      case 'ai-translate': {
        const u = await usable();
        if (!u) return { ok: false, needSetup: true, error: 'Chưa có API key cho Dịch AI.' };
        if (u.locked) return { ok: false, needUnlock: true, error: 'Dịch AI đang khoá — mở extension và nhập mật khẩu.' };
        const text = String(msg.text || '');
        if (!text.trim()) return { ok: false, error: 'Không có chữ để dịch.' };
        if (text.length > 20000) return { ok: false, error: 'Đoạn quá dài (tối đa 20000 ký tự).' };
        const out = await D2CAI.translate({ ...u.cfg, key: u.key }, text, msg.from, msg.to);
        return { ok: true, text: out, provider: u.cfg.provider, model: u.cfg.model || D2CAI.PROVIDERS[u.cfg.provider].model };
      }
      case 'open-popup': {
        try { await chrome.action.openPopup(); return { ok: true }; } catch { return { ok: false }; }
      }
      default:
        return { ok: false, error: 'Không hiểu yêu cầu.' };
    }
  })().then(send, (e) => send({ ok: false, error: e?.message || String(e) }));
  return true; // trả lời bất đồng bộ
});
