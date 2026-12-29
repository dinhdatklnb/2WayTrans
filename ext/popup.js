const $ = (id) => document.getElementById(id);
const src = $('src');
const dst = $('dst');
const dirSel = $('dir');
let settings;

function fillLangSelect(sel, value) {
  sel.replaceChildren(...D2C.LANGS.map((c) => new Option(D2C.name(c), c, false, c === value)));
}

function fillDirSelect() {
  const { mine, other } = settings;
  const keep = dirSel.value;
  dirSel.replaceChildren(
    new Option('Tự nhận chiều dịch', 'auto'),
    new Option(`${D2C.name(mine)} → ${D2C.name(other)}`, `${mine}>${other}`),
    new Option(`${D2C.name(other)} → ${D2C.name(mine)}`, `${other}>${mine}`),
  );
  dirSel.value = [...dirSel.options].some((o) => o.value === keep) ? keep : 'auto';
  renderChips();
}

// Chiều dịch hiện bằng dãy nút tròn; <select id="dir"> ẩn vẫn giữ giá trị cho phần logic cũ.
function renderChips() {
  const box = $('chips');
  box.replaceChildren(...[...dirSel.options].map((o) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(o.value === dirSel.value));
    // Nhãn ngắn "VI → EN" cho vừa bề ngang; tên đầy đủ nằm ở title.
    b.textContent = o.value === 'auto' ? 'Tự nhận' : o.value.split('>').map((c) => c.toUpperCase()).join(' → ');
    b.title = o.text;
    b.addEventListener('click', () => {
      dirSel.value = o.value;
      renderChips();
      doTranslate();
    });
    return b;
  }));
}

function setOut(text, cls = '', via = '') {
  dst.className = cls;
  dst.textContent = text;
  $('via').textContent = via;
  $('copy').hidden = cls !== '';
}

async function pickDir(text) {
  if (dirSel.value === 'auto') {
    const dir = await D2C.pickDirection(text, settings);
    dirSel.options[0].text = `Tự nhận: ${D2C.name(dir.from)} → ${D2C.name(dir.to)}`;
    $('chips').firstElementChild?.setAttribute('title', dirSel.options[0].text);
    return dir;
  }
  const [from, to] = dirSel.value.split('>');
  return { from, to };
}

let run = 0;
let lastDir = null;
/** mode = 'quick' (bộ dịch Chrome, trên máy) | 'ai' (qua service worker + API key). */
async function doTranslate(mode = 'quick') {
  const text = src.value.trim();
  const my = ++run;
  if (!text) return setOut('Bản dịch sẽ hiện ở đây.', 'muted');
  setOut(mode === 'ai' ? 'Đang dịch bằng AI…' : 'Đang dịch…', 'muted');
  try {
    const dir = await pickDir(text);
    if (my !== run) return;
    if (mode === 'ai') {
      const r = await D2C.ai.translate(text, dir);
      if (my !== run) return;
      if (r.needSetup) { setOut('Chưa có API key — nhập ở bảng bên trên.', 'muted'); return showAiSetup(); }
      if (r.needUnlock) { setOut('Dịch AI đang khoá — nhập mật khẩu ở bảng bên trên.', 'muted'); return showUnlock(); }
      if (!r.ok) return setOut(r.error || 'Dịch AI thất bại.', 'err');
      lastDir = dir;
      return setOut(r.text, '', `✦ AI · ${D2CAI.PROVIDERS[r.provider]?.label || r.provider}${r.model ? ' · ' + r.model : ''} — chữ đã gửi tới nhà cung cấp`);
    }
    const out = await D2C.translate(text, dir, (p) => {
      if (my === run) setOut(`Đang tải gói dịch… ${Math.round(p * 100)}%`, 'muted');
    });
    if (my !== run) return;
    lastDir = dir;
    setOut(out, '', '⚡ Dịch nhanh · trên máy');
    refreshPack();
  } catch (e) {
    if (my === run) setOut(e.message || String(e), 'err');
  }
}

