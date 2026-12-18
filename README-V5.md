# Azota Assistant V5.3.3 — Auto V4 + AI

V5 là bản mở rộng của **Azota Assistant v4.9** trên nhánh `v5-ai`.
V5.3.3 rút ngắn thời gian kiểm tra kết nối bằng cách tắt suy luận và giới hạn chờ 15 giây, đồng thời chặn dùng lại đáp án ngân hàng khi đổi toán tử. Các bản V5.3.2 đã khôi phục tự tra sau STOP, tăng tốc quét câu, gỡ thương hiệu và thêm nút **Tắt tool**. Tệp nguồn V4 gốc được giữ nguyên.

> Nhánh `main` vẫn là V4 gốc. Bản V5 nằm ở nhánh `v5-ai` của repo `QuozzThien/QUOZZ-V4`.

## 1. Cài đặt nhanh (bookmarklet)

Nội dung bookmarklet nằm trong [`bookmarklet-v5.txt`](./bookmarklet-v5.txt) (một dòng, bắt đầu bằng `javascript:`):

```text
javascript:(function(){if(window.__AZA5_AI_UI__){window.__AZA5_AI_UI__.toggle();return}var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/QuozzThien/QUOZZ-V4@v5.3.3/azota-assistant-v5.js';document.head.appendChild(s)})();
```

### PC (Chrome / Edge / Cốc Cốc / Firefox)

1. Tạo bookmark mới (Ctrl+D hoặc vào Bookmark Manager → Add new bookmark).
2. Đặt tên bất kỳ, ví dụ `Azota V5 AI`.
3. Dán toàn bộ nội dung `bookmarklet-v5.txt` vào ô **URL**.
4. Mở Azota → vào bài luyện tập, bài cuộn hoặc trang xem đáp án.
5. Bấm bookmark:
   - Lần đầu: hiện màn mở đầu + menu V4 như cũ; một nút **🤖** xuất hiện ở góc dưới bên phải (nút này bị ẩn khi màn mở đầu V4 đang hiện để không phá intro).
   - Bấm lại bookmark: mở/đóng bảng AI.
6. Chạm vào màn mở đầu để vào menu V4, sau đó bấm nút **🤖** để mở bảng AI.

### Mobile (Chrome / Edge / Cốc Cốc…)

1. Tạo bookmark cho trang bất kỳ (nút ★ trên thanh địa chỉ) rồi vào **Bookmarks / Dấu trang** → sửa bookmark đó.
2. Xóa URL cũ, dán toàn bộ nội dung `bookmarklet-v5.txt` vào ô URL và lưu.
3. Mở trang làm bài hoặc ôn tập Azota → chọn bookmark vừa tạo. Trên Chrome di động, thử gõ tên bookmark vào thanh địa chỉ rồi chọn dấu trang trong gợi ý.
4. Một số trình duyệt mobile chặn bookmarklet `javascript:` (nhất là khi dán vào thanh địa chỉ). Khi đó hãy dùng Chrome/Edge trên PC, hoặc trình duyệt hỗ trợ bookmarklet (Kiwi Browser, Firefox mobile bản hỗ trợ add-on…), hoặc cài Tampermonkey/Violentmonkey rồi thêm script trỏ tới CDN ở trên.

> **Nâng cấp lên V5.3.3:** thay URL dấu trang bằng dòng trên, tải lại Azota rồi bấm dấu trang. Bản cũ ghim tag nên không tự cập nhật.

**Tắt nhanh:** bấm **Tắt tool** trong đầu bảng AI hoặc phím **Esc** để đóng cả bảng AI lẫn menu V4, hủy yêu cầu đang chờ. Không cần tải lại trang; bấm bookmarklet để mở lại.

## 2. Sử dụng

### AUTO → Auto AI

