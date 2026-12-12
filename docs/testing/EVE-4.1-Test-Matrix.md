# EVE 4.1 — Ma trận Kiểm thử Toàn diện (Test Matrix)

- **Phiên bản kiểm thử:** EVE 4.1 (`versionCode 17`, `versionName 4.1`, `../../pc-apk`)
- **Ngày chạy:** 2026-12-10
- **Quy ước trạng thái trung thực:**
  - `PASS`: Đã chạy trực tiếp và vượt qua bằng bằng chứng thực tế trong phiên này.
  - `FAIL`: Đã chạy và thất bại.
  - `BLOCKED`: Không thể chạy trực tiếp do thiếu thiết bị Android thật (`adb devices` trống) hoặc thiếu `supabase` CLI/credentials trên máy build.
  - `NOT RUN`: Chưa thực thi.

---

## 1. Tóm tắt Kết quả Kiểm thử Tự động

| Bộ kiểm thử | Lệnh thực thi | Kết quả | Thời gian |
|---|---|---|---|
| Python Backend Unit & Integration (`backend/test_*.py`) | `py -3.12 -u -m unittest discover -s backend -p "test_*.py" -v` | **63 / 63 PASS** | 38.898s |
| Python Model & Safety (`model/test_*.py`) | `py -3.12 -u -m unittest discover -s model -p "test_*.py" -v` | **20 / 20 PASS** | 0.022s |
| Supabase Edge Functions (`content-studio` + `voice-companion`) | `node --test supabase/functions/content-studio/index.test.mjs supabase/functions/voice-companion/index.test.mjs` | **7 / 7 PASS** | 132.25ms |
| Frontend TypeScript Check & Production Build | `npx tsc --noEmit && npm run build` | **PASS (0 errors)** | 843ms |
| Android Hybrid APK Build (`:app:assembleDebug`) | `gradle.bat :app:assembleDebug --no-daemon --console=plain` | **PASS (`BUILD SUCCESSFUL`)** | 44s |
| APK Signing, Alignment, Badging & Secret Scan | `apksigner` + `zipalign` + `aapt2` + Python ZIP/Secret audit | **PASS (`0 leaks`, canonical cert `9756ef9e...`)** | 3.8s |
| Physical Android Device Acceptance (BUG-001/002/003/004) | `adb devices` (trống — không có điện thoại kết nối) | **BLOCKED** | — |
| Live Supabase Edge Function Deploy (`content-studio`) | `supabase` CLI không cài đặt trên máy build | **BLOCKED** | — |

---

## 2. Chi tiết 50 Test Case (TC-001 — TC-050)

