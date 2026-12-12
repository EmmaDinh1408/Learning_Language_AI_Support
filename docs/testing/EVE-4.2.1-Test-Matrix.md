# EVE 4.2.1 — Consolidated QA Test Matrix

**Phiên bản:** EVE 4.2.1 — Usability, Audio Accessibility & Functional Refinement (`versionCode 19`, `versionName 4.2.1`)  
**Ngày chạy kiểm thử:** 2026-12-10  
**APK kiểm chứng:** `android/app/build/outputs/eve/EVE-4.2.1.apk` (`289,144,056` bytes, SHA-256 `3be1e7882109159b087c7f2bbca4d868375c3e42fbcce0e805930539a2b26fe9`)

---

## 1. Tổng hợp kết quả kiểm thử tự động & Build

| Bộ kiểm thử / Kiểm chứng | Lệnh thực thi | Kết quả | Thời gian |
|---|---|---|---:|
| **EVE 4.2.1 Dedicated Suite** | `python -m unittest backend.test_eve_421 -v` | **6/6 PASS** | `5.562s` |
| **Full Backend Regression** | `python -m unittest discover -s backend -p "test_*.py"` | **78/78 PASS** | `72.006s` |
| **Model & Safety Suite** | `python -m unittest discover -s model -p "test_*.py" -v` | **20/20 PASS** | `0.025s` |
| **Supabase Edge (`content-studio`)** | `node --test supabase/functions/content-studio/index.test.mjs` | **9/9 PASS** | `0.210s` |
| **Supabase Edge (`voice-companion`)** | `node --test supabase/functions/voice-companion/index.test.mjs` | **4/4 PASS** | `0.174s` |
| **Frontend TypeScript & Vite Build** | `npx tsc --noEmit && npm run build` | **PASS (0 errors)** | `11.344s` |
| **Android Gradle Build (`vc19`)** | `gradle.bat :app:assembleDebug --no-daemon --console=plain` | **BUILD SUCCESSFUL** | `61.409s` |
| **APK Static Verification** | `aapt2` + `apksigner` v2/v3 + `zipalign -c 4` + `app.imy`/secret scan | **PASS (`LEAKED: []`, `SECRETS: []`, 744 speech files)** | `2.301s` |
| **On-Device Android Tests** | `adb devices -l` | **BLOCKED (`BLK-01` — 0 devices attached)** | — |
| **Live Supabase Edge Deploy** | `supabase` CLI | **BLOCKED (`BLK-02` — CLI not installed)** | — |

**Tổng bài kiểm thử tự động đã chạy:** **111/111 PASS (0 FAIL, 0 ERROR)**.

---

## 2. Ma trận chi tiết theo nhóm mã kiểm thử

### 2.1 UX & Audio Accessibility (`UX-001` – `UX-020`)