1. Cấu hình API Key ở **🤖 → Cấu hình** để xử lý câu chưa có trong ngân hàng.
2. Mở **AUTO**, dùng khóa Auto V4. Nếu Auto V4 đang chạy, bấm **STOP** trước.
3. Bật **Auto AI: BẬT · Ngân hàng + AI**, bấm **START**. Mỗi câu được tra ngân hàng → cache → AI, kể cả khi ngân hàng trống. Khi bật chế độ này, luồng gợi ý nền tạm ngưng để tránh gọi hai lần.
4. **Luyện tập từng câu:** tự chọn hoặc điền → Kiểm tra → Câu tiếp. Nếu Azota báo sai hoặc không xác nhận được kết quả, Auto dừng. Khi kiểm tra thành công câu cuối, Auto tự nộp và xác nhận như V4. **Bài cuộn:** xử lý từng câu, bạn tự nộp.
5. **STOP** hủy yêu cầu đang chờ. Bấm lại công tắc khi đã dừng để chạy Auto chỉ dùng ngân hàng. **KHOÁ LẠI** tắt Auto AI.

Auto AI bỏ qua câu đã có bài làm hoặc không xác định rõ điều khiển. Khi xác nhận được lựa chọn trắc nghiệm, các nút đúng/sai hoặc nội dung ô trả lời ngắn, kết quả mới được lưu vào ngân hàng V4 trên thiết bị, gắn nhãn **AI chưa xác minh**. Câu trùng không ghi đè. Nếu Azota hiện **Thử lại** cho câu vừa chọn hoặc đáp án chính thức khác khi mở trang xem đáp án, bản AI chưa xác minh và cache câu sai sẽ bị loại. Đáp án khớp trên trang xem đáp án được đánh dấu `verified`.

**Tra nhanh:** tự tra yêu cầu đáp án ngắn trước. Nếu thiếu nội dung cuối hoặc phản hồi bị cắt, Auto thử lại tối đa một lần trong hạn mức. OpenRouter có thể trả một chữ cái rõ ràng thay cho JSON. Phần suy luận riêng không dùng làm đáp án. Mở **🤖 → Phân tích → Xem lời giải** khi cần phân tích chi tiết.

### Phân tích

Vào **🤖 → Cấu hình**, chọn nhà cung cấp, nhập key rồi bấm **Kiểm tra kết nối**. Mở **Phân tích** khi đề tải xong. Nếu chưa nhập key, bạn vẫn có thể tra cứu ngân hàng.

- **Tự tra khi chuyển câu** (mặc định bật): khi bạn sang câu mới hoặc dừng cuộn ở câu khác, bảng AI tra ngân hàng V4 trước. Nếu chưa khớp, bảng tra cache rồi mới gọi AI. Tính năng này hoạt động cả khi đóng bảng. Trên trang xem đáp án, bạn vẫn chủ động bấm phân tích.
- **Thông báo nổi**: số câu, nguồn và đáp án hiện ở phía trên màn hình trong 8 giây. Nền trong suốt, không chặn chạm. Mở bảng để đọc lời giải. Muốn tắt, vào **Cấu hình → Tự tra khi chuyển câu → bỏ chọn → Lưu cấu hình**.
- **🔍 Phân tích câu đang xem**: ưu tiên chỉ báo “Câu X/Y” khi làm từng câu; với bài cuộn, đưa câu cần xem vào giữa màn hình.
- **⚡ Quét toàn bộ trang**: phân tích lần lượt các câu Azota đã tải vào trang (có thể bấm **■ Dừng**). Nếu trang chỉ tải một câu, chuyển câu rồi bấm phân tích lại.
- Kết quả mỗi câu gồm:
  - Nguồn: `NGÂN HÀNG` (khớp kho đáp án V4), `NGÂN HÀNG + AI` (khớp kho và có AI giải thích), hoặc `AI` (câu chưa khớp kho / độ tương đồng thấp).
  - Đáp án đề xuất (trắc nghiệm A/B/C/D, đúng/sai từng phát biểu a/b/c/d, trả lời ngắn số/đơn vị/cụm từ).
  - Khi ôn tập có đáp án chính thức: ✓ khớp hoặc ⚠ khác (kèm chi tiết).
  - Lời giải, các bước, lưu ý, số ảnh đã gửi, nguồn/model/thời gian phản hồi.
  - Nút **Copy** (copy câu hỏi + đáp án + lời giải), **Tới câu** (cuộn tới câu trên trang).
  - Với câu khớp ngân hàng: nút **🤖 Giải thích bằng AI** (chỉ hiện khi đã có API Key) hoặc bật tự động trong Cấu hình.
