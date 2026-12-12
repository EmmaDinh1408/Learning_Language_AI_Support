# EVE 4.2.2 — Cloud AI Acceptance Test Report (Content Studio, Voice Companion & Adult Demo)

**Phiên bản:** EVE 4.2.2 (`versionCode 20`, `versionName 4.2.2`)  
**Ngày kiểm thử:** 2026-12-10  
**Trạng thái:** **PASS (22/22 Edge Function Contract Tests + Backend Integration PASS) / BLOCKED (Live Remote Deploy — `BLK-02`)**

---

## 1. Kết quả kiểm thử hợp đồng Edge Functions (`node --test`)

Lệnh thực thi:
```powershell
node --test supabase/functions/content-studio/index.test.mjs supabase/functions/voice-companion/index.test.mjs supabase/functions/adult-ai-demo/handler.test.mjs supabase/functions/scenario-branch/handler.test.mjs
```
**Tổng kết:** **22/22 PASS (`4,378.78 ms`, 0 fail, 0 skipped)**.

| Edge Function | Số ca PASS | Nội dung đã nghiệm thu |
|---|---:|---|
| **`content-studio`** | **11 / 11** | Chặn PII/prompt injection trước upstream; 401 thiếu/giả/hết hạn JWT (0 AI calls); 403 chéo tài khoản; 429 quota; 504 timeout; 502 invalid schema; sinh đầy đủ linguistic topic pack (`cards`, `relations`, `phrases`, `sentencePatterns`, `lesson`, `scenario`); tương thích đủ 7 Supabase Secrets (`EVE_AI_ADVANCED_MODEL` → `EVE_AI_MODEL` → fallback) với 0 rò rỉ secret; **không retry** lỗi 401/403 từ provider |
| **`voice-companion`** | **4 / 4** | Fail-closed khi tắt; xác thực JWT + server-side consent + chặn audio/PII/không dấu; tước `<think>` + circuit breaker model fallback; tương thích Gemini 3.5 Flash Lite → 3.1 Flash Lite |
| **`adult-ai-demo`** | **6 / 6** | Xác thực JWT + quota; hỗ trợ OpenAI/compatible/Gemini; xác minh `modelVersion`; fallback `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemma-4-26b-a4b-it`; trần tối đa 3 lượt upstream |
| **`scenario-branch`** | **1 / 1** | Từ chối an toàn các yêu cầu cũ không gọi upstream |

---

## 2. Kiểm thử tích hợp Backend Content Studio & Health Endpoint

- `backend/test_eve_422.py`:
  - `GET /api/v2/parent/ai-health` phân biệt chính xác `CLOUD_NOT_CONFIGURED`, `AUTH_REQUIRED`, `EDGE_NOT_DEPLOYED`, `CLOUD_READY` — **PASS**.
  - Khi chưa đăng nhập Cloud mà yêu cầu Cloud AI (`useOfflineStarter=False`), trả lỗi trung thực kèm mã cấu trúc để UI mở biểu mẫu **Đăng nhập Cloud ngay tại chỗ** (không giả lập Cloud AI, không dẫn tới ngõ cụt) — **PASS**.
- `backend/test_eve_41.py` & `backend/test_eve_42.py`:
  - Checkpoint D1–D4, idempotency key, từ chối sửa bản nháp đã xuất bản, và xuất bản nguyên tử vào Linguistic KG + `sentence_patterns` — **PASS**.

---

## 3. Hạng mục còn chờ môi trường (`BLK-02`)

- Kiểm thử end-to-end gọi `POST https://dkxnhbzbyrthrlczbgii.supabase.co/functions/v1/content-studio` trực tiếp trên máy chủ Supabase thật đang ở trạng thái **`BLOCKED (BLK-02)`** vì remote hiện trả `HTTP 404 NOT_FOUND` (chưa deploy) và máy build chưa cài `supabase` CLI / chưa có `SUPABASE_ACCESS_TOKEN`.
