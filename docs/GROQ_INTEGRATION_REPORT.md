# EVE 5.1.3 — Báo Cáo Tích Hợp GroqCloud & Secrets

Cập nhật: **10/12/2026** · Supabase project: `Eve` (`dkxnhbzbyrthrlczbgii`, `https://dkxnhbzbyrthrlczbgii.supabase.co`).

## 1. Trạng thái 5 Supabase Secrets dành cho Child AI

Kiểm tra trực tiếp bằng `npx supabase secrets list --project-ref dkxnhbzbyrthrlczbgii` và đối chiếu SHA-256 (không hiển thị API Key):

| Secret | Trạng thái | Kiểm tra giá trị / Digest | Ghi chú |
|---|---|---|---|
| `EVE_CHILD_API_KEY` | Đã tồn tại | Giá trị ẩn (`cd34d446...`) | Không yêu cầu tạo lại hay gửi qua chat. |
| `EVE_CHILD_API_URL` | Đã tồn tại | SHA-256 khớp `https://api.groq.com/openai/v1` | Hợp lệ theo [groq_adapter.mjs](../supabase/functions/voice-companion/groq_adapter.mjs). |
| `EVE_CHILD_MODEL` | **Cần sửa tiền tố** | SHA-256 khớp **`qwen3.8-27b`** | **Lỗi định dạng:** thiếu tiền tố `qwen/`. Model ID GroqCloud chuẩn là **`qwen/qwen3.8-27b`**; `isAllowedGroqModel` hiện loại bỏ `"qwen3.8-27b"` nên Qwen bị bỏ qua trong danh sách model! |
| `EVE_CHILD_FALLBACK_MODEL` | Đã tồn tại | SHA-256 khớp `openai/gpt-oss-20b` | Hợp lệ làm model dự phòng. |
| `EVE_CHILD_ENABLED` | Đã tồn tại | SHA-256 khớp **`true`** | Đã được người dùng bật trên Supabase Dashboard (`2026-12-09T19:11:31.888Z`). |

> [!IMPORTANT]
> Tuy `EVE_CHILD_ENABLED` hiện là `"true"`, Edge Function `voice-companion` vẫn yêu cầu **JWT hợp lệ + Parental Consent (`eve_verify_child_consent == true`) + Model ID hợp lệ + Quota (`eve_child_ai_reserve`)**. Vì `EVE_CHILD_MODEL` đang là `"qwen3.8-27b"` (thiếu `qwen/`), khi chạy thật mọi lượt đủ consent hiện chỉ gọi sang `openai/gpt-oss-20b` thay vì `qwen/qwen3.8-27b`.

## 2. Chẩn đoán triển khai `voice-companion` & Cơ chế định tuyến

- **Đã triển khai `version 8` (`verify_jwt = false` ở gateway proxy):** Trong [config.toml](../supabase/config.toml), `voice-companion` được đồng bộ giống `adult-ai-demo` để tránh gateway proxy từ chối token trước khi `handler.mjs` kiểm tra trực tiếp qua `GET /auth/v1/user`. Live probe không JWT trả `HTTP 401`.
- **Parse boolean chặt chẽ:** [handler.mjs](../supabase/functions/voice-companion/handler.mjs) chỉ chấp nhận `EVE_CHILD_ENABLED` bằng `"true"` (không phân biệt hoa/thường sau `trim()`); mọi giá trị khác hoặc sai định dạng đều fail-closed.
- **Tham số & Fallback Qwen → GPT-OSS:**
  - `EVE_CHILD_TIMEOUT_MS=2200`, `EVE_CHILD_MAX_TOKENS=120`, `EVE_CHILD_MAX_ATTEMPTS=1`.
  - Mỗi lượt nói của trẻ chỉ gọi **tối đa 1 lần** lên GroqCloud. Nếu model chính lỗi/timeout/rate-limit, thiết bị chuyển ngay sang **Offline AI** (không để trẻ chờ retry liên tục), đồng thời server ghi nhận sự cố vào circuit breaker (`eve_child_ai_record`) để lượt nói tiếp theo tự chuyển sang `openai/gpt-oss-20b`.
- **Tách biệt Adult AI:** [adult-ai-demo](../supabase/functions/adult-ai-demo/index.ts) vẫn tách riêng với tuyến trẻ em, giữ nguyên cấu hình `AI_API_KEY` / `EVE_AI_*` và không đọc `EVE_CHILD_*`.

## 3. Blocker pháp lý, ZDR & Kiểm thử Live API

- **ZDR & Điều khoản trẻ em (`BLOCKED`):**
  - Tài liệu `API AI Cho Trẻ Em.docx` không có mặt trong repository nên không dùng làm bằng chứng thay thế điều khoản chính thức.
  - Theo [Groq Privacy Policy](https://groq.com/privacy-policy) và [Services Agreement](https://console.groq.com/docs/legal/services-agreement): Groq không huấn luyện trên dữ liệu API khách hàng, nhưng mặc định lưu dữ liệu tạm thời nếu chưa bật **Zero Data Retention (ZDR)** trong **Groq Console → Data Controls**, và chính sách bảo mật chung nêu nền tảng không hướng đến trẻ dưới 18 tuổi.
  - Cần người dùng kiểm tra mục **Data Controls / Zero Data Retention** trên Groq Console và xác nhận phạm vi sử dụng với trẻ em trước khi cho phép người dùng cuối là trẻ bật Cloud AI.
- **GroqCloud Live API End-to-End (`NOT TESTED`):** Chưa gọi trực tiếp tới `api.groq.com` từ máy phát triển (key nằm trên Supabase Secrets và `EVE_CHILD_MODEL` cần sửa thành `qwen/qwen3.8-27b`).
