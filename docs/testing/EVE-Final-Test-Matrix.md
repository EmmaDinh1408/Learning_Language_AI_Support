# EVE 4.2.2 — Final Master Test Matrix & Release Verification

**Phiên bản:** EVE 4.2.2 — Audio Reliability, AI Connectivity & Learning Integrity  
**Android Package:** `vn.eve.language` · `versionCode = 20` · `versionName = 4.2.2`  
**APK phát hành (Mobile):** [`android/app/build/outputs/eve/EVE-4.2.2.apk`](../../android/app/build/outputs/eve/EVE-4.2.2.apk)  
**Kích thước:** `290,098,295` bytes (`276.66 MB`)  
**SHA-256:** `E2A962935DDB14D8EB2977884D8DBDC234158B5C7067099E127BF8F7C3E2F1DF`  
**Ngày kiểm thử:** 2026-12-10  

---

## 1. Tổng hợp kết quả các bộ kiểm thử tự động (**136/136 PASS**)

| Bộ kiểm thử | Lệnh chạy | Kết quả | Thời gian |
|---|---|---|---|
| **Python Backend Suite** | `python -m unittest discover -s backend -p "test_*.py" -v` | **92 / 92 PASS** (gồm 14/14 mới của `test_eve_422.py`) | `110.910s` |
| **Python Model & Safety Suite** | `python -m unittest discover -s model -p "test_*.py" -v` | **22 / 22 PASS** (gồm Product Knowledge & Neutral Fallback) | `0.025s` |
| **Supabase Edge Functions Suite** | `node --test supabase/functions/{content-studio,voice-companion,adult-ai-demo,scenario-branch}/*.test.mjs` | **22 / 22 PASS** (`content-studio` 11, `voice-companion` 4, `adult-ai-demo` 6, `scenario-branch` 1) | `4.379s` |
| **Frontend TypeScript & Vite Build** | `npx tsc --noEmit && npm run build` | **PASS** (0 lỗi TS, 2757 modules, `SpecialistPortal` đã gỡ) | `1.35s` |
| **Android Gradle APK Build** | `gradle.bat :app:assembleDebug --no-daemon --console=plain` | **BUILD SUCCESSFUL** (`versionCode 20`, `versionName 4.2.2`) | `1m 32s` |

---

## 2. Kiểm chứng tĩnh & đóng gói APK (`android/app/build/outputs/eve/EVE-4.2.2.apk`)

| Hạng mục kiểm chứng | Kết quả thực tế | Trạng thái |
|---|---|---|
| **`aapt2 dump badging`** | `package: name='vn.eve.language' versionCode='20' versionName='4.2.2'`, `targetSdkVersion:'35'`, `compileSdkVersion='36'`, `native-code: 'arm64-v8a' 'x86_64'`, quyền: `INTERNET`, `RECORD_AUDIO` | **PASS** |
| **`apksigner verify --verbose --print-certs`** | `Verifies` (v2 = `true`, v3 = `true`), cùng chứng chỉ canonical Debug `9756ef9e59fb0ff51260e2c82159c8d2aa5ebbb4c7481582beca5028d7375ab1` (nâng cấp đè từ 4.2.1/4.2/4.1 không mất dữ liệu) | **PASS** |
| **`zipalign -c 4`** | Exit code **`0`** | **PASS** |
| **Chaquopy `assets/chaquopy/app.imy`** | `35` entries (có `backend/offline_topic_catalog.pyc`), **`0`** `test_*.pyc`, **`0`** `benchmark_*.pyc` | **PASS** |
| **Web Assets (`assets/web/`)** | `197` entries, **`Has SpecialistPortal in web: False`** | **PASS** |
| **Offline Speech Models (`assets/models/`)** | `744` entries — Vosk VI (`True`), Vosk EN (`True`), Piper VI (`True`), Piper EN (`True`) | **PASS** |
| **Secret Leak Scan (Python + Web)** | Quét `AIzaSy...`, `sb_secret_...`, `gsk_...`, `sk-...` → **`Secret hits in APK: []`** | **PASS** |
| **Bảo toàn APK đối chiếu cũ (`android/app/build/outputs/eve/`)** | `EVE.apk` (`vc16`), `EVE-4.1.apk` (`vc17`), `EVE-4.2.apk` (`vc18`), `EVE-4.2.1.apk` (`vc19`) giữ nguyên SHA-256 bất biến | **PASS** |

---

## 3. Ma trận theo từng Milestone (A–K)

| Milestone | Phạm vi | Mã nguồn & Tự động | Thiết bị thật / Remote Live |
|---|---|---|---|
| **A (P0)** | Audio Runtime Reliability (Prewarm, tách `sttLock`/`ttsLock`, LRU WAV cache, 8 mức ưu tiên, pending tap, T0–T7) | **IMPLEMENTED / PASS** | **BLOCKED (`BLK-01`)** — đo p50/p95 máy thật |
| **B (P1)** | Child Audio Coverage (6 tabs, 11 Thiết yếu, VoiceChat Replay/Stop, Scenarios Replay/Stop, Từ vựng/Mẫu câu) | **IMPLEMENTED / PASS** | **BLOCKED (`BLK-01`)** — nghe thực địa & TalkBack |
| **C & C+ (P0)** | Cloud AI Connectivity & 7 Supabase Secrets Compatibility (`_shared/ai-config.mjs`, `ai-health`, Inline Sign-in) | **IMPLEMENTED / PASS (22/22 Edge Tests)** | **BLOCKED (`BLK-02`)** — remote `content-studio` đang 404 (chưa deploy, thiếu `supabase` CLI) |
| **D (P0)** | AI Conversation Quality, Local Product Knowledge (`"Ứng dụng này tên gì?"`) & Neutral Fallback | **IMPLEMENTED / PASS (22/22 Model Tests)** | **PASS (Automated)** |
| **E (P0)** | Unified Authentication State & Inline Cloud Sign-in (0 ngõ cụt) | **IMPLEMENTED / PASS** | **PASS (Automated)** |
| **F (P1)** | Persistent Learning Progress (`learning_sessions` SQLite + RAM guard khi `history=false`) | **IMPLEMENTED / PASS** | **BLOCKED (`BLK-01`)** — khởi động lại app trên máy thật |
| **G (P1)** | Tách riêng `Từ vựng` & `Mẫu câu` (`sentence_patterns`, 10 mẫu tích hợp, chấp nhận biến thể tự nhiên) | **IMPLEMENTED / PASS** | **BLOCKED (`BLK-01`)** — thao tác tay trên máy thật |
| **H (P1)** | 15 Chủ đề Offline Content Studio + Semantic Validation + Trung thực thiếu từ / chủ đề chưa hỗ trợ | **IMPLEMENTED / PASS (14/14 `test_eve_422.py`)** | **PASS (Automated)** |
| **I (P1)** | Gỡ bỏ hoàn toàn Specialist Mode (FE + BE 410 + Forward-Only SQL Migration) | **IMPLEMENTED / PASS** | **BLOCKED (`BLK-02`)** — áp dụng SQL migration lên remote |
| **J & K (P2)** | Full Regression (136/136), Build & Verify `EVE-4.2.2.apk` (`vc20`), 18 tài liệu nghiệm thu | **DONE / PASS** | Xem `docs/EVE-Known-Issues.md` |
