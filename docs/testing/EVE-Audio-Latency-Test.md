# EVE 4.2.2 — Audio Latency & First-Tap Reliability Test Report

**Phiên bản:** EVE 4.2.2 (`versionCode 20`, `versionName 4.2.2`)  
**Ngày kiểm thử:** 2026-12-10  
**Trạng thái tổng quan:** **IMPLEMENTED / PASS (Code, Prewarm Architecture, Unit Tests) / BLOCKED (Physical Android Latency Measurement — `BLK-01`)**

---

## 1. Cơ chế đo lường vòng đời `T0–T7` (Privacy-Safe Telemetry)

`frontend/src/audioAccessibility.ts` & `frontend/src/speech.ts` ghi nhận bộ dấu thời gian `T0–T7` vào Diagnostics Ring Buffer cục bộ trong RAM (không ghi nội dung lời nói của trẻ):

- **`T0`**: Thời điểm trẻ chạm (pointer/click event).
- **`T1`**: Thời điểm `audioManager.speak()` điều phối sau khi kiểm tra mức ưu tiên (8 cấp) và trạng thái engine (`AudioEngineState`).
- **`T2`**: Thời điểm tra cứu cache (bundled WAV clip / RAM LRU `ttsBlobCache` / Kotlin `wavCache`).
- **`T3–T4`**: Thời điểm gọi Piper cục bộ (nếu cache miss) và nhận WAV buffer.
- **`T5`**: Thời điểm `HTMLAudioElement.play()` bắt đầu phát thực tế.
- **`T6–T7`**: Thời điểm hoàn tất phát hoặc bị ngắt hợp lệ bởi thao tác ưu tiên cao hơn.

---

## 2. Kết quả kiểm thử tự động & thực địa

| Mã ca | Mô tả kịch bản | Môi trường | Kết quả | Bằng chứng / Ghi chú |
|---|---|---|---|---|
| **AUD-01** | `OfflineSpeech.prewarm("vi")` tải nền Piper VI + warmup syllable + pre-cache 6 tab, 2 sub-tab (`Từ vựng`/`Mẫu câu`) & 11 cụm Thiết yếu vào `wavCache` (LRU 120) | Kotlin / Gradle `:app:assembleDebug` | **PASS (Build)** | Biên dịch sạch trong `EVE-4.2.2.apk` (`vc20`); `MainActivity.startEve()` gọi `speech?.prewarm("vi")` |
| **AUD-02** | Tách khóa `sttLock` vs `ttsLock` không làm nghẽn TTS khi STT bận | Kotlin static verification | **PASS (Code)** | Đã xác minh trong `OfflineSpeech.kt` |
| **AUD-03** | Endpoint `GET /api/v2/speech/status` trả trạng thái engine không chứa PII | Python Backend (`backend/test_*.py`) | **PASS** | `mobile_entry.py` & `backend/server.py` |
| **AUD-04** | Bảo lưu pending tap khi engine đang `INITIALIZING` & hủy âm thanh khi đổi hồ sơ | TypeScript / Frontend (`audioAccessibility.ts`) | **PASS (Static/TS)** | `npx tsc --noEmit` & Vite build PASS (0 lỗi) |
| **AUD-05** | Kiểm thử tính toàn vẹn bộ clip WAV Việt–Anh (`clips.json` ↔ `vi.wav`/`en.wav`) | Python (`test_workspace.py`) | **PASS** | `test_every_bilingual_clip_fits_the_local_wav` PASS |
| **AUD-06** | Đo độ trễ chạm-phát thực tế (`T5 - T0`) lần đầu mở app ở chế độ máy bay trên điện thoại Android thật (`p50`, `p95` cho Tab, 11 cụm Thiết yếu, 166 thẻ AAC) | Physical Android (`adb devices -l`) | **BLOCKED (`BLK-01`)** | Không có thiết bị Android vật lý kết nối máy build (`adb devices -l` trống); cần chủ dự án đo trên điện thoại sau khi cài `android/app/build/outputs/eve/EVE-4.2.2.apk` |

---

## 3. Quy trình nghiệm thu nhanh trên điện thoại thật (sau khi cài `EVE-4.2.2.apk`)

1. Bật **Chế độ máy bay** → mở mới hoàn toàn ứng dụng **EVE 4.2.2**.
2. Chạm ngay tab **Bài học hôm nay**, **Luyện nói → Từ vựng / Mẫu câu**, và một cụm trong thanh **Giao tiếp thiết yếu** (`Giúp con`, `Con muốn uống nước`).
3. Xác nhận âm thanh phát rõ ngay lần chạm đầu tiên (không bị im lặng; nếu chạm trong 1–2 giây đầu khi Piper đang prewarm thì phát ngay sau khi sẵn sàng).
4. Vào **Nói chuyện với EVE** → bấm **Nghe lại** và **Dừng** → xác nhận phản hồi dừng tức thì, không đọc chồng khi mở micro.
