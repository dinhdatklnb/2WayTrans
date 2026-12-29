// Chạy trong mọi trang (khung trên cùng):
//  - Bôi đen chữ → hiện nút "Dịch" nhỏ → bấm thì hiện thẻ bản dịch.
//  - Alt+Shift+D trong ô nhập: dịch đoạn chọn (không chọn thì cả ô) và thay luôn vào ô.
//  - Alt+Shift+D ngoài ô nhập: dịch đoạn đang bôi đen, hiện thẻ.
(() => {
  if (window.__d2cLoaded) return;
  window.__d2cLoaded = true;

  const MAX_LEN = 5000;
  let settings = { ...D2C.DEFAULTS };
  D2C.getSettings().then((s) => (settings = s));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const [k, v] of Object.entries(changes)) settings[k] = v.newValue;
    if (!settings.bubble) hideBubble();
  });

  // ---------- UI trong Shadow DOM để CSS của trang không lấn vào ----------
  const host = document.createElement('d2c-root');
  host.style.cssText = 'all:initial;position:fixed;top:0;left:0;z-index:2147483647;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
<style>
  :host { --bg:#fff; --fg:#1f2328; --muted:#656d76; --line:#d0d7de; --accent:#0b6bcb; --accent-fg:#fff; --err:#cf222e; }
  @media (prefers-color-scheme: dark) {
    :host { --bg:#1e2228; --fg:#e6edf3; --muted:#9198a1; --line:#3d444d; --accent:#4c9dff; --accent-fg:#0d1117; --err:#ff7b72; }
  }
  * { box-sizing:border-box; font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
  .bubble { position:fixed; display:none; padding:4px 10px; border:0; border-radius:14px;
    background:var(--accent); color:var(--accent-fg); font-size:13px; font-weight:600; cursor:pointer;
    box-shadow:0 2px 8px rgba(0,0,0,.25); }
  .card { position:fixed; display:none; width:min(380px, calc(100vw - 16px)); max-height:min(320px, 60vh);
    flex-direction:column; background:var(--bg); color:var(--fg); border:1px solid var(--line);
    border-radius:10px; box-shadow:0 8px 28px rgba(0,0,0,.28); font-size:14px; line-height:1.5; }
  .card.show { display:flex; }
  .head { display:flex; align-items:center; gap:4px; padding:6px 6px 6px 12px; border-bottom:1px solid var(--line); }
  .dir { flex:1; font-size:12px; color:var(--muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .head button { border:1px solid var(--line); background:transparent; color:var(--fg); border-radius:6px;
    padding:2px 8px; font-size:12px; cursor:pointer; }
  .head button:hover { border-color:var(--accent); color:var(--accent); }
  .head button.primary { background:var(--accent); border-color:var(--accent); color:var(--accent-fg); }
  .body { padding:10px 12px; overflow:auto; white-space:pre-wrap; word-wrap:break-word; user-select:text; }
  .body.muted { color:var(--muted); }
  .body.err { color:var(--err); }
  .toast { position:fixed; display:none; pointer-events:none; padding:4px 10px; border-radius:6px; font-size:12px;
    background:var(--fg); color:var(--bg); box-shadow:0 2px 8px rgba(0,0,0,.25); max-width:320px; }
</style>
<button class="bubble" title="Dịch đoạn này (Alt+Shift+D)">Dịch</button>
<div class="card" role="dialog" aria-label="Bản dịch">
  <div class="head">
    <span class="dir"></span>
    <button data-act="swap" title="Dịch theo chiều ngược lại">⇄</button>
    <button data-act="ai" title="Dịch lại bằng AI (cần API key, nhập ở biểu tượng extension)">AI</button>
    <button data-act="copy">Chép</button>
    <button data-act="replace" class="primary" hidden>Thay vào ô</button>
    <button data-act="close" title="Đóng (Esc)">✕</button>
  </div>
  <div class="body"></div>
</div>
<div class="toast"></div>`;
  const $ = (sel) => root.querySelector(sel);
  const bubble = $('.bubble');
  const card = $('.card');
  const dirEl = $('.dir');
  const bodyEl = $('.body');
  const toast = $('.toast');
  const replaceBtn = $('[data-act="replace"]');
  const copyBtn = $('[data-act="copy"]');
  document.documentElement.appendChild(host);

  // Giữ nguyên vùng chọn + focus của trang khi bấm vào UI của mình.
  root.addEventListener('mousedown', (e) => {
    if (!e.composedPath().some((n) => n === bodyEl)) e.preventDefault();
  });

  // ---------- Đọc vùng chọn và ghi nhớ chỗ để thay chữ ----------
  function deepActive() {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }
  const isTextField = (el) =>
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && /^(text|search|url|email|tel|)$/i.test(el.type));

  function editableRoot(el) {
    if (!el?.isContentEditable) return null;
    let r = el;
    while (r.parentElement?.isContentEditable) r = r.parentElement;
    return r;
  }

  // Trả về { text, target, rect }. target = null nếu không thay được (chữ thường trên trang).
  function captureSelection({ wholeFieldIfEmpty = false } = {}) {
    const el = deepActive();
    if (isTextField(el)) {
      let start = el.selectionStart ?? 0;
      let end = el.selectionEnd ?? 0;
      if (start === end) {
        if (!wholeFieldIfEmpty) return null;
        start = 0;
        end = el.value.length;
      }
      const text = el.value.slice(start, end);
      return { text, target: { kind: 'field', el, start, end, text }, rect: el.getBoundingClientRect() };
    }
    const sel = window.getSelection();
    const edRoot = editableRoot(el);
    if (edRoot) {
      let range;
      let whole = false;
      if (sel.rangeCount && !sel.isCollapsed && edRoot.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        range = sel.getRangeAt(0).cloneRange();
      } else if (wholeFieldIfEmpty) {
        range = document.createRange();
        range.selectNodeContents(edRoot);
        whole = true;
      } else {
        return null;
      }
      // range.toString() dính các đoạn <p> liền nhau (mất xuống dòng) ⇒ chữ đem dịch lấy kiểu innerText;
      // raw (chữ thô của các text node) chỉ dùng để tìm lại đúng đoạn cũ khi thay.
      const raw = range.toString();
      const text = whole ? edRoot.innerText : sel.toString();
      return { text, target: { kind: 'editable', el: edRoot, range, raw, whole }, rect: rangeRect(range, edRoot) };
    }
    if (!sel.rangeCount || sel.isCollapsed) return null;
    const range = sel.getRangeAt(0);
    if (host.contains(range.commonAncestorContainer)) return null;
    return { text: sel.toString(), target: null, rect: rangeRect(range) };
  }

  function rangeRect(range, fallbackEl) {
    const r = range.getBoundingClientRect();
    if (r.width || r.height) return r;
    return (fallbackEl || range.startContainer.parentElement)?.getBoundingClientRect() || new DOMRect(8, 8, 0, 0);
  }

  const norm = (t) => t.replace(/\s+/g, ' ').trim();
  const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

  // Editor kiểu CKEditor (Teams) / Lexical (Messenger) hay vẽ lại DOM → Range đã lưu có thể chết.
  // Tìm lại đúng đoạn chữ cũ: Range còn sống → vùng chọn hiện tại → dò chữ trong ô.
  function liveRange(target) {
    const { el, range, raw, whole } = target;
    if (whole) {
      const r = document.createRange();
      r.selectNodeContents(el);
      return r;
    }
    if (range.startContainer.isConnected && el.contains(range.startContainer) && range.toString() === raw) return range;
    const sel = window.getSelection();
    if (sel.rangeCount && el.contains(sel.anchorNode) && sel.getRangeAt(0).toString() === raw) return sel.getRangeAt(0).cloneRange();
    return findText(el, raw);
  }

  function findText(el, text) {
    const nodes = [];
    let all = '';
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode()); ) {
      nodes.push([n, all.length]);
      all += n.data;
    }
    const i = all.indexOf(text);
    if (i < 0 || !nodes.length) return null;
    const at = (pos) => {
      for (let k = nodes.length - 1; k >= 0; k--) if (nodes[k][1] <= pos) return [nodes[k][0], pos - nodes[k][1]];
    };
    const r = document.createRange();
    r.setStart(...at(i));
    r.setEnd(...at(i + text.length));
    return r;
  }

  function select(range) {
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  // Trả về true nếu đã thay; false nếu ô không chịu (đã chép bản dịch để người dùng tự dán).
  async function replaceInTarget(target, text) {
    const { el } = target;
    if (!el.isConnected) throw new Error('Ô nhập không còn trên trang.');
    el.focus();

    if (target.kind === 'field') {
      // execCommand để Ctrl+Z hoàn tác được và React nhận sự kiện input.
      el.setSelectionRange(target.start, target.end);
      if (!document.execCommand('insertText', false, text)) {
        el.setRangeText(text, target.start, target.end, 'end');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return true;
    }

    const range = liveRange(target);
    if (!range) throw new Error('Không tìm lại được đoạn chữ cũ trong ô — có thể ô đã bị sửa.');

    // Thay xong khi MỌI dòng bản dịch có trong ô, đúng thứ tự, mỗi dòng nằm trên một dòng riêng
    // (hai dòng dính vào nhau = bị gộp = chưa xong). Chỉ so đoạn đầu như bản cũ thì gộp/mất vẫn báo "xong".
    const want = text.split('\n').map(norm).filter(Boolean);
    const landed = () => {
      let i = 0;
      for (const line of el.innerText.split('\n')) if (i < want.length && norm(line).includes(want[i])) i++;
      return i === want.length;
    };
    const giveUp = async () => {
      await navigator.clipboard.writeText(text).catch(() => {});
      return false;
    };

    // Cách 1 — giả lập dán. Editor có "bản gốc" riêng (CKEditor, Lexical, ProseMirror, Slate)
    // bỏ qua chữ chèn thẳng vào DOM, nhưng tự xử lý sự kiện paste bằng clipboardData.
    select(range);
    await tick(); // editor nhận vùng chọn qua selectionchange — sự kiện này đến trễ
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    const paste = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true, composed: true });
    const start = range.startContainer;
    (start.nodeType === Node.ELEMENT_NODE ? start : start.parentElement).dispatchEvent(paste);
    if (paste.defaultPrevented) {
      // Editor đã nhận lệnh dán — có ô (Teams) xử lý trễ vài trăm ms. Chờ nó, và KHÔNG chèn thêm bằng
      // cách khác: chèn đè lúc lệnh dán chưa xong là chữ bị gộp, dính đôi hoặc mất (lỗi 1.0.2).
      for (let waited = 0; waited < 2000; waited += 50) {
        await tick(50);
        if (landed()) return true;
      }
      return giveUp();
    }

    // Cách 2 — contenteditable thường (không editor nào nhận lệnh dán): insertText, giữ được Ctrl+Z.
    const again = liveRange(target);
    if (!again) return giveUp();
    select(again);
    if (document.execCommand('insertText', false, text)) {
      await tick(60);
      if (landed()) return true;
      // Chèn được nhưng sai (gộp dòng / thiếu chữ) → hoàn tác để trả lại chữ gốc, không để ô hỏng.
      document.execCommand('undo');
    }
    return giveUp();
  }

  // ---------- Bubble ----------
  let pending = null; // vùng chọn mà bubble đang trỏ tới

  function hideBubble() {
    bubble.style.display = 'none';
    pending = null;
  }

  function place(el, x, y) {
    el.style.left = '0px';
    el.style.top = '0px';
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    el.style.left = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(y, innerHeight - h - 8))}px`;
  }

  document.addEventListener('mouseup', (e) => {
    if (e.button !== 0 || e.composedPath().includes(host)) return;
    // Vùng chọn có khi cập nhật trễ hơn mouseup (kéo nhanh) → đọc lại thêm một lần.
    const tryShow = (retry) => {
      if (!settings.bubble) return;
      const cap = captureSelection();
      const text = cap?.text.trim();
      if (!text) return retry ? setTimeout(() => tryShow(false), 150) : hideBubble();
      if (text.length > MAX_LEN) return hideBubble();
      pending = cap;
      bubble.style.display = 'block';
      place(bubble, e.clientX + 8, e.clientY + 14);
    };
    setTimeout(() => tryShow(true), 10);
  }, true);

  document.addEventListener('mousedown', (e) => {
    if (e.composedPath().includes(host)) return;
    hideBubble();
    hideCard();
  }, true);
  addEventListener('scroll', hideBubble, { passive: true, capture: true });

  bubble.addEventListener('click', () => {
    const cap = pending;
    hideBubble();
    if (cap) openCard(cap);
  });

  // ---------- Thẻ bản dịch ----------
  let current = null; // { cap, dir, result, run }

  function hideCard() {
    card.classList.remove('show');
    current = null;
  }

  function setBody(text, cls = '') {
    bodyEl.className = `body ${cls}`;
    bodyEl.textContent = text;
  }

  async function openCard(cap, forcedDir) {
    const run = Symbol();
    current = { cap, dir: null, result: null, run };
    replaceBtn.hidden = !cap.target;
    copyBtn.textContent = 'Chép';
    dirEl.textContent = 'Đang nhận ngôn ngữ…';
    setBody('Đang dịch…', 'muted');
    card.classList.add('show');
    const r = cap.rect;
    const below = r.bottom + 8;
    place(card, r.left, below + 200 < innerHeight ? below : r.top - card.offsetHeight - 8);

    try {
      const dir = forcedDir || (await D2C.pickDirection(cap.text, settings));
      if (current?.run !== run) return;
      current.dir = dir;
      dirEl.textContent = `${D2C.name(dir.from)} → ${D2C.name(dir.to)}`;
      const out = await D2C.translate(cap.text, dir, (p) => {
        if (current?.run === run) setBody(`Đang tải gói dịch… ${Math.round(p * 100)}%`, 'muted');
      });
      if (current?.run !== run) return;
      current.result = out;
      setBody(out);
    } catch (e) {
      if (current?.run === run) setBody(e.message || String(e), 'err');
    }
  }

  // Dịch lại đoạn đang mở bằng AI (qua service worker — content script không thấy key).
  async function aiCard() {
    const cur = current;
    const run = Symbol();
    cur.run = run;
    cur.result = null;
    setBody('Đang dịch bằng AI…', 'muted');
    const r = await D2C.ai.translate(cur.cap.text, cur.dir);
    if (current?.run !== run) return;
    if (r.ok) {
      cur.result = r.text;
      dirEl.textContent = `${D2C.name(cur.dir.from)} → ${D2C.name(cur.dir.to)} · AI`;
      setBody(r.text);
    } else if (r.needSetup) {
      setBody('Chưa có API key cho Dịch AI. Bấm biểu tượng 2WayTrans trên thanh công cụ → nút "Dịch AI" để nhập.', 'err');
      D2C.ai.openPopup();
    } else if (r.needUnlock) {
      setBody('Dịch AI đang khoá. Bấm biểu tượng 2WayTrans trên thanh công cụ → nhập mật khẩu để mở.', 'err');
      D2C.ai.openPopup();
    } else {
      setBody(r.error || 'Dịch AI thất bại.', 'err');
    }
  }

  card.addEventListener('click', async (e) => {
    const act = e.target.closest?.('button')?.dataset.act;
    if (!act || !current) return;
    if (act === 'close') return hideCard();
    if (act === 'swap' && current.dir) {
      return openCard(current.cap, { from: current.dir.to, to: current.dir.from });
    }
    if (act === 'ai' && current.dir) return aiCard();
    if (!current.result) return;
    if (act === 'copy') {
      await navigator.clipboard.writeText(current.result);
      copyBtn.textContent = 'Đã chép';
    } else if (act === 'replace' && current.cap.target) {
      try {
        if (await replaceInTarget(current.cap.target, current.result)) return hideCard();
        setBody('Ô này không cho thay chữ tự động. Bản dịch đã được chép — bấm vào ô, bôi đen chữ cũ rồi Ctrl+V.', 'err');
      } catch (err) {
        setBody(err.message, 'err');
      }
    }
  });

  // ---------- Toast cho phím tắt trong ô nhập ----------
  let toastTimer;
  function showToast(text, rect, ms = 0) {
    clearTimeout(toastTimer);
    toast.textContent = text;
    toast.style.display = 'block';
    place(toast, rect.right - toast.offsetWidth, rect.top - toast.offsetHeight - 6);
    if (ms) toastTimer = setTimeout(() => (toast.style.display = 'none'), ms);
  }

  // ---------- Phím tắt Alt+Shift+D ----------
  let busy = false;
  document.addEventListener('keydown', async (e) => {
    if (e.key === 'Escape') {
      hideCard();
      hideBubble();
      return;
    }
    if (!(e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyD')) return;
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;

    const cap = captureSelection({ wholeFieldIfEmpty: true });
    if (!cap?.text.trim()) return;
    if (cap.text.length > MAX_LEN) {
      showToast(`Dài quá — tối đa ${MAX_LEN} ký tự mỗi lần.`, cap.rect, 2500);
      return;
    }
    hideBubble();
    if (!cap.target) return openCard(cap);

    // Trong ô nhập: dịch rồi thay thẳng vào.
    busy = true;
    try {
      const dir = await D2C.pickDirection(cap.text, settings);
      showToast(`Đang dịch ${D2C.name(dir.from)} → ${D2C.name(dir.to)}…`, cap.rect);
      const out = await D2C.translate(cap.text, dir, (p) =>
        showToast(`Đang tải gói dịch… ${Math.round(p * 100)}%`, cap.rect));
      if (await replaceInTarget(cap.target, out)) showToast('Đã thay — Ctrl+Z để hoàn tác', cap.rect, 1800);
      else showToast('Ô này không cho thay tự động — bản dịch đã được chép, bấm Ctrl+V để dán.', cap.rect, 5000);
    } catch (err) {
      showToast(err.message || String(err), cap.rect, 4000);
    } finally {
      busy = false;
    }
  }, true);
})();
