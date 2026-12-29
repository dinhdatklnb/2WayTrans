# 2WayTrans — extension Chrome dịch 2 chiều

*Two-way translator for Chrome: on-device (Translator API) or AI (your own key). Author: Mr.Dee. MIT.*

Dịch qua lại **Tiếng Việt ⇄ Tiếng Anh** (đổi được cặp khác) ngay trên trang.
Dịch **trên máy** bằng Translator API + LanguageDetector có sẵn trong Chrome 138+:
không cần key, không gửi chữ lên server nào, tải gói xong thì dịch được cả khi không có mạng.

## Cài đặt (dùng riêng, không qua Chrome Web Store)

**Yêu cầu**

- Chrome **138 trở lên** trên máy tính (Windows / macOS / Linux). Dịch nhanh dùng Translator API
  có sẵn trong Chrome, nên Chrome cũ hơn hoặc trình duyệt khác (Edge, Brave, Arc…) có thể không có
  "Dịch nhanh" nhưng vẫn dùng được "Dịch AI".
- Lần đầu Chrome tải gói ngôn ngữ (vài chục MB) nên cần mạng; sau đó dịch nhanh chạy offline.

**Bước 1 — Lấy mã nguồn** (chọn một)

- Trang GitHub của repo → nút **Code** → **Download ZIP** → giải nén, hoặc
- `git clone https://github.com/dinhdatklnb/2WayTrans.git`

**Bước 2 — Nạp vào Chrome**

1. Gõ `chrome://extensions` vào thanh địa chỉ.
2. Bật **Developer mode** (công tắc góc phải trên).
3. Bấm **Load unpacked** → chọn thư mục **`ext/`** bên trong thư mục vừa tải
   (chọn thư mục gốc sẽ báo *"Manifest file is missing or unreadable"*).
4. Bấm biểu tượng ghim 🧩 trên thanh công cụ → ghim **2WayTrans** cho dễ bấm.

**Bước 3 — Lần đầu dùng**

1. Bấm biểu tượng 2WayTrans → nếu thấy **Tải gói dịch** thì bấm, chờ chấm xanh "Gói dịch sẵn sàng".
2. Các tab đã mở **trước khi cài** phải tải lại (F5) thì bôi đen mới hiện nút Dịch.
3. Bấm **?** trong cửa sổ extension để xem phím tắt và cách dùng.

**Bước 4 (tuỳ chọn) — Bật Dịch AI**

1. Bấm **✦ Dịch AI** lần đầu → chọn nhà cung cấp (Anthropic, OpenAI, Gemini, OpenRouter, DeepL),
   dán API key của bạn, bấm **↻ Danh sách** để chọn model, **Lưu & dịch**.
2. Key chỉ nằm trong service worker của extension trên máy bạn, không đồng bộ lên tài khoản Google,
   không gửi đi đâu ngoài API của hãng đã chọn. Có thể tick **Khoá key bằng mật khẩu** nếu máy dùng chung.
3. Đổi/xoá key: ⚙ trong cửa sổ extension → mục AI.

**Cập nhật**

Tải bản mới đè lên thư mục cũ (hoặc `git pull`), rồi bấm ↻ ở thẻ 2WayTrans trong `chrome://extensions`
và tải lại trang đang mở. Không cần nhập lại key.

**Lỗi thường gặp**

| Hiện tượng | Cách xử lý |
|---|---|
| "Manifest file is missing or unreadable" | Chọn đúng thư mục `ext/`, không phải thư mục gốc |
| Bôi đen không thấy nút Dịch | Tải lại tab (F5); trang `chrome://`, Web Store, PDF không hỗ trợ |
| Không có nút "Tải gói dịch" / báo không hỗ trợ | Chrome dưới 138 hoặc trình duyệt không có Translator API → dùng Dịch AI |
| Dịch AI báo key sai / hết hạn mức | Kiểm tra key và số dư ở trang của hãng; DeepL Free trả lỗi 456 khi hết 500k ký tự/tháng |
| Dịch xong mà ô nhập không đổi | Trình soạn thảo chặn thay tự động → bản dịch đã chép sẵn, bấm Ctrl+V |

<details>
<summary><b>Install (English)</b></summary>

1. Requires Chrome 138+ on desktop. Download ZIP from GitHub (Code → Download ZIP) or `git clone`.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, choose the **`ext/`** folder.
3. Click the toolbar icon → **Tải gói dịch** (download language pack) once. Reload tabs opened before install.
4. Optional AI mode: click **✦ Dịch AI**, pick a provider, paste your own API key, **↻ Danh sách** to list models, save.
   The key stays in the extension's service worker on your machine; optional password lock.
