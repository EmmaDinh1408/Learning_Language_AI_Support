# EVE 4.2 — Ma trận Kiểm thử Tổng hợp (Test Matrix)

**Ngày chạy gần nhất:** 10/12/2026  
**Tổng kết tự động:** **105/105 PASS** (`0 FAIL`, `0 ERROR`, `0 SKIP`) + **522-utterance 5-baseline Benchmark PASS** + **Frontend `tsc --noEmit` & Vite Build PASS** + **APK 4.2 Artifact Verification PASS**.

---

## 1. Bộ kiểm thử tự động đã chạy & xác minh

| Nhóm kiểm thử | Lệnh thực thi | Kết quả | Thời gian | Phạm vi chính |
|---|---|---|---:|---|
| **Python Backend (Toàn bộ)** | `python -m unittest discover -s backend -p "test_*.py"` | **72/72 PASS** | `46.938s` | 63 bài hồi quy V1–V4.1 + 9 bài EVE 4.2 ([`test_eve_42.py`](../../backend/test_eve_42.py)) |
| **Model & Safety** | `python -m unittest discover -s model -p "test_*.py"` | **20/20 PASS** | `0.013s` | Offline Companion, bộ lọc an toàn trẻ em, kiến thức song ngữ |
| **Supabase Edge Functions** | `node --test supabase/functions/content-studio/index.test.mjs supabase/functions/voice-companion/index.test.mjs` | **13/13 PASS** | `134.37ms` | 9 ca bảo mật/JWT/quota/timeout/schema `content-studio` + 4 ca `voice-companion` |
| **Frontend TypeScript & Vite** | `npx tsc --noEmit && npm run build` | **PASS (0 errors)** | `630ms` | Biên dịch React/TS, `AacComposer.tsx`, `coreVocabulary.ts`, `DeviceParent.tsx` |
| **AI AAC Benchmark (522 câu)** | `python -m backend.benchmark_aac_v42` | **PASS** | ~6s | 5 ablation baselines A–E + stress 1..1.000 thẻ |
| **APK Build & Verification** | Gradle `:app:assembleDebug` + `apksigner` + `zipalign` + `aapt2` + ZIP/secret scan | **PASS** | `52s` | `../../pc-apk` (`vc18`, `4.2`), `secret_leaks=[]`, legacy APKs bất biến |

---

## 2. Chi tiết 9 bài kiểm thử mới EVE 4.2 (`backend/test_eve_42.py`)

| # | Tên test case | Nội dung xác minh | Kết quả |
|---|---|---|---|
| 1 | `test_unlimited_sentence_lengths_and_1000_card_stress` | Lưu + phân tích câu độ dài `1, 5, 10, 20, 50, 100, 200, 500, 1000` thẻ, xác minh SQLite roundtrip 1.000 thẻ & độ trễ O(1) | **PASS** |
| 2 | `test_duplicates_punctuation_paragraphs_and_guest_mode` | Thẻ lặp, dấu câu, xuống dòng nhiều đoạn, và chế độ khách ngoại tuyến (Tầng 1–5) | **PASS** |
| 3 | `test_mandatory_edge_cases_and_safety_policy` | Đủ 8 ca biên bắt buộc (19.8): *ông muốn thêm vợ*, *con ghét mẹ*, *con muốn đánh bạn*, báo hại, *uống bánh mì*, *cá biết bay*, *đánh răng* vs *đánh đàn* | **PASS** |
| 4 | `test_pipeline_a_survives_pipeline_b_failure` | Giả lập lỗi SQLite ở Linguistic KG → trả `degraded: true` an toàn, Pipeline A ghi sự kiện bình thường | **PASS** |
| 5 | `test_hidden_wrong_locale_and_cross_profile_isolation` | Thẻ ẩn & thẻ thiếu nhãn EN không lọt gợi ý; thẻ tùy chỉnh Hồ sơ 1 không rò rỉ sang Hồ sơ 2 | **PASS** |
| 6 | `test_privacy_history_off_and_parent_aac_settings` | Lưu `parent/aac-settings` (gồm `guidedSupportLevel: "detailed"`), giữ nguyên 4 khóa `state["settings"]`, chế độ `free` trả `[]` | **PASS** |
| 7 | `test_content_studio_linguistic_d1_d4_publish_and_plain_summary` | D1–D3 tạo gói ngôn ngữ + `parentSummary` không chứa thuật ngữ kỹ thuật + D4 xuất bản nguyên tử sinh `linguisticEdges` & `linguisticPatterns` | **PASS** |
| 8 | `test_v41_to_v42_upgrade_migration_zero_data_loss` | Mở lại DB giả lập V4.1 (chưa có bảng `kg_ling_*`) bằng EVE 4.2 → bảo toàn tên bé, cài đặt, thẻ tùy chỉnh & khởi tạo mặc định `aacSettings` | **PASS** |
| 9 | `test_core_vocabulary_and_essential_communication_integrity` | 0 trùng ID giữa 72 thẻ Core Vocabulary và 50 thẻ mặc định; 11 cụm Essential đầy đủ song ngữ VI/EN | **PASS** |

---

## 3. Hạng mục bị chặn (`BLOCKED`) & Chưa chạy (`NOT RUN`)

| Mã | Hạng mục | Trạng thái | Nguyên nhân thực tế |
|---|---|---|---|
| **BLK-01** | Nghiệm thu thiết bị Android vật lý (cài mới, nâng cấp từ 4.1, mic native, Piper TTS câu dài, TalkBack, 4 GB RAM) | **BLOCKED** | `adb devices` trống (`List of devices attached`) trên máy kiểm thử |
| **BLK-02** | Deploy live Edge Function `content-studio` & gọi Cloud AI trực tiếp trên dự án Supabase | **BLOCKED** | Không có `supabase` CLI trên máy build; endpoint live hiện trả HTTP `404` |
| **UX-REAL** | Đánh giá trực tiếp với phụ huynh / trẻ em thật | **NOT RUN** | Nằm ngoài phạm vi kiểm thử tự động; yêu cầu thử nghiệm hiện trường có đồng thuận |