- Thứ tự ưu tiên: **ngân hàng câu hỏi V4 trước** (`__AZA4__.rank/decide/getBK`); nếu không có kết quả, sai loại câu, hoặc độ tương đồng văn bản thấp thì mới gọi AI.
- Kết quả AI được **cache** theo nội dung câu + provider + model + phiên bản prompt + hash ảnh để tiết kiệm hạn mức.

### Cấu hình

Tab **Cấu hình**:

| Trường | Ý nghĩa |
|---|---|
| Nhà cung cấp | Groq (mặc định), OpenRouter, xKiro, Google Gemini, OpenAI, hoặc OpenAI-compatible (tự nhập) |
| API Key | Lưu mã hóa AES-GCM trong trình duyệt (hoặc chỉ phiên nếu bỏ chọn lưu lâu dài). Có nút Hiện/Ẩn |
| Base URL | Để trống = mặc định của provider; hỗ trợ endpoint tùy chỉnh (OpenAI-compatible hoặc `...:generateContent`) |
| Model | Chọn nhà cung cấp, nhập Base URL nếu cần, rồi dán API Key. Danh sách tự tải. Có thể bấm **📥 Tải danh sách model** để tải lại, kể cả với key đã lưu. Chọn model hoặc nhập ID → **Lưu cấu hình**. |
| Gửi hình ảnh câu hỏi cho AI | Gửi tối đa 2 ảnh (chuyển sang JPEG data URL) cho model hỗ trợ vision |
| Tự động nhờ AI giải thích câu khớp ngân hàng | Tốn quota; mặc định tắt |
| Tự phân tích câu đang xem khi mở panel | Mặc định tắt |
| Tự tra khi chuyển câu | Mặc định bật cho trang làm bài. Chỉ gọi API khi ngân hàng và cache chưa có kết quả, kể cả khi bật tự giải thích câu khớp kho. |
| Lưu API Key trên thiết bị | Tắt = chỉ giữ trong sessionStorage của phiên trình duyệt |
| Nâng cao | Timeout (giây), số lần retry, temperature, max tokens, TTL cache (ngày), số mục cache tối đa, hạn mức request/ngày cho provider đang chọn |

Các nút: **💾 Lưu cấu hình**, **🔌 Kiểm tra kết nối**, **📥 Tải danh sách model**, **Xoá API Key**, **Xoá toàn bộ cấu hình AI**, **Đặt lại bộ đếm hạn mức**.

**Chọn model miễn phí (mọi nhà cung cấp):**

- Danh sách hiện tất cả, xếp **Miễn phí** trước **Chưa rõ giá** và **Trả phí**. Bật **Chỉ miễn phí** để lọc. Nhãn dựa trên nhóm truy cập, đơn giá API hoặc tuyến miễn phí của OpenRouter. Khi nhà cung cấp không trả giá, model có thể dùng được theo gói của bạn nhưng được ghi **Chưa rõ giá**.
- Tải danh sách chỉ truy vấn danh mục bằng key vừa nhập, không tự lưu key và không gọi thử từng model. Một số API trả danh mục chung, không xác nhận quyền hoặc hạn mức của key. **Kiểm tra kết nối** lưu cấu hình và gửi một yêu cầu đến model bạn chọn.
- Đổi key, nhà cung cấp hoặc Base URL sẽ xoá lựa chọn trong biểu mẫu. Khi đổi URL, bấm tải lại. Bản này không ngầm dùng model mặc định khi ô model trống. Nếu trước đây dùng mặc định, hãy chọn và lưu model một lần.