5. UI language is Vietnamese; the default pair is Vietnamese ⇄ English and can be changed in ⚙.

</details>

## Dùng

| Cách | Làm gì |
|---|---|
| Bôi đen chữ trên trang → bấm **Dịch** | Hiện thẻ bản dịch: ⇄ đổi chiều, Chép, (trong ô nhập) **Thay vào ô** |
| **Alt+Shift+D** trong ô nhập | Dịch đoạn đang bôi đen — không bôi đen thì dịch cả ô — và **thay luôn**. Ctrl+Z để hoàn tác. |
| **Alt+Shift+D** ngoài ô nhập | Dịch đoạn đang bôi đen, hiện thẻ |
| Bấm biểu tượng extension | Ô dịch nhanh, chọn chiều, ⇅ đưa bản dịch lên để dịch ngược |

**Chiều dịch tự động:** chữ là "ngôn ngữ của bạn" (mặc định Tiếng Việt) → dịch sang
"ngôn ngữ kia" (mặc định Tiếng Anh); chữ ngôn ngữ nào khác → dịch về Tiếng Việt.

## Giới hạn đã biết

- Không chạy trên `chrome://`, Chrome Web Store, trang PDF, và trong iframe khác domain
  (vd. một số ô soạn thảo nhúng).
- Tối đa 5000 ký tự mỗi lần.
- Giữ nguyên xuống dòng, dòng trống, thụt lề, dấu đầu dòng (`-`, `•`, `1.`): bộ dịch của Chrome
  gộp nhiều dòng thành một, nên extension dịch **từng dòng** rồi ghép lại (từ 1.0.2). Đổi lại, một câu
  bị ngắt dòng giữa chừng sẽ được dịch thành hai mảnh.
- Ô soạn thảo không chịu thay tự động thì extension báo ra và chép sẵn bản dịch → Ctrl+V.
- Câu rất ngắn (1–2 từ) có thể bị nhận sai ngôn ngữ → bấm ⇄ trên thẻ để đổi chiều.

## Giao diện 1.1.0 (29/12/2026)

- **Icon** và **mẫu giao diện popup** do GPT vẽ qua Codex CLI local (`design/*-prompt.txt` → `design/*.png`).
  1.3.1: giữ icon hai bong bóng (`design/icon-512.png`) nhưng **phóng to**: lọc alpha < 60, cắt sát biên, cho chiều
  ngang lấp 98 % ô (`design/icon-512-big.png` → `ext/icons/{16,32,48,128}.png`). Bản ô vuông A/Đ (`design/icon2-512-clean.png`)
  để tham khảo, không dùng. `design/icon-compare.png`: cũ 6 % lề · mới phóng to · A/Đ, ở 16·32·48 px.
- Popup dựng lại theo mẫu: header (icon · tên · **?** · **⚙**), chiều dịch là 3 nút tròn "Tự nhận / VI → EN / EN → VI"
  (vẫn bám `<select id="dir">` ẩn để giữ logic cũ), ô nhập, thẻ kết quả, dòng trạng thái có chấm màu, Cài đặt dạng thẻ.
  Màu sáng/tối theo hệ thống, accent teal `#1FB8C9`.
- **Nút ?** mở hộp **Hướng dẫn sử dụng** (`<dialog>`): cách dùng trên trang, bảng phím tắt, cửa sổ này, chiều dịch tự
  nhận, lưu ý. Đóng bằng ✕, Esc hoặc bấm nền mờ (chỉ khi nhấn xuống và nhả ra đều trên nền, bỏ 250 ms đầu — pane
  trình duyệt gửi cú click kép làm hộp mở rồi đóng ngay).

## Dịch nhanh / Dịch AI (1.2.0–1.2.1, 29/12/2026)

- Hai nút cạnh nhau dưới ô nhập: **⚡ Dịch nhanh** (Translator API của Chrome, trên máy — vẫn tự chạy khi gõ) và
  **✦ Dịch AI** (Claude · OpenAI · Gemini · OpenRouter · DeepL qua API key của bạn). Thẻ dịch ngoài trang có nút **AI**.
  Lần đầu bấm Dịch AI chưa có key → bảng nhập (nhà cung cấp, model, key); có rồi → dịch luôn. Dưới kết quả ghi rõ
  "⚡ trên máy" hay "✦ AI · <hãng> — chữ đã gửi tới nhà cung cấp".