// ---------- Dịch AI: hai nút, bảng nhập key, mở khoá ----------
const aiSetup = $('aiSetup');
const aiUnlock = $('aiUnlock');
let pendingAi = false; // sau khi lưu/mở khoá thì dịch luôn

function showAiSetup(prefill) {
  aiUnlock.hidden = true;
  aiSetup.hidden = false;
  $('aiErr').textContent = '';
  $('aiSetupTitle').textContent = prefill?.configured ? 'Dịch AI — đổi key' : 'Dịch AI — lần đầu cần API key';
  const box = $('aiProviders');
  const current = prefill?.provider || box.querySelector('input:checked')?.value || 'anthropic';
  box.replaceChildren(...Object.entries(D2CAI.PROVIDERS).map(([id, p]) => {
    const l = document.createElement('label');
    const i = Object.assign(document.createElement('input'), { type: 'radio', name: 'prov', value: id, checked: id === current });
    i.addEventListener('change', () => fillProvider(id));
    l.append(i, p.label);
    return l;
  }));
  fillProvider(current, prefill?.model);
  $('aiKey').value = '';
  $('aiKey').focus();
}
function fillProvider(id, model) {
  const p = D2CAI.PROVIDERS[id];
  $('aiModel').value = model ?? p.model;
  $('aiModel').placeholder = p.modelHint;
  $('aiModel').disabled = id === 'deepl';
  $('aiLoadModels').hidden = id === 'deepl';
  $('aiKey').placeholder = p.keyHint;
  $('aiModelList').replaceChildren();
  $('aiModelsNote').hidden = true;
}
// Tải danh sách model bằng key vừa dán (hoặc key đã lưu nếu ô key trống) → ô Model thành danh sách gợi ý.
$('aiLoadModels').addEventListener('click', async () => {
  const provider = $('aiProviders').querySelector('input:checked')?.value;
  const note = $('aiModelsNote');
  const btn = $('aiLoadModels');
  note.hidden = false; note.className = 'muted hint'; note.textContent = 'Đang tải danh sách…';
  btn.disabled = true;
  const r = await D2C.ai.models(provider, $('aiKey').value.trim());
  btn.disabled = false;
  if (!r.ok) { note.className = 'err hint'; note.textContent = r.error || 'Không tải được.'; return; }
  $('aiModelList').replaceChildren(...r.models.map((m) => { const o = document.createElement('option'); o.value = m.id; o.label = m.label; return o; }));
  note.textContent = r.models.length ? `${r.models.length} model — bấm vào ô Model để chọn, hoặc gõ để lọc.` : 'Hãng không trả về model nào.';
  if (r.models.length && !$('aiModel').value) $('aiModel').value = r.models[0].id;
  $('aiModel').focus();
});
$('aiLock').addEventListener('change', (e) => { $('aiPassRow').hidden = !e.target.checked; if (e.target.checked) $('aiPass').focus(); });
$('aiCancel').addEventListener('click', () => { aiSetup.hidden = true; pendingAi = false; });
$('aiSave').addEventListener('click', async () => {
  const provider = $('aiProviders').querySelector('input:checked')?.value;
  const model = $('aiModel').value.trim();
  const key = $('aiKey').value.trim();
  const lock = $('aiLock').checked;
  const pass = $('aiPass').value;
  const err = $('aiErr');
  if (!key) return (err.textContent = 'Chưa dán API key.');
  if (provider !== 'deepl' && !model) return (err.textContent = 'Chưa nhập tên model.');
  if (lock && pass.length < 4) return (err.textContent = 'Mật khẩu ít nhất 4 ký tự.');
  $('aiSave').disabled = true;
  const r = await D2C.ai.save({ provider, model, key, pass: lock ? pass : '' });
  $('aiSave').disabled = false;
  if (!r.ok) return (err.textContent = r.error || 'Không lưu được.');
  $('aiKey').value = ''; $('aiPass').value = '';
  aiSetup.hidden = true;
  refreshAiInfo();
  if (pendingAi || src.value.trim()) doTranslate('ai');
  pendingAi = false;
});
function showUnlock() {
  aiSetup.hidden = true;
  aiUnlock.hidden = false;
  $('unlockErr').textContent = '';
  $('unlockPass').value = '';
  $('unlockPass').focus();
}
$('unlockCancel').addEventListener('click', () => { aiUnlock.hidden = true; pendingAi = false; });
async function doUnlock() {
  const r = await D2C.ai.unlock($('unlockPass').value);
  if (!r.ok) return ($('unlockErr').textContent = r.wrongPass ? 'Sai mật khẩu.' : (r.error || 'Không mở được.'));
  aiUnlock.hidden = true;
  $('unlockPass').value = '';
  refreshAiInfo();
  if (src.value.trim()) doTranslate('ai');
}
$('unlockBtn').addEventListener('click', doUnlock);
$('unlockPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') doUnlock(); });
$('aiKey').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !$('aiLock').checked) $('aiSave').click(); });
$('aiPass').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('aiSave').click(); });