### Cache

Tab **Cache**: xem số mục và dung lượng cache, **Xoá cache**, **Đặt lại bộ đếm hạn mức hôm nay**. Xoá cache không xoá API Key.

## 3. Provider mặc định

| Provider | Base URL mặc định | Ví dụ ID model | Hạn mức/ngày tham khảo | Nơi lấy key |
|---|---|---|---|---|
| `groq` (mặc định) | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | 1000 request | https://console.groq.com/keys |
| `openrouter` | `https://openrouter.ai/api/v1` | `openrouter/free` | 50 request | https://openrouter.ai/keys |
| `xkiro` | `https://api.xkiro.com/v1` | `deepseek/deepseek-v4.1-flash-free` | 0 (không giới hạn nội bộ) | Dùng key xKiro của bạn |
| `gemini` | `https://generativelanguage.googleapis.com/v1beta` | `gemini-2.0-flash` | 200 request | https://aistudio.google.com/apikey |
| `openai` | `https://api.openai.com/v1` | `gpt-4o-mini` | 0 (không giới hạn nội bộ) | https://platform.openai.com/api-keys |
| `custom` | (tự nhập) | (tự nhập) | 0 (không giới hạn nội bộ) | — |

**xKiro trên bookmarklet:** khi kiểm tra, `api.xkiro.com` trả 404 cho yêu cầu CORS `OPTIONS` từ `https://azota.vn` ở cả `/v1/models` và `/v1/chat/completions`. Trình duyệt chặn kết nối trực tiếp dù gọi bằng curl được. Trong **Cấu hình → xKiro → Base URL**, nhập endpoint HTTPS của bạn tương thích OpenAI có hỗ trợ CORS cho Azota (thường kết thúc bằng `/v1`). Sau đó nhập key, tải danh sách, chọn model và kiểm tra kết nối.

- Hạn mức trong bảng chỉ là **tham khảo**, có thể thay đổi theo provider/tài khoản/thời điểm. Module đếm request và token theo ngày trên chính thiết bị này, chặn trước khi gọi khi vượt hạn mức, và tự tạm nghỉ (cooldown) khi gặp HTTP 429 (`Retry-After` hoặc tối thiểu 60 giây).
- Ô hạn mức đặt `0` = không giới hạn phía module (vẫn còn giới hạn thật của provider).
- Endpoint tự nhập phải là **HTTPS** (cho phép `http://localhost` / `http://127.0.0.1` khi thử nghiệm) và phải cho phép CORS từ trình duyệt.
- Model/tên model có thể thay đổi theo thời gian — hãy dùng nút **Tải danh sách model** để lấy danh sách thực tế từ provider.
- Cấu hình mặc định dùng Groq; muốn dùng provider khác hãy đổi trong tab Cấu hình rồi nhập key tương ứng.

## 4. Bảo mật & ranh giới an toàn