- **Bảo mật key** (29/12/2026):
  - Key chỉ ở `chrome.storage.local` (không `sync` → không lên tài khoản Google). Extension khác không đọc được;
    chương trình chạy dưới tài khoản máy thì đọc được file profile — đó là giới hạn của mọi extension.
  - Chỉ **service worker** (`sw.js`) giữ và dùng key; content script gửi chữ qua `runtime.sendMessage`, nhận bản dịch —
    trang web không bao giờ thấy key. `ai-save/ai-clear/ai-unlock` chỉ nhận từ trang của chính extension.
  - Tuỳ chọn **"Khoá key bằng mật khẩu"**: trên đĩa chỉ có bản mã AES-GCM (khoá dẫn từ mật khẩu bằng PBKDF2 310k vòng,
    salt/iv ngẫu nhiên); key đã mở nằm trong `chrome.storage.session` (RAM, mất khi đóng Chrome). Mỗi lần mở Chrome,
    lần đầu Dịch AI hỏi mật khẩu; có nút "Khoá ngay". **Tự mã hoá mà không có mật khẩu người dùng chỉ là che mắt** —
    nên bản này không làm kiểu đó.
  - Khuyên: tạo key riêng cho extension, đặt hạn mức chi tiêu ở hãng; lộ thì thu hồi.
- **Tải danh sách model** (1.3.2): nút cạnh ô Model gửi `ai-models` tới service worker → gọi API danh sách của hãng bằng key
- **Icon lấp khung** (1.3.4): `ext/icons/*.png` tạo từ `design/icon-512-fill.png` — hình bong bóng gốc kéo lấp 100 % chiều ngang và 80 % chiều cao khung vuông (100 % thì chữ quá dài); so sánh các phương án ở `design/icon-fill-compare.png`.
  vừa dán (hoặc key đã lưu nếu ô trống) → đổ vào `<datalist>`: bấm ô Model để chọn, gõ để lọc, vẫn gõ tay được.
  Anthropic `GET /v1/models` · OpenAI `GET /v1/models` (lọc gpt-/chatgpt-/o*, bỏ audio/image/embedding…, mới nhất trước)
  · Gemini `GET /v1beta/openai/models` (bỏ `models/`, lọc) · OpenRouter `GET /api/v1/models` (không cần key, bỏ `:batch`
  và model không ra chữ) · DeepL không có model.
- `ext/ai.js`: dựng yêu cầu + bóc trả lời + dịch lỗi tiếng Việt cho 5 nhà cung cấp, thuần JS — `node --test test/ai.test.cjs`
  (10 test, fetch giả). Anthropic cần header `anthropic-dangerous-direct-browser-access: true`; Gemini lỗi trả **mảng ở gốc**;
  DeepL key `:fx` → `api-free.deepl.com`, target `EN-US`/`PT-BR`/`ZH-HANS`/`ZH-HANT`; OpenAI để model trống bắt nhập.
- `manifest.json`: thêm `background.service_worker` và `host_permissions` 6 host API.
- Trang thử: `chrome.runtime.sendMessage` giả lập trong cả hai harness; `popup-harness.html?demo=setup|ai` mở sẵn bảng/dịch
  AI để chụp ảnh. Bẫy CSS: `.panel{display:flex}` đè `[hidden]` → phải có `[hidden]{display:none !important}`.
- Chưa kiểm trên Chrome thật với key thật (người dùng tự thử); logic kiểm bằng harness + test Node.

## Cấu trúc

```
ext/
├── manifest.json   MV3, quyền duy nhất: storage
├── lang.js         nhận ngôn ngữ, chọn chiều, gọi Translator (dùng chung)
├── content.js      bubble, thẻ dịch, phím tắt, thay chữ trong ô nhập (Shadow DOM)
├── popup.*         ô dịch nhanh/AI, bảng key, tải gói dịch, cài đặt
├── ai.js           5 nhà cung cấp Dịch AI (thuần JS, test Node)
├── sw.js           service worker: giữ key, mã hoá theo mật khẩu, gọi API
└── icons/        16/32/48/128 từ design/icon-512-clean.png
design/             prompt + ảnh GPT vẽ (icon, mẫu popup) — nguồn để vẽ lại
test/
├── harness.html        kiểm UI content script với bộ dịch GIẢ
├── popup-harness.html  kiểm popup với bộ dịch GIẢ (?avail=downloadable để xem nút tải; ?demo=setup|ai)
└── ai.test.cjs         node --test test/ai.test.cjs
```

## Phát hành

Tên dự án: **2WayTrans** (tên cũ trong code: `D2C`, `d2c-root` — giữ nguyên). Tác giả công khai: **Mr.Dee**, giấy phép MIT.
Không có email, tên thật, đường dẫn máy hay key nào trong mã nguồn; mỗi lần đóng gói lại nên `grep -rniE 'datdt|@|/home/'`.

Chạy trang thử: `python3 -m http.server 8766 --directory .` rồi mở
`http://localhost:8766/test/harness.html`.