$('quick').addEventListener('click', () => doTranslate('quick'));
$('aiBtn').addEventListener('click', async () => {
  const st = await D2C.ai.status();
  if (!st.configured) { pendingAi = true; return showAiSetup(st); }
  if (st.locked) { pendingAi = true; return showUnlock(); }
  doTranslate('ai');
});

async function refreshAiInfo() {
  const st = await D2C.ai.status();
  const info = $('aiInfo');
  if (!st.ok) { info.textContent = 'Dịch AI: ' + (st.error || 'không liên lạc được'); return; }
  info.textContent = st.configured
    ? `Dịch AI: ${D2CAI.PROVIDERS[st.provider]?.label || st.provider}${st.model ? ' · ' + st.model : ''}${st.protected ? (st.locked ? ' · 🔒 đang khoá' : ' · 🔓 đã mở') : ''}`
    : 'Dịch AI: chưa cài';
  $('aiChange').textContent = st.configured ? 'Đổi key' : 'Nhập key';
  $('aiRemove').hidden = !st.configured;
  $('aiLockNow').hidden = !(st.protected && !st.locked);
}
$('aiChange').addEventListener('click', async () => showAiSetup(await D2C.ai.status()));
$('aiRemove').addEventListener('click', async () => { if (confirm('Xoá API key Dịch AI khỏi máy này?')) { await D2C.ai.clear(); refreshAiInfo(); } });
$('aiLockNow').addEventListener('click', async () => { await D2C.ai.lock(); refreshAiInfo(); });

let timer;
src.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(doTranslate, 350);
});
dirSel.addEventListener('change', doTranslate);

$('swap').addEventListener('click', () => {
  if (dst.className !== '' || !dst.textContent) return;
  src.value = dst.textContent;
  // Ép đúng chiều ngược của lần vừa dịch — không để máy đoán lại (câu ngắn hay đoán sai).
  const back = lastDir && `${lastDir.to}>${lastDir.from}`;
  if ([...dirSel.options].some((o) => o.value === back)) dirSel.value = back;
  renderChips();
  doTranslate();
});

$('copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText(dst.textContent);
  $('copy').textContent = 'Đã chép';
  setTimeout(() => ($('copy').textContent = 'Chép'), 1200);
});

// ---------- Gói dịch ----------
const LABEL = { available: 'sẵn sàng', downloadable: 'chưa tải', downloading: 'đang tải', unavailable: 'không hỗ trợ' };