- **Không có API key nào trong mã nguồn.** Key chỉ nằm trong `localStorage`/`sessionStorage` của trình duyệt người dùng.
- Khi trình duyệt có WebCrypto (HTTPS), key được mã hóa **AES-GCM 256-bit** bằng khóa thiết bị sinh ngẫu nhiên lưu trong `localStorage`; nếu bật "chỉ phiên" thì key chỉ nằm trong `sessionStorage`. Trên ngữ cảnh không an toàn (không có WebCrypto) sẽ dùng che giấu base64 (không phải mã hóa thật) — chỉ nên dùng Azota HTTPS.
- Key không được ghi log, được che (`[key]`) trong thông báo lỗi; chỉ gửi tới đúng endpoint provider đã chọn.
- Không dùng chung thiết bị đang lưu key; có thể bấm **Xoá API Key / Xoá toàn bộ cấu hình AI** bất cứ lúc nào.
- Auto AI mặc định tắt. Auto V4 có tùy chọn tự chạy riêng; tắt trong AUTO nếu muốn tự làm bài.
- Khi gọi AI, nội dung câu hỏi, lựa chọn và ảnh nếu bật sẽ được gửi đến nhà cung cấp đã cấu hình. Cache kết quả nằm trong trình duyệt. Tùy chọn tự phân tích khi mở bảng áp dụng cả trên trang làm bài.
- Nội dung câu hỏi được đóng gói như dữ liệu; prompt yêu cầu AI bỏ qua mọi chỉ dẫn nằm trong đề và không bịa dữ kiện ngoài đề.
- AI vẫn có thể sai: kết quả có mức độ tin cậy, cảnh báo khi khác đáp án trên trang, và luôn nên đối chiếu với đáp án chính thức/lời giải của giáo viên.
- Ảnh câu hỏi (tối đa 2) chỉ được gửi khi bật tùy chọn và model hỗ trợ vision; ảnh từ domain khác cần CORS cho phép canvas đọc ảnh, nếu không sẽ bị bỏ qua.

## 5. Cấu trúc mã & phát triển

```
azota-modules/ai-core.js   Adapter AI dùng chung (UMD → window.AZA_AI, test được trên Node)
azota-modules/auto-ai.js   Menu Auto AI, chọn và xác minh, cập nhật ngân hàng V4
azota-modules/ai-ui.js     Bảng AI nổi (tab Phân tích / Cấu hình / Cache), class .aza-ui
legacy-v3/v3-new.js        V4 core gốc — KHÔNG sửa (SHA-256 khi dùng LF: 9fc9c16b…7dcd2)
tools/build-v5.mjs         Ghép ai-core + V4 + ai-ui → azota-assistant-v5.js và bookmarklet-v5.txt
azota-assistant-v5.js      Bundle phân phối qua CDN (không chứa key)
tests/ai-core.test.mjs     Test provider, mã hóa, cache, quota, parse, trích xuất DOM, phân tích
tests/ai-ui.test.mjs       Test tích hợp jsdom: V4 còn nguyên + luồng AI panel + guard
bookmarklet-v5.txt         Bookmarklet một dòng trỏ CDN tag phát hành theo package.json
```

Lệnh:

```powershell
npm install          # chỉ cần jsdom cho test (không dependency runtime)
npm run build:v5     # dựng lại azota-assistant-v5.js + bookmarklet-v5.txt
npm run check        # node --check các file JS
npm test             # toàn bộ test mock (không gọi mạng, không dùng key thật)
```

Luồng dữ liệu: `extractQuestions` (đọc DOM) → `analyzeQuestion` → `matchBank` (ưu tiên `__AZA4__`) → nếu cần: cache hoặc `chat` (retry/timeout/quota/cooldown) → `parseAIJSON` → `normalizeAIResult` → `compareWithOfficial` → hiển thị.

## 6. Giới hạn đã biết

- Bộ test dùng **mock fetch + key giả**; chưa kiểm chứng đầu-cuối với key thật của từng provider (cần key của bạn để thử).
- Tên model có thể bị provider đổi/thay thế theo thời gian; dùng nút tải danh sách model hoặc nhập tay.
- Kiểm thử dùng mẫu DOM mô phỏng. Nếu giao diện Azota khác mẫu hoặc đề chưa tải, bảng có thể báo “Chưa thấy câu hỏi”.
- Một số trình duyệt mobile hạn chế bookmarklet `javascript:`; xem hướng dẫn ở mục 1.
- V4 vẫn tự nạp `display.js` từ CDN cũ như bản gốc (không thay đổi).