| Mã TC | Mô tả kiểm thử | Trạng thái | Bằng chứng |
|---|---|---|---|
| `UX-001` | Nút Đăng nhập / Đăng xuất trên Top bar dạng icon gọn (`LogIn`/`LogOut`), `aria-label` đầy đủ | **IMPLEMENTED / PASS (Build)** | `DeviceApp.tsx`, `device.css` |
| `UX-002` | Bấm Đăng xuất hiện hộp thoại xác nhận; bấm Hủy giữ nguyên câu AAC đang ghép | **IMPLEMENTED / PASS (Build)** | `DeviceApp.tsx` |
| `UX-003` | Nút ngôn ngữ hiển thị `VIE` / `EN` kèm biểu tượng `<Check/>` phi màu sắc | **IMPLEMENTED / PASS (Build)** | `DeviceApp.tsx` |
| `UX-004` | Đổi ngôn ngữ `VIE ↔ EN` tự phát giọng xác nhận bằng ngôn ngữ mới | **IMPLEMENTED / PASS (Build)** | `DeviceApp.tsx` + `audioAccessibility.ts` |
| `UX-005` | `EveAudioAccessibilityManager` thực thi 6 cấp ưu tiên (`ESSENTIAL > ... > BUTTON`) | **IMPLEMENTED / PASS (Build)** | `audioAccessibility.ts` |
| `UX-006` | Âm thanh hỗ trợ đọc chỉ dùng clip cục bộ + Piper TTS (0 Cloud TTS) | **PASS** | `audioAccessibility.ts`, `deviceAudio.ts`, `server.py` |
| `UX-007` | Mở micro tự chặn/dừng âm thanh TTS đang phát | **IMPLEMENTED / PASS (Code)** | `audioAccessibility.setMicActive(true)` |
| `UX-008` | Cài đặt `audioFeedback` lưu và áp dụng độc lập cho từng hồ sơ trẻ | **PASS** | `test_eve_421.py` (`test_audio_feedback_settings_persist_per_profile`) |
| `UX-009` | Đổi hồ sơ trẻ dừng ngay âm thanh đang phát của hồ sơ cũ | **IMPLEMENTED / PASS (Code)** | `DeviceApp.tsx` + `audioAccessibility.stopAll()` |
| `UX-010` | `<AacCard>` thống nhất giao diện cho Default, Core, Topic, Personal, AI, Suggestions, Lessons, Scenarios | **PASS (Build & Static)** | `AacCard.tsx`, `AacComposer.tsx`, `DailyLessons.tsx`, `ChildActivities.tsx` |
| `UX-011` | Loại bỏ 100% biểu tượng `<Sparkles/>` chung chung khỏi thẻ AAC; dùng vector riêng `aacSymbols.tsx` | **PASS (Static Grep)** | `aacSymbols.tsx`, `AacCard.tsx` |
| `UX-012` | Tab `"Tất cả"` / `"All"` khử trùng lặp Default + Core + Personal + AI-published | **PASS (Unit & Build)** | `AacComposer.tsx`, `test_eve_421.py` |
| `UX-013` | Tab `"Tất cả"` hiển thị tổng số thẻ thực, loại trừ thẻ ẩn và 5 thẻ dấu câu | **PASS (Unit & Build)** | `AacComposer.tsx`, `EVE-Vocabulary-Audit.md` |
| `UX-014` | Tổng kho từ vựng AAC song ngữ duy nhất ≥ 150 thẻ | **PASS (166 unique bilingual cards)** | `test_eve_421.py`, `EVE-Vocabulary-Audit.md` |
| `UX-015` | 100% khớp ID giữa Python `core_vocabulary.py` và TS `coreVocabulary.ts` | **PASS (121/121 exact match)** | `test_eve_421.py` |
| `UX-016` | Lịch hôm nay: chạm ảnh/tiêu đề đọc tên hoạt động + ghi chú, **không** đánh dấu xong | **IMPLEMENTED / PASS (Build)** | `ChildActivities.tsx#Today` |
| `UX-017` | Lịch hôm nay: nút Nghe / Xem bước / Đánh dấu xong tách biệt rõ ràng | **IMPLEMENTED / PASS (Build)** | `ChildActivities.tsx#Today` |
| `UX-018` | Lịch nhiều bước có nút phát lại âm thanh cho từng bước | **IMPLEMENTED / PASS (Build)** | `ChildActivities.tsx#Today` |
| `UX-019` | Bảo toàn 11 cụm Giao tiếp thiết yếu 1 chạm & ghép câu không giới hạn độ dài | **PASS** | `test_eve_42.py`, `test_eve_421.py` |
| `UX-020` | Kiểm thử trải nghiệm chạm & loa thực tế trên điện thoại Android | **BLOCKED (`BLK-01`)** | Chờ thiết bị vật lý |

### 2.2 Microphone (`MIC-001` – `MIC-010`) & Voice Privacy (`VOICE-001` – `VOICE-010`)

