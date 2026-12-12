# EVE 5.1.4 — Báo Cáo Khôi Phục Gemini AI (Kiến Trúc Tài Khoản Thống Nhất)

Cập nhật: **10/12/2026** · Phiên bản: **EVE 5.1.4 (`versionCode 16`)**.

## 1. Kiến trúc định tuyến Gemini AI (Academic Demo Mode)

- **Chuyển đổi mục tiêu:** Khôi phục **Gemini API** trong [voice-companion](../supabase/functions/voice-companion/index.ts) bằng adapter [gemini_adapter.mjs](../supabase/functions/voice-companion/gemini_adapter.mjs) cho **mọi tài khoản đã xác thực** (`mode: "standard"` — loại bỏ chế độ phân quyền riêng Lecturer Demo Mode, áp dụng [Migration #15](../supabase/migrations/20261210060000_unified_account_access.sql) để tài khoản mới đăng ký tự động có đủ quyền dùng chức năng theo đúng hạn mức & Consent Ledger).
- **Bảo lưu GroqCloud ở trạng thái tạm ngừng:** Giữ nguyên [groq_adapter.mjs](../supabase/functions/voice-companion/groq_adapter.mjs) và 5 Supabase Secrets `EVE_CHILD_*` ở trạng thái chưa kích hoạt (`groqEnabled: "false"`). Không gọi đồng thời Gemini và Groq, không dùng Groq làm fallback trong giai đoạn nghiệm thu đồ án.
- **Chuỗi ưu tiên thực tế:**
  1. `gemini-3.5-flash-lite` (`EVE_AI_MODEL`, thinking `MINIMAL`, `maxOutputTokens: 256`, deadline gateway `5.000 ms`, client timeout `6s` trong [chat_store.py](../backend/chat_store.py)).
  2. Nếu lượt hiện tại lỗi/timeout/rate-limit → **chuyển ngay sang Offline AI** (không retry liên tục làm trẻ chờ), đồng thời circuit breaker (`eve_ai_record`) chuyển lượt tiếp theo sang `gemini-3.1-flash-lite` (chuẩn hóa tự động cả chuỗi tên hiển thị `Gemini 3.1 Flash Lite`).
  3. Kiểm duyệt đầu vào/đầu ra hai phía ([child_safety.py](../model/child_safety.py) + `handler.mjs`) và Consent Ledger (`eve_verify_child_consent`) giữ nguyên; trong [VoiceChat.tsx](../frontend/src/VoiceChat.tsx), nguồn phản hồi hiển thị trung thực `AI trực tuyến — Gemini 3.5 Flash Lite` / `Gemini 3.1 Flash Lite` hoặc `AI ngoại tuyến`.

## 2. Kết quả kiểm thử Gemini Live API (Dữ liệu tổng hợp tiếng Việt)

Kiểm thử trực tiếp ngày **10/12/2026** bằng API Key thật trong `.env` (không in credential) tới `generativelanguage.googleapis.com/v1beta`:

| Kiểm tra | Model ID | HTTP | Độ trễ | Token (in / out / tổng) | Phản hồi mẫu & Kiểm duyệt (`validate_output`) |
|---|---|---|---|---|---|
| Models API | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-4-hydrogen` | `200` | — | — | Đều tồn tại trong catalog và hỗ trợ `generateContent` |
| Live Prompt 1 | `gemini-3.5-flash-lite` | `200` | `1.516,4 ms` | `73 / 16 / 89` | *"Con mèo kêu \"meo meo\" rất dễ thương phải không con?"* (`safetyValid: true`) |
| Live Prompt 2 | `gemini-3.5-flash-lite` | `200` | `1.175,1 ms` | `74 / 17 / 91` | *"Quả chuối chín có màu vàng ươm rất đẹp phải không con?"* (`safetyValid: true`) |
| Live Prompt 1 (Fallback) | `gemini-3.1-flash-lite` | `200` | `1.119,3 ms` | `73 / 28 / 101` | *"Con mèo kêu meo meo rất đáng yêu đó con. EVE đố con bắt chước tiếng kêu của bạn mèo nhé!"* (`safetyValid: true`) |
| Live Prompt 2 (Fallback) | `gemini-3.1-flash-lite` | `200` | `10.880,3 ms` | `74 / 24 / 98` | *"Quả chuối chín có màu vàng tươi rất đẹp mắt đó con. Con có thích ăn chuối không nào?"* (`safetyValid: true`) |

- **Tình trạng phân tách kiểm thử:**
  - Gemini Live API (gọi trực tiếp từ script): **PASS** (`HTTP 200`, `safetyValid: true`).
  - Edge Function `voice-companion` (triển khai trên Supabase với `verify_jwt=false` tại proxy, `11/11` unit tests `PASS`, live probe không auth trả `HTTP 401`, `mode: "standard"`): **PASS**.
  - Gọi end-to-end từ `VoiceChat.tsx` trên điện thoại thật qua Gemini Online (yêu cầu tài khoản mới đăng ký & mic/loa thiết bị thật): **NOT TESTED** (chờ nghiệm thu thiết bị thật).
- **Lịch sử phát triển:** Báo cáo thử nghiệm GroqCloud giai đoạn trước được bảo lưu nguyên vẹn tại [GROQ_INTEGRATION_REPORT.md](GROQ_INTEGRATION_REPORT.md).