async function refreshPack() {
  const el = $('packStatus');
  const dot = $('packDot');
  if (!('Translator' in self)) {
    dot.className = 'dot err';
    el.className = 'err';
    el.textContent = 'Chrome này chưa có Translator API — cần Chrome 138 trở lên.';
    $('download').hidden = true;
    return;
  }
  const { mine, other } = settings;
  const [a, b] = await Promise.all([D2C.availability(mine, other), D2C.availability(other, mine)]);
  const ready = a === 'available' && b === 'available';
  dot.className = 'dot ' + (ready ? 'ok' : (a === 'unavailable' || b === 'unavailable' ? 'err' : ''));
  el.className = ready ? 'ok' : 'muted';
  const pair = `${D2C.name(mine)} ⇄ ${D2C.name(other)}`;
  if (ready) el.textContent = `Gói dịch ${pair}: sẵn sàng, dịch ngay trên máy.`;
  else if (a === 'downloadable' && b === 'downloadable') {
    el.textContent = `Chưa có gói dịch ${pair}. Tải một lần, sau đó dịch không cần mạng.`;
  } else {
    el.textContent = `${D2C.name(mine)} → ${D2C.name(other)}: ${LABEL[a]} · ${D2C.name(other)} → ${D2C.name(mine)}: ${LABEL[b]}`;
  }
  $('download').hidden = ready || a === 'unavailable' || b === 'unavailable';
}

$('download').addEventListener('click', async () => {
  const btn = $('download');
  const el = $('packStatus');
  btn.disabled = true;
  const { mine, other } = settings;
  try {
    // Gọi create() ngay trong cú bấm — tải gói lần đầu đòi người dùng vừa thao tác.
    const jobs = [
      D2C.getTranslator(mine, other, (p) => (el.textContent = `Đang tải ${D2C.name(mine)} → ${D2C.name(other)}… ${Math.round(p * 100)}%`)),
      D2C.getTranslator(other, mine, (p) => (el.textContent = `Đang tải ${D2C.name(other)} → ${D2C.name(mine)}… ${Math.round(p * 100)}%`)),
    ];
    if ('LanguageDetector' in self) jobs.push(LanguageDetector.create().catch(() => null));
    el.className = 'muted';
    el.textContent = 'Đang tải gói dịch…';
    await Promise.all(jobs);
  } catch (e) {
    el.className = 'err';
    el.textContent = e.message || String(e);
    btn.disabled = false;
    return;
  }
  btn.disabled = false;
  refreshPack();
});

// ---------- Cài đặt ----------
async function save(patch) {
  Object.assign(settings, patch);
  await chrome.storage.sync.set(patch);
  fillDirSelect();
  refreshPack();
  doTranslate();
}
$('mine').addEventListener('change', (e) => save({ mine: e.target.value }));
$('other').addEventListener('change', (e) => save({ other: e.target.value }));
$('bubble').addEventListener('change', (e) => save({ bubble: e.target.checked }));

// ---------- Hướng dẫn & cài đặt ----------
const helpDlg = $('helpDlg');
let helpOpenedAt = 0;
let downOnBackdrop = false;
$('help').addEventListener('click', () => { helpOpenedAt = Date.now(); helpDlg.showModal(); });
$('helpClose').addEventListener('click', () => helpDlg.close());
// Bấm nền mờ thì đóng — nhưng phải nhấn xuống VÀ nhả ra đều trên nền, và không tính 250 ms đầu sau khi mở
// (cú bấm mở hộp có thể rơi tiếp lên nền vừa hiện ra và đóng hộp ngay).
helpDlg.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === helpDlg; });
helpDlg.addEventListener('click', (e) => {
  if (e.target === helpDlg && downOnBackdrop && Date.now() - helpOpenedAt > 250) helpDlg.close();
});
const settingsEl = $('settings');
$('gear').addEventListener('click', () => { settingsEl.open = !settingsEl.open; });
settingsEl.addEventListener('toggle', () => $('gear').setAttribute('aria-expanded', String(settingsEl.open)));

(async () => {
  settings = await D2C.getSettings();
  fillLangSelect($('mine'), settings.mine);
  fillLangSelect($('other'), settings.other);
  $('bubble').checked = settings.bubble;
  fillDirSelect();
  refreshPack();
  refreshAiInfo();
})();