- **Microphone (`MIC-001`–`MIC-010`):** 10/10 hạng mục **PASS (Code / Kotlin Compile / Backend WAV Loopback)**; kiểm thử phần cứng micro thật trên điện thoại đánh dấu trung thực **`BLOCKED (BLK-01)`**. Chi tiết tại [EVE-Microphone-Acceptance.md](EVE-Microphone-Acceptance.md).
- **Voice Privacy (`VOICE-001`–`VOICE-010`):** 10/10 hạng mục **PASS (Automated & Static)**; bắt gói mạng thực địa và logcat máy thật đánh dấu **`BLOCKED (BLK-01)`**. Chi tiết tại [EVE-Voice-Privacy-Test.md](EVE-Voice-Privacy-Test.md) & [EVE-Voice-Data-Flow-Audit.md](../audits/EVE-Voice-Data-Flow-Audit.md).

### 2.3 Dashboard Accuracy (`DATA-001` – `DATA-008`) & Adaptive Learning (`ADAPT-001` – `ADAPT-008`)

- **Dashboard (`DATA-001`–`DATA-008`):** **8/8 PASS** trên bộ dữ liệu tổng hợp 40+ ngày vắt năm 12/2025 → 01/2026 & đa hồ sơ. Chi tiết tại [EVE-Dashboard-Accuracy-Test.md](EVE-Dashboard-Accuracy-Test.md).
- **Adaptive Learning (`ADAPT-001`–`ADAPT-008`):** **8/8 PASS** trên 3 hồ sơ tổng hợp A/B/C, xác nhận override phụ huynh, tính diff chính xác, đồng bộ ngay `DailyLessons` và 0 reset tiến độ. Chi tiết tại [EVE-Adaptive-Learning-Regression.md](EVE-Adaptive-Learning-Regression.md).

### 2.4 UI Consistency & Placeholder Hygiene (`UI-001` – `UI-010`)

| Mã TC | Mô tả kiểm thử | Trạng thái | Bằng chứng |
|---|---|---|---|
| `UI-001` | Góc phụ huynh giữ đúng 3 tab chính (không phình thêm tab mới) | **PASS** | `DeviceParent.tsx` |
| `UI-002` | Không còn KPI `"Thẻ đã ẩn"` trong Dashboard Tiến độ | **PASS** | `DeviceParent.tsx` |
| `UI-003` | Thay `<details>` thô bằng `<AccordionSection>` có `ChevronDown`/`ChevronUp` + `aria-expanded` | **PASS** | `UiHelpers.tsx`, `DeviceParent.tsx` |
| `UI-004` | Dải cuộn ngang dùng `<HorizontalScrollStrip>` có nút `ChevronLeft`/`ChevronRight` tương tác thật | **PASS** | `UiHelpers.tsx`, `AacComposer.tsx`, `ChildActivities.tsx`, `DeviceParent.tsx` |
| `UI-005` | 0 placeholder (`TODO`, `FIXME`, `coming soon`, `sắp ra mắt`, `mockup`, `Lorem ipsum`) trong `frontend/src/` | **PASS (0 grep matches)** | `EVE-UI-UX-Refinement-Audit.md` |
| `UI-006` | Bảo toàn hệ màu `--eve-*` thân thiện cảm giác cho trẻ tự kỷ | **PASS** | `device.css` |
| `UI-007` | Giữ nguyên 5 mức tốc độ đọc (`0.5×` – `1.5×`) & cài đặt giọng đọc theo hồ sơ | **PASS** | `DeviceParent.tsx`, `workspace.py` |
| `UI-008` | Build TypeScript strict (`tsc --noEmit`) & Vite production sạch 0 lỗi | **PASS** | `0 errors`, `993ms` |
| `UI-009` | Đóng gói sạch `EVE-4.2.1.apk` (không rò test/benchmark/secret) | **PASS** | `LEAKED: []`, `SECRETS: []` |
| `UI-010` | Kiểm thử hiển thị trên màn hình điện thoại thật (`360dp`, chữ `130%`, xoay ngang, TalkBack) | **BLOCKED (`BLK-01`)** | Chờ thiết bị vật lý |
