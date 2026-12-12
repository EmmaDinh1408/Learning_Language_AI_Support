# EVE 4.2 — Kiểm toán Toàn diện Hệ thống (Full Audit)

**Ngày kiểm toán:** 10/12/2026  
**Phiên bản:** `EVE 4.2 — Intelligent AAC & Context-Aware Communication` (`versionCode 18`, `versionName 4.2`)  
**Baseline đối chiếu:** `../../pc-apk` (`5.1.4`, `vc16`) và `../../pc-apk` (`4.1`, `vc17`) — cả hai được bảo toàn nguyên vẹn.

---

## 1. Bảng đối chiếu trạng thái theo từng mục Master Prompt (19.0 – 19.26)

| Mục | Hạng mục | Trạng thái mã | Trạng thái kiểm thử | Bằng chứng chính |
|---|---|---|---|---|
| 19.0 | Bảo toàn Baseline & Checkpoint | `IMPLEMENTED` | `PASS` | `docs/EVE-4.2-Implementation-Checkpoint.md`, SHA-256 2 APK cũ bất biến |
| 19.1 | Triết lý & Quyền tự chủ của trẻ | `IMPLEMENTED` | `PASS` | `AacComposer.tsx`, `intelligent_aac.py` (không kiểm duyệt câu gốc) |
| 19.2A | Nghiệm thu Android vật lý (BLK-01) | `PARTIAL` | `BLOCKED` | `adb devices` trống — không có điện thoại/emulator kết nối |
| 19.2B | Bảo mật Edge Function `content-studio` (BLK-02) | `IMPLEMENTED` | `PASS` (local) / `BLOCKED` (live) | 9/9 test bảo mật/schema PASS (`index.test.mjs`); thiếu `supabase` CLI |
| 19.3 | Tách Pipeline A & Pipeline B | `IMPLEMENTED` | `PASS` | `test_pipeline_a_survives_pipeline_b_failure` PASS |
| 19.4 | 3 chế độ AAC (`free` / `smart` / `guided`) | `IMPLEMENTED` | `PASS` | `AacComposer.tsx`, `DeviceParent.tsx`, `test_eve_42.py` |
| 19.5 | Core Vocabulary & Essential Communication | `IMPLEMENTED` | `PASS` | 72 thẻ cốt lõi + 11 cụm thiết yếu, 0 trùng ID |
| 19.6 | Câu không giới hạn độ dài (Bỏ mốc 5 thẻ) | `IMPLEMENTED` | `PASS` | Lưu & phân tích 1..1.000 thẻ PASS, phát âm thanh phân đoạn |
| 19.7 | Engine suy luận 6 tầng Việt–Anh | `IMPLEMENTED` | `PASS` | `backend/intelligent_aac.py`, benchmark 522 câu |
| 19.8 | Chính sách An toàn Gợi ý & 8 ca biên | `IMPLEMENTED` | `PASS` | 8/8 ca biên PASS, `unsafeSuggestionRate = 0.0%` |
| 19.9 | Xếp hạng lai & 5 chế độ Ablation | `IMPLEMENTED` | `PASS` | `benchmark_aac_v42.py` xác minh đủ 5 baseline A–E |
| 19.10 | Linguistic Knowledge Graph (11 quan hệ) | `IMPLEMENTED` | `PASS` | `kg_ling_nodes`, `kg_ling_edges`, `kg_approved_patterns` |
| 19.11 | Chủ đề động & Content Studio D1–D4 | `IMPLEMENTED` | `PASS` | Xuất bản nguyên tử KG + `parentSummary` tiếng Việt dễ hiểu |
| 19.12 | Guided AAC trong Bài học hằng ngày | `IMPLEMENTED` | `PASS` | Nhiều chuỗi đúng ngữ nghĩa + nút thoát 1 chạm sang AAC Tự do |
| 19.13 | Phân đoạn câu dài O(1) & Revision drop | `IMPLEMENTED` | `PASS` | `segment_long_sentence`, `revisionRef` trong `AacComposer.tsx` |
| 19.14 | Lọc thẻ ẩn / ngôn ngữ / cô lập hồ sơ | `IMPLEMENTED` | `PASS` | `test_hidden_wrong_locale_and_cross_profile_isolation` PASS |
| 19.15 | Giao diện AAC Composer & Accessibility | `IMPLEMENTED` | `PASS` (static/build) | Điều hướng nút trái/phải/xóa/undo/redo hỗ trợ TalkBack, thanh gợi ý cố định |
| 19.16 | Cấu hình Intelligent AAC trong Góc phụ huynh | `IMPLEMENTED` | `PASS` | Nằm gọn trong tab `Cài đặt` (giữ nguyên 3 tab chính) |
| 19.17 | Ngôn ngữ giao diện đời thường (Zero Jargon) | `IMPLEMENTED` | `PASS` | Đã kiểm tra tự động không chứa từ kỹ thuật trong `parentSummary` & UI |
| 19.18 | Song ngữ Việt–Anh độc lập | `IMPLEMENTED` | `PASS` | Bộ quy tắc, KG, benchmark song ngữ VI/EN |
| 19.19 | Hiệu năng, RAM & Phân đoạn âm thanh | `IMPLEMENTED` | `PASS` (PC) / `BLOCKED` (device) | p95 `16.705 ms` (test), 1.000 thẻ `6.596 ms`, RAM delta `0.072 MB` |
| 19.20 | Quyền riêng tư, Lịch sử tắt & Hardening Bridge | `IMPLEMENTED` | `PASS` | `MainActivity.kt` xoay vòng token 6h, kiểm tra origin, constant-time verify |
| 19.21 | Bộ kiểm thử toàn diện & Stress 1.000 thẻ | `IMPLEMENTED` | `PASS` | **105/105** automated tests PASS (72 backend + 20 model + 13 Edge) |
| 19.22 | Benchmark 522 câu song ngữ (5 baselines) | `IMPLEMENTED` | `PASS` | `backend/data/aac_benchmark_results_v42.json` |
| 19.23 | Build `../../pc-apk` | `IMPLEMENTED` | `PASS` | `versionCode 18`, `versionName 4.2`, `289,115,074` bytes |
| 19.24 | Xác minh Artifact phát hành | `IMPLEMENTED` | `PASS` | `apksigner` v2+v3 (`9756ef9e...`), `zipalign`, `aapt2`, `secret_leaks=[]` |
| 19.25 | Bộ tài liệu EVE 4.2 đầy đủ | `IMPLEMENTED` | `PASS` | 11 tài liệu mới + cập nhật `README.md`, `Draft.md`, `version.md` |

