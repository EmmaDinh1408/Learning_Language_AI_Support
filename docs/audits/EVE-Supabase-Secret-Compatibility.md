# EVE 4.2.2 — Supabase Secret Compatibility Audit (Milestone C+)

**Phiên bản:** EVE 4.2.2 (`versionCode 20`, `versionName 4.2.2`)  
**Dự án Supabase:** `dkxnhbzbyrthrlczbgii`  
**Ngày kiểm toán:** 2026-12-10  
**Trạng thái:** **IMPLEMENTED / PASS (22/22 Edge Function Contract Tests PASS) / BLOCKED (Live Remote Deploy — `BLK-02`)**

---

## 1. Bảng ánh xạ đầy đủ 7 Secrets thực tế trên Supabase

Module dùng chung [`supabase/functions/_shared/ai-config.mjs`](../../supabase/functions/_shared/ai-config.mjs) chuẩn hóa toàn bộ đọc cấu hình cho các Edge Function để tận dụng **chính xác 7 Secrets hiện có trên Supabase** mà không cần tạo lại secret mới hay nhúng bất kỳ khóa bí mật nào vào APK/Frontend:

| # | Tên Secret trên Supabase | Vai trò trong `_shared/ai-config.mjs` | Edge Functions sử dụng | Trạng thái |
|---|---|---|---|---|
| 1 | **`AI_API_KEY`** | Khóa API chính (ưu tiên sau `EVE_AI_API_KEY` nếu có; hỗ trợ backward-compat với `GEMINI_API_KEY` / `OPENAI_API_KEY`) | `content-studio`, `voice-companion`, `adult-ai-demo` | **PASS** |
| 2 | **`EVE_AI_PROVIDER`** | Chọn adapter nhà cung cấp (`gemini`, `openai`, `groq`, `openrouter`, `deepseek`, `compatible`); mặc định suy luận an toàn theo base URL | `content-studio`, `voice-companion`, `adult-ai-demo` | **PASS** |
| 3 | **`EVE_AI_MODEL`** | Model chính (chuẩn hóa alias + bỏ tiền tố `models/`, regex an toàn `VALID_MODEL_RE`) | `content-studio`, `voice-companion`, `adult-ai-demo` | **PASS** |
| 4 | **`EVE_AI_BASE_URL`** | URL cơ sở HTTPS tùy chọn; chuẩn hóa loại bỏ `/v1/v1` hoặc `/chat/completions` trùng lặp; **chặn HTTP thường, credential nhúng, query/fragment** | `content-studio`, `voice-companion`, `adult-ai-demo` | **PASS** |
| 5 | **`EVE_AI_FALLBACK_MODEL`** | Model dự phòng bậc 1 khi model chính trả `429` / `5xx` / timeout | `content-studio`, `voice-companion`, `adult-ai-demo` | **PASS** |
| 6 | **`EVE_AI_SECONDARY_FALLBACK_MODEL`** | Model dự phòng bậc 2 (ví dụ `gemma-4-26b-a4b-it`), tự khử trùng lặp và bỏ qua an toàn nếu trống/sai định dạng | `content-studio`, `voice-companion`, `adult-ai-demo` | **PASS** |
| 7 | **`EVE_AI_ADVANCED_MODEL`** | Model nâng cao; được đặt đầu chuỗi ưu tiên khi `preferAdvanced: true` (dùng cho sinh gói nội dung dài/phức tạp trong `content-studio`) | `content-studio`, `voice-companion`, `adult-ai-demo` | **PASS** |

---

## 2. Cơ chế định tuyến & chống lỗi đã xác minh

1. **Chuỗi fallback khử trùng lặp (`resolveAiConfig`):**
   - Chế độ thường: `[EVE_AI_MODEL, EVE_AI_FALLBACK_MODEL, EVE_AI_SECONDARY_FALLBACK_MODEL, EVE_AI_ADVANCED_MODEL]`
   - Chế độ nâng cao (`preferAdvanced: true`): `[EVE_AI_ADVANCED_MODEL, EVE_AI_MODEL, EVE_AI_FALLBACK_MODEL, EVE_AI_SECONDARY_FALLBACK_MODEL]`
   - Tối đa `maxAttempts = 3` lượt upstream mỗi yêu cầu, nằm trong ngân sách timeout tổng (`16s` cho `content-studio`).
2. **Không lặp lại lỗi xác thực / yêu cầu sai:**
   - HTTP **`401` / `403`** → dừng ngay và trả `PROVIDER_AUTH_ERROR` (chống lãng phí quota & tránh khóa key).
   - HTTP **`400` / `422`** → dừng ngay và trả `PROVIDER_INVALID_REQUEST`.
   - HTTP **`429` / `5xx` / timeout** → chuyển sang model tiếp theo trong chuỗi fallback.
3. **Tóm tắt sức khỏe không rò rỉ bí mật (`summarizeAiHealth`):**
   - Chỉ trả về `{ state, provider, modelsConfigured, primaryModel, fallbackCount, mode }`.
   - **Tuyệt đối không** trả, in log hay phản chiếu giá trị `AI_API_KEY`, header `Authorization` / `x-goog-api-key`, hay chuỗi `sb_secret_`.

---

## 3. Bằng chứng kiểm thử tự động & quét bảo mật APK

- **`node --test supabase/functions/content-studio/index.test.mjs`** → **11/11 PASS**, bao gồm:
  - Test #10: `supports all 7 real Supabase Secrets with EVE_AI_ADVANCED_MODEL -> EVE_AI_MODEL -> fallback routing and zero secret leakage` — **PASS**.
  - Test #11: `never retries provider 401/403 authentication errors` — **PASS**.
- **`node --test supabase/functions/voice-companion/index.test.mjs`** → **4/4 PASS**.
- **`node --test supabase/functions/adult-ai-demo/handler.test.mjs`** → **6/6 PASS**.
- **`node --test supabase/functions/scenario-branch/handler.test.mjs`** → **1/1 PASS**.
- **Tổng hợp Edge Functions:** **22/22 PASS (`4.38s`)**.
- **Quét APK `android/app/build/outputs/eve/EVE-4.2.2.apk`** (toàn bộ 35 file Python trong `assets/chaquopy/app.imy` + 197 file Web trong `assets/web/`): **`Secret hits in APK (py + web): []`** (0 khóa bí mật rò rỉ).
