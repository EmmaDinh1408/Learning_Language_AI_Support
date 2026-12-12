# EVE 4.2.2 — Implementation Checkpoint (FINAL)

**Phiên bản phát hành:** EVE 4.2.2 — Audio Reliability, AI Connectivity & Learning Integrity (`versionCode 20`, `versionName 4.2.2`)  
**Nền tảng kế thừa:** EVE 4.2.1 (`versionCode 19`, `android/app/build/outputs/eve/EVE-4.2.1.apk`, 111/111 tests PASS)  
**Cập nhật lần cuối:** 2026-12-10 23:45 (UTC+7)  
**APK phát hành mới:** `android/app/build/outputs/eve/EVE-4.2.2.apk` (`290,098,295` bytes / `276.66 MB`, SHA-256 `E2A962935DDB14D8EB2977884D8DBDC234158B5C7067099E127BF8F7C3E2F1DF`, `apksigner` v2+v3 canonical cert `9756ef9e...`, `zipalign -c 4` exit `0`)

---

## 1. Bảng tổng hợp hoàn tất toàn bộ các Batch EVE 4.2.2

| Batch | Milestone | Trạng thái | Bằng chứng & Kiểm chứng |
|---|---|---|---|
| **Batch 0** | Discovery & Root Cause Audit (Audio, Cloud AI/Secrets, AI Routing, Auth, Persistence, Offline Gen, Specialist) | **DONE** | Xác định chính xác toàn bộ nguyên nhân gốc rễ (kể cả live probe `content-studio` trả HTTP 404 trên remote Supabase) |
| **Batch 1** | **P0 Milestone A** (Audio Runtime Reliability: tách `sttLock`/`ttsLock`, `prewarm("vi")`, LRU 120 WAV Kotlin + 80 Blob FE, 8 mức ưu tiên, pending tap, T0–T7 diagnostics) & **P1 Milestone B** (Child Audio Coverage: 6 tabs, 11 Thiết yếu, VoiceChat & Scenarios Replay/Stop) | **IMPLEMENTED / PASS (Build & Automated) / BLOCKED (Device `BLK-01`)** | `OfflineSpeech.kt`, `MainActivity.kt`, `mobile_entry.py`, `server.py`, `speech.ts`, `deviceAudio.ts`, `audioAccessibility.ts`, `DeviceApp.tsx`, `VoiceChat.tsx`, `ChildActivities.tsx`, `scripts/build_aac_clips.py` |
| **Batch 2** | **P0 Milestones C & C+** (Cloud AI Connectivity + 7 Supabase Secrets Compatibility), **D** (Product Knowledge & Neutral Fallback), **E** (Unified Auth + Inline Cloud Sign-in) | **IMPLEMENTED / PASS (Automated) / BLOCKED (Remote Deploy `BLK-02`)** | `supabase/functions/_shared/ai-config.mjs`, `content-studio/*`, `voice-companion/*`, `model/offline_companion.py`, `model/companion.py`, `backend/workspace.py`, `backend/content_studio.py`, `frontend/src/ContentStudio.tsx`, `deviceApi.ts`; **22/22** Edge tests & **22/22** Model tests PASS |
| **Batch 3** | **P1 Milestones F** (Persistent `learning_sessions` + RAM guard khi `history=false`), **G** (Tách riêng `Từ vựng` & `Mẫu câu` + `sentence_patterns`), **H** (15 Chủ đề Offline Content Generator + Semantic Guard + Trung thực thiếu từ/không hỗ trợ) | **IMPLEMENTED / PASS** | `backend/adaptive_learning.py`, `backend/offline_topic_catalog.py`, `backend/content_studio.py`, `backend/workspace.py`, `frontend/src/VocabularyReview.tsx`, `backend/test_eve_422.py` (**14/14 PASS**) |
| **Batch 4** | **P1 Milestone I** (Complete Specialist Mode Removal + Forward-Only SQL Migration) | **IMPLEMENTED / PASS** | Xóa `SpecialistPortal.tsx` & `SpecialistSharing.tsx`; `main.tsx`, `CloudParent.tsx`, `DeviceParent.tsx`, `ProfileManager.tsx`, `profiles.py`, `server.py` (410 Gone); `supabase/migrations/20261210070000_remove_specialist_mode.sql`; `scripts/check_supabase_rls.mjs`; APK scan `Has SpecialistPortal in web: False` |
| **Batch 5** | **P2 Milestones J & K** (Full Regression, `vc20`/`4.2.2` APK Build & Static Verification, 18 Required Docs) | **DONE / PASS** | **136/136** automated tests PASS (92 Backend + 22 Model + 22 Edge), `tsc --noEmit` & Vite build (`1.35s`) PASS, Gradle `:app:assembleDebug` (`1m 32s`) PASS, `aapt2`/`apksigner`/`zipalign`/SHA-256/`app.imy` & secret scan PASS (`0` secrets leaked), cập nhật đủ 18 tài liệu nghiệm thu |