---

## 2. Lỗi thực tế phát hiện và đã sửa trong quá trình kiểm toán EVE 4.2

1. **Lỗi không khớp enum `guidedSupportLevel` giữa UI và Backend (Đã phát hiện & sửa):**
   - *Phát hiện:* `DeviceParent.tsx` và `deviceApi.ts` gửi giá trị `"detailed"` cho mức *"Chi tiết từng bước"*, trong khi `backend/workspace.py` ban đầu kiểm tra `ALLOWED_GUIDED_LEVELS = ("gentle", "standard", "structured")` gây `HTTP 400`.
   - *Khắc phục:* Chuẩn hóa `ALLOWED_GUIDED_LEVELS = ("gentle", "standard", "detailed")` trong [`backend/workspace.py`](../backend/workspace.py) kèm tương thích ngược ánh xạ `"structured" → "detailed"`. Xác minh PASS bằng `test_privacy_history_off_and_parent_aac_settings`.
2. **Hardening cầu nối Android `EveAndroidAudio` (Đã nâng cấp trong [`MainActivity.kt`](../android/app/src/main/java/vn/eve/language/MainActivity.kt)):**
   - Bổ sung giới hạn thời hạn token (TTL 6 giờ), xoay vòng token an toàn, so sánh hằng thời gian (`MessageDigest.isEqual`), xác thực origin `127.0.0.1` và hủy ghi âm khi WebView điều hướng khỏi trang.
3. **Bảo mật Edge Function `content-studio` (Đã nâng cấp trong [`handler.mjs`](../supabase/functions/content-studio/handler.mjs)):**
   - Bổ sung kiểm tra JWT hết hạn trước khi gọi upstream, từ chối JWT giả mạo (HTTP `401`), kiểm tra quyền chéo tài khoản (HTTP `403`), giới hạn tốc độ (HTTP `429`), timeout chuẩn (HTTP `504`), kiểm định schema đầu ra nghiêm ngặt (HTTP `502`).
4. **Sạch gói APK Chaquopy ([`android/app/build.gradle`](../android/app/build.gradle)):**
   - Loại trừ thêm `benchmark_*.py` bên cạnh `test_*.py` trong tác vụ `copyEvePython` để `assets/chaquopy/app.imy` chỉ chứa mã sản phẩm (34 module `.pyc`, 0 tệp test/benchmark).

---

## 3. Lưu ý trung thực về khoảng trống còn mở

- **BLK-01 (Thiết bị Android thật):** Chưa nghiệm thu cài đặt/nâng cấp/TalkBack/mic/âm thanh câu dài trên điện thoại ARM64 vật lý vì máy kiểm thử không kết nối thiết bị ADB.
- **BLK-02 (Live Cloud AI Deploy):** `supabase/functions/content-studio` đã đạt 9/9 test bảo mật cục bộ nhưng chưa triển khai lên dự án Supabase thực tế do thiếu `supabase` CLI trên máy build.
- **Phạm vi benchmark:** Tập 522 câu trong `aac_benchmark_v42.json` là **dữ liệu tổng hợp (synthetic)** không chứa dữ liệu trẻ thật; cần kiểm chứng thêm trải nghiệm thực tế của phụ huynh/trẻ trong giai đoạn thử nghiệm có đồng thuận.
