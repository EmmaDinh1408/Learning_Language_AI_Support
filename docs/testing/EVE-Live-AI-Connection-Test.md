# EVE 4.2.2 — Live AI Connection Test Report (Milestone C+)

**Phiên bản:** EVE 4.2.2 (`versionCode 20`, `versionName 4.2.2`)  
**Dự án Supabase:** `https://dkxnhbzbyrthrlczbgii.supabase.co`  
**Thời điểm chạy dò trực tiếp:** 2026-12-10 23:40 (UTC+7)  
**Trạng thái:** **PARTIAL — Live Probe VERIFIED / Live Content Studio Generation BLOCKED (`BLK-02`)**

---

## 1. Kết quả dò trực tiếp (Live HTTP Probe — Không giả lập)

| Kiểm tra | Đầu cuối / Môi trường | Kết quả thực tế | Đánh giá |
|---|---|---|---|
| **Live Probe `content-studio`** | `POST /functions/v1/content-studio` | **HTTP `404`** — `{"code":"NOT_FOUND","message":"Requested function was not found"}` | **FAIL (Chưa deploy trên remote Supabase)** — xác nhận chính xác nguyên nhân mất kết nối Content Studio mà chủ dự án báo cáo |
| **Live Probe `voice-companion`** | `POST /functions/v1/voice-companion` | **HTTP `401`** — `{"status":"unavailable"}` | **PASS (Đang chạy & bảo vệ JWT)** — cần redeploy bản 4.2.2 để cập nhật đủ 7 Secrets & `action: "health"` |
| **Live Probe `adult-ai-demo`** | `POST /functions/v1/adult-ai-demo` | **HTTP `401`** — `{"status":"unavailable"}` | **PASS (Đang chạy & bảo vệ JWT)** |
| **CLI Deploy Capability** | Máy build Windows hiện tại | `supabase CLI in PATH: False`, `SUPABASE_ACCESS_TOKEN set: False` | **BLOCKED (`BLK-02`)** |

---

## 2. Kiểm chứng cục bộ luồng 7 Supabase Secrets & Health Check

Mặc dù không thể tự chạy lệnh deploy lên tài khoản Supabase từ máy build này (`BLK-02`), toàn bộ luồng kết nối 7 Secrets đã được kiểm chứng đầy đủ bằng bài kiểm thử hợp đồng có giả lập upstream HTTP (`node --test`):

1. Đọc đồng bộ 7 Secrets (`AI_API_KEY`, `EVE_AI_PROVIDER`, `EVE_AI_MODEL`, `EVE_AI_BASE_URL`, `EVE_AI_FALLBACK_MODEL`, `EVE_AI_SECONDARY_FALLBACK_MODEL`, `EVE_AI_ADVANCED_MODEL`) → **PASS**.
2. Chuẩn hóa URL HTTPS-only (chống trùng `/v1` và `/chat/completions`, từ chối HTTP thường) → **PASS**.
3. Chuyển đổi giữa **Gemini Native** (`generateContent` với header `x-goog-api-key`) và **OpenAI-Compatible** (`Authorization: Bearer`) theo `EVE_AI_PROVIDER` / `EVE_AI_BASE_URL` → **PASS**.
4. Fallback theo chuỗi model khi `429` / `503` / timeout và dừng ngay khi `401` / `403` → **PASS**.
5. Endpoint `action: "health"` trả tóm tắt sẵn sàng không chứa API key → **PASS**.
6. UI `ContentStudio.tsx` hiển thị chính xác mã lỗi `EDGE_NOT_DEPLOYED` khi gặp `404` và mở form đăng nhập Cloud trực tiếp khi gặp `AUTH_REQUIRED` / `AUTH_EXPIRED` → **PASS**.

---

## 3. Các bước xác nhận Live 100% sau khi chủ dự án deploy (`BLK-02`)

1. Chạy:
   ```bash
   npx supabase login
   npx supabase functions deploy content-studio voice-companion adult-ai-demo --project-ref dkxnhbzbyrthrlczbgii --use-api
   ```
2. Xác nhận `POST https://dkxnhbzbyrthrlczbgii.supabase.co/functions/v1/content-studio` chuyển từ `404` sang `401` (khi chưa kèm JWT).
3. Trong ứng dụng **EVE 4.2.2 → Góc phụ huynh → Trợ lý tạo nội dung**: đăng nhập Cloud ngay tại chỗ → bấm **Kiểm tra kết nối Cloud AI** → xác nhận badge **Sẵn sàng (Cloud AI)** → thử sinh 1 chủ đề mới và xác nhận nhãn nguồn `cloud_ai`.