---

## 2. Tổng hợp kết quả kiểm thử tự động & xác minh tĩnh EVE 4.2.2

- **Python Backend (`python -m unittest discover -s backend -p "test_*.py" -v`):** **92/92 PASS** (`110.910s`), bao gồm **14/14** bài kiểm thử mới EVE 4.2.2 trong `backend/test_eve_422.py`.
- **Python Model & Safety (`python -m unittest discover -s model -p "test_*.py" -v`):** **22/22 PASS** (`0.025s`), bao gồm Product Knowledge và Neutral Unknown Fallback.
- **Supabase Edge Functions (`node --test`):** **22/22 PASS** (`4.379s`) — `content-studio` (11/11), `voice-companion` (4/4), `adult-ai-demo` (6/6), `scenario-branch` (1/1).
- **Frontend (`npx tsc --noEmit && npm run build`):** **PASS** (0 lỗi TypeScript, Vite 8.3.8 build `1.35s`, 2757 modules, `SpecialistPortal` biến mất hoàn toàn).
- **Android APK (`android/app/build/outputs/eve/EVE-4.2.2.apk`):**
  - `versionCode=20`, `versionName='4.2.2'`, `minSdk=24`, `targetSdk=35`, `compileSdk=36`, ABIs `arm64-v8a`, `x86_64`.
  - `290,098,295` bytes (`276.66 MB`), SHA-256: `E2A962935DDB14D8EB2977884D8DBDC234158B5C7067099E127BF8F7C3E2F1DF`.
  - `apksigner verify`: v2+v3 VERIFIED (trùng chứng chỉ canonical `9756ef9e59fb0ff51260e2c82159c8d2aa5ebbb4c7481582beca5028d7375ab1`).
  - `zipalign -c 4`: exit code `0`.
  - Quét ZIP: `1028` entries (`197` web, `744` speech models Vosk+Piper VI/EN), `35` entries trong `app.imy` (có `backend/offline_topic_catalog.pyc`, `0` test/benchmark), `Has SpecialistPortal in web: False`, **`Secret hits in APK (py + web): []`**.
- **Bảo toàn các bản APK nền (Bất biến):**
  - `pc-apk/EVE.apk` (`vc16`, `5.1.4`) — nguyên vẹn.
  - `android/app/build/outputs/eve/EVE-4.1.apk` (`vc17`, `4.1`) — nguyên vẹn.
  - `android/app/build/outputs/eve/EVE-4.2.apk` (`vc18`, `4.2`) — nguyên vẹn.
  - `android/app/build/outputs/eve/EVE-4.2.1.apk` (`vc19`, `4.2.1`) — nguyên vẹn.
- **Blockers ghi nhận trung thực:**
  - `BLK-01`: `adb devices -l` trống (không có thiết bị Android vật lý kết nối).
  - `BLK-02`: Không có `supabase` CLI / `SUPABASE_ACCESS_TOKEN` trên máy build; live HTTP probe xác nhận `content-studio` trả `404` trên remote, cần chủ dự án chạy `npx supabase db push` và `npx supabase functions deploy content-studio voice-companion adult-ai-demo --project-ref dkxnhbzbyrthrlczbgii --use-api`.

---

# EVE 4.2.1 — Implementation Checkpoint (LỊCH SỬ BẢO TỒN)

**Phiên bản trước đó:** EVE 4.2.1 — Usability, Audio Accessibility & Functional Refinement (`versionCode 19`, `versionName 4.2.1`)  
**APK đối chiếu:** `android/app/build/outputs/eve/EVE-4.2.1.apk` (`289,144,056` bytes / `275.75 MB`, SHA-256 `3be1e7882109159b087c7f2bbca4d868375c3e42fbcce0e805930539a2b26fe9`, 111/111 tests PASS). Toàn bộ thành quả 4.2.1 (sửa Micro Android P0, Voice Privacy 0 byte gửi AI ngoài, Dashboard 1/7/30 ngày bỏ KPI Thẻ đã ẩn, Adaptive Path Recalculation, 166 thẻ AAC song ngữ & Lịch hôm nay đọc âm thanh) đã được kế thừa và xác minh không hồi quy trong EVE 4.2.2.