| ID | Nhóm | Mô tả kiểm thử | Môi trường / Bằng chứng | Trạng thái |
|---|---|---|---|---|
| TC-001 | BUG-001 Session | Chuyển app đa nhiệm < thời gian tự khóa giữ nguyên chế độ phụ huynh, tab và bản nháp | Unit/Logic (`workspace.py`, `DeviceApp.tsx`, `MainActivity.kt`) **PASS**; Điện thoại thật **BLOCKED** | **BLOCKED (Device) / PASS (Code)** |
| TC-002 | BUG-001 Session | Đổi thời gian tự khóa `1 / 5 / 10 / 15` phút và lưu theo hồ sơ | `backend/test_eve_41.py` (`test_auto_lock_and_pin_security`) | **PASS** |
| TC-003 | BUG-001 Session | Nhấn "Khóa ngay" hoặc hết hạn tự khóa yêu cầu PIN, mở khóa lại khôi phục bản nháp | `backend/test_eve_41.py` + `DeviceApp.tsx` / `DeviceParent.tsx` | **PASS (API/Logic)** |
| TC-004 | BUG-002 Photo Picker | Mở Photo Picker / SAF khi thêm thẻ không thoát chế độ phụ huynh, giữ nguyên nhãn VI/EN | `MainActivity.kt` (`pickerInProgress`, `eve-picker-state`) + `sessionStorage` draft; Điện thoại thật **BLOCKED** | **BLOCKED (Device) / PASS (Code)** |
| TC-005 | BUG-002 Photo Picker | Hủy chọn ảnh hoặc chọn nhiều lần liên tiếp không crash, giữ nguyên form | `MainActivity.kt` (`onActivityResult` cancel cleanup) + `DeviceParent.tsx` | **BLOCKED (Device) / PASS (Code)** |
| TC-006 | BUG-002 Camera | Chụp ảnh qua `EveCaptureProvider` (`vn.eve.language.capture`) trả URI hợp lệ không cần quyền bộ nhớ rộng | `AndroidManifest.xml` (0 storage permissions) + `EveCaptureProvider.kt` compile PASS; Điện thoại thật **BLOCKED** | **BLOCKED (Device) / PASS (Build)** |
| TC-007 | BUG-003 Mic | Xin quyền `RECORD_AUDIO`, thu âm Native `AudioRecord` 16 kHz mono 16-bit PCM → WAV base64 | `NativeAudioRecorder.kt` + `MainActivity.kt` compile PASS; Mic điện thoại thật **BLOCKED** | **BLOCKED (Device) / PASS (Build)** |
| TC-008 | BUG-003 Mic | `hasMicrophoneSupport()` nhận diện Native Android Bridge kể cả khi `navigator.mediaDevices` vắng mặt | `deviceAudio.ts`, `VoiceChat.tsx`, `ChildActivities.tsx` (`tsc` PASS) | **PASS (Static/Build)** |
| TC-009 | BUG-003 Mic | Từ chối quyền micro vĩnh viễn hiển thị thông báo dễ hiểu + nút mở Cài đặt Android | `MainActivity.kt` (`openAppSettings`) + `VoiceChat.tsx` / `ChildActivities.tsx` | **BLOCKED (Device) / PASS (Code)** |
| TC-010 | BUG-003 Mic | Dừng micro và TTS sạch khi app xuống nền (`eve-audio-stop`) mà không khóa phiên phụ huynh | `MainActivity.kt` (`onPause`/`onStop`) + `DeviceApp.tsx` | **BLOCKED (Device) / PASS (Code)** |
| TC-011 | BUG-008 Speech Rate | Hỗ trợ 5 mức tốc độ đọc `0.5×, 0.75×, 1.0×, 1.25×, 1.5×` + migration `0.8 → 0.75` | `backend/test_eve_41.py` (`test_speech_rate_normalization_and_migration`) | **PASS** |
| TC-012 | BUG-008 Speech Rate | Bảo toàn cao độ giọng nói (`preservesPitch = true`) khi thay đổi tốc độ đọc | `frontend/src/speech.ts`, `frontend/src/deviceAudio.ts` (`tsc` & build PASS) | **PASS (Code/Build)** |
| TC-013 | Dynamic Topics | Tạo, sửa, sắp xếp, ẩn/hiện, nhân bản chủ đề động không giới hạn 5 chủ đề cố định | `backend/test_eve_41.py` (`test_dynamic_topics_crud_and_safe_archive`) | **PASS** |
| TC-014 | Dynamic Topics | Lưu trữ/xóa chủ đề an toàn tự động chuyển thẻ sang chủ đề thay thế, không mồ côi thẻ | `backend/test_eve_41.py` (`test_dynamic_topics_crud_and_safe_archive`) | **PASS** |
| TC-015 | Unified Planner | Tạo/sửa/xóa hoạt động gắn ngày cụ thể (`YYYY-MM-DD`), không ghi đè sang ngày khác | `backend/test_eve_41.py` (`test_unified_planner_date_scoped_overlap_templates_and_versions`) | **PASS** |
| TC-016 | Unified Planner | Cảnh báo trùng giờ (overlap detection) trong cùng một ngày | `backend/test_eve_41.py` (`test_unified_planner_date_scoped_overlap_templates_and_versions`) | **PASS** |
| TC-017 | Unified Planner | Sao chép ngày (`copy-day`), áp dụng 3 mẫu tuần, duyệt phiên bản & khôi phục phiên bản cũ | `backend/test_eve_41.py` (`test_unified_planner_date_scoped_overlap_templates_and_versions`) | **PASS** |
| TC-018 | Knowledge Graph | Xây dựng KG nhẹ trong SQLite, gợi ý lộ trình có lý do giải thích (explainable path) | `backend/test_eve_41.py` (`test_knowledge_graph_adaptive_path_and_profile_differentiation`) | **PASS** |
| TC-019 | Knowledge Graph | Hai hồ sơ với lịch sử khác nhau nhận lộ trình học tập thích ứng khác nhau | `backend/test_eve_41.py` (`test_knowledge_graph_adaptive_path_and_profile_differentiation`) | **PASS** |
| TC-020 | Knowledge Graph | Phụ huynh xác nhận "Đã nắm vững" / "Cần ôn lại" cập nhật trọng số lộ trình ngay | `backend/test_eve_41.py` (`test_knowledge_graph_adaptive_path_and_profile_differentiation`) | **PASS** |
| TC-021 | Daily Lessons | Tạo bài học ngắn hàng ngày gồm đầy đủ 10 dạng hoạt động microlearning | `backend/test_eve_41.py` (`test_daily_lessons_10_types_resume_and_skip_speaking`) | **PASS** |
| TC-022 | Daily Lessons | Tạm dừng và tiếp tục bài học (`idempotent resume`) không mất bước đã làm hay đếm trùng | `backend/test_eve_41.py` (`test_daily_lessons_10_types_resume_and_skip_speaking`) | **PASS** |
| TC-023 | Daily Lessons | Tùy chọn bỏ qua bước nói cho trẻ chưa sẵn sàng nói vẫn hoàn tất bài học nhẹ nhàng | `backend/test_eve_41.py` (`test_daily_lessons_10_types_resume_and_skip_speaking`) | **PASS** |
| TC-024 | Scenarios v4.1 | Thư viện có `>= 22` tình huống mẫu Việt–Anh đa lượt, rẽ nhánh hoạt động ngoại tuyến | `backend/test_eve_41.py` (`test_scenarios_v41_library_100_turns_and_validator`) | **PASS** |
| TC-025 | Scenarios v4.1 | Hỗ trợ tạo, kiểm định và chạy tình huống rẽ nhánh lên tới **100 lượt** (`100 nodes`) | `backend/test_eve_41.py` (`test_scenarios_v41_library_100_turns_and_validator`) | **PASS** |
| TC-026 | Scenarios v4.1 | Bộ kiểm định đồ thị phát hiện node chết, tham chiếu sai, thiếu nhánh kết thúc | `backend/test_eve_41.py` (`test_scenarios_v41_library_100_turns_and_validator`) | **PASS** |
| TC-027 | AI Content Studio | Pipeline D1→D2→D3→D4 tạo chủ đề, 20 thẻ, bài học, tình huống, lộ trình có kiểm duyệt | `backend/test_eve_41.py` (`test_content_studio_d1_to_d4_honesty_and_atomic_publish`) | **PASS** |
| TC-028 | AI Content Studio | Không giả mạo dữ liệu offline thành Cloud AI (nhãn nguồn `offline_starter_template` minh bạch) | `backend/test_eve_41.py` + `supabase/functions/content-studio/index.test.mjs` | **PASS** |
| TC-029 | AI Content Studio | Edge Function `content-studio`: từ chối chưa đăng nhập (401), chặn PII, chặn nội dung không an toàn, chuẩn hóa schema JSON | `node --test supabase/functions/content-studio/index.test.mjs` (**7/7 PASS**) | **PASS** |
| TC-030 | AI Content Studio | Xuất bản nguyên tử (D4 atomic publish) chỉ xuất bản các mục phụ huynh đánh dấu chọn, lưu job checkpoint | `backend/test_eve_41.py` (`test_content_studio_d1_to_d4_honesty_and_atomic_publish`) | **PASS** |
| TC-031 | Multi-Profile | Mọi bảng 4.1 (topics, planner, KG, lessons, scenarios, AI jobs, auto-lock) cách ly hoàn toàn giữa các hồ sơ | `backend/test_eve_41.py` (`test_multi_profile_isolation_and_v40_upgrade_migration`) | **PASS** |
| TC-032 | Upgrade Migration | Nâng cấp SQLite từ EVE 4.0/5.1.4 lên EVE 4.1 giữ nguyên 100% thẻ, lịch, PIN, tiến độ cũ | `backend/test_eve_41.py` (`test_multi_profile_isolation_and_v40_upgrade_migration`) | **PASS** |
| TC-033 | Regression 4.0/5.1 | Toàn bộ 55+ bài test hồi quy cũ (`test_server.py`, `test_workspace.py`, `test_child_safety.py`, `test_profiles.py`, `test_sync.py`, `model/test_*.py`) | `py -3.12 -m unittest` (**83/83 PASS** tổng backend + model) | **PASS** |
| TC-034 | Security PIN | Đổi PIN trong Góc phụ huynh + yêu cầu xác nhận PIN khi xóa hồ sơ trẻ | `backend/test_eve_41.py` (`test_auto_lock_and_pin_security`) | **PASS** |
| TC-035 | Security Bridge | Native JS Bridge (`EveAndroidAudio`) yêu cầu token phiên ngẫu nhiên, chỉ cấp cho `127.0.0.1` | `MainActivity.kt` (`bridgeToken`, origin check) | **PASS (Code Review/Build)** |
| TC-036 | Security APK | Quét toàn bộ web bundle, DEX và Chaquopy `app.imy` không chứa `service_role`, `gsk_`, `AIzaSy`, `sk-proj-`, `sb_secret_` | Python APK audit (`secret_leaks=[]`) | **PASS** |
| TC-037 | Security Child Safety | Chặn đầu vào nguy hiểm, PII, prompt injection (có dấu & không dấu) trên cả offline và Edge | `backend/test_child_safety.py` + `voice-companion/index.test.mjs` | **PASS** |
| TC-038 | UI/UX IA | Tái cấu trúc Góc phụ huynh còn đúng 3 tab chính, không xóa chức năng cũ | `DeviceParent.tsx` (`tsc` & Vite build PASS) | **PASS (Code/Build)** |
| TC-039 | UI/UX CSV | Nút Xuất báo cáo CSV có kiểu dáng nút rõ ràng thay vì link chữ thường | `DeviceParent.tsx` + `device.css` | **PASS (Code/Build)** |
| TC-040 | UI/UX Jargon | Không hiển thị `SQLite`, `Vosk`, `Piper`, `MobileNet` ở màn chính phụ huynh (gói gọn trong Chẩn đoán kỹ thuật) | `DeviceParent.tsx` | **PASS (Code/Build)** |
| TC-041 | Accessibility | Design tokens WCAG AA, touch target 48px/64px, `prefers-reduced-motion`, safe-area, phóng to 200% | `device.css` (build PASS); TalkBack trên máy thật **BLOCKED** | **PARTIAL / BLOCKED (Device)** |
| TC-042 | APK Packaging | Build `../../pc-apk` (`versionCode 17`, `versionName 4.1`, `minSdk 24`, `targetSdk 35`) | `gradle.bat :app:assembleDebug` (`BUILD SUCCESSFUL in 44s`) | **PASS** |
| TC-043 | APK Signing | Xác minh `apksigner` v1+v2+v3 trùng canonical keystore `9756ef9e...` với `../../pc-apk` | `apksigner.bat verify --verbose` (`Verifies`, SHA-256 match) | **PASS** |
| TC-044 | APK Alignment & ABI | `zipalign -c 4` PASS, chứa cả `arm64-v8a` (15 `.so`) và `x86_64` (15 `.so`) | `zipalign.exe` + `aapt2.exe` + Python ZIP audit | **PASS** |
| TC-045 | APK Standalone Assets | Đóng gói đủ Web UI, Vosk VI/EN, Piper VI/EN và 6 module Python EVE 4.1 trong `app.imy` | Python ZIP audit (`all True`) | **PASS** |
| TC-046 | Baseline Integrity | Giữ nguyên `../../pc-apk` không thay đổi (SHA-256 `0BD5E441...20188F`) | Python SHA-256 verification | **PASS** |
| TC-047 | Live Cloud Deploy | Triển khai thực tế `supabase/functions/content-studio` lên dự án Supabase | Thiếu `supabase` CLI & access token trên máy build | **BLOCKED** |
| TC-048 | Physical Install | Cài mới & nâng cấp `EVE.apk` → `EVE-4.1.apk` trên điện thoại Android thật (chế độ máy bay) | `adb devices` trống | **BLOCKED** |
| TC-049 | Physical Audio E2E | Nói trực tiếp vào micro điện thoại thật → Vosk STT → phản hồi → Piper TTS ở 5 tốc độ đọc | `adb devices` trống | **BLOCKED** |
| TC-050 | Physical Soak Test | Mở app, chuyển tab, tạo thẻ ảnh, chạy bài học & tình huống 100 lượt trên máy RAM 4 GB | `adb devices` trống | **BLOCKED** |
