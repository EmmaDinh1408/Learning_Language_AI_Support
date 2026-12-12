# EVE 4.2.2 — Audio Runtime Reliability Audit (Milestone A)

**Phiên bản:** EVE 4.2.2 (`versionCode 20`, `versionName 4.2.2`)  
**Ngày kiểm toán:** 2026-12-10  
**Trạng thái tổng quan:** **IMPLEMENTED / PASS (Code & Automated Tests) / BLOCKED (Physical Android Device — `BLK-01`)**

---

## 1. Nguyên nhân gốc rễ đã phát hiện trước EVE 4.2.2

| # | Lỗi thực địa (User Feedback) | Nguyên nhân gốc rễ trong mã nguồn 4.2.1 |
|---|---|---|
| 1 | **Chạm tab lần đầu bị im lặng hoặc trễ 2–5 giây** | `OfflineSpeech.kt` khởi tạo Piper TTS lười (lazy) ở lượt `synthesize()` đầu tiên khi trẻ chạm lần đầu; không có `prewarm()` chạy nền khi khởi động ứng dụng (`MainActivity.kt#startEve()`). |
| 2 | **STT và TTS khóa lẫn nhau (lock contention)** | `OfflineSpeech.kt` dùng chung một `synchronized` lock cho cả Vosk STT và Piper TTS; thao tác nhận dạng/chuẩn bị STT làm nghẽn TTS. |
| 3 | **Mất tiếng khi chạm trong lúc TTS đang khởi tạo** | `EveAudioAccessibilityManager` (`audioAccessibility.ts`) chưa có máy trạng thái tường minh (`UNINITIALIZED` → `INITIALIZING` → `READY` / `DEGRADED`) và chưa bảo lưu lượt chạm gần nhất (pending tap) khi engine đang warmup. |
| 4 | **Đọc trùng/lặp lại câu cũ khi trẻ chạm nhanh** | Chưa phân tách đủ 8 mức ưu tiên và thiếu bảng cache RAM LRU cho WAV đã tổng hợp (cả phía Kotlin lẫn trình duyệt), khiến các nhãn tab/nút lặp đi lặp lại bị tổng hợp lại nhiều lần. |
| 5 | **Thiếu đo đạc độ trễ thực thi an toàn quyền riêng tư** | Chưa có đường chẩn đoán vòng đời `T0–T7` (tap → dispatch → cache/Piper → audio play → end) tách biệt hoàn toàn khỏi nội dung nhạy cảm. |

---

## 2. Kiến trúc khắc phục đã triển khai

### 2.1 Android Native Speech Engine (`android/app/src/main/java/vn/eve/language/OfflineSpeech.kt` & `MainActivity.kt`)
- **Tách hoàn toàn khóa đồng bộ:** `sttLock` độc lập với `ttsLock` → chuẩn bị/dừng Vosk STT không còn chặn Piper TTS.
- **Prewarm nền không chặn UI:** `MainActivity.kt#startEve()` gọi `speech?.prewarm("vi")` ngay khi khởi động:
  1. Chuyển `ttsState` sang `INITIALIZING`.
  2. Tải trước mô hình Piper tiếng Việt (`vits-piper-vi_VN-vais1000-medium`) và chạy 1 âm tiết làm nóng (warmup syllable).
  3. Chuyển `ttsState` sang `READY`, sau đó tiền tạo cache hợp tác (cooperative background pre-cache) cho **6 tab trẻ**, **2 sub-tab Luyện nói (`Từ vựng`, `Mẫu câu`)**, và **11 cụm Giao tiếp thiết yếu** vào bộ nhớ đệm `wavCache` (LRU 120 mục).
- **Endpoint trạng thái thực thời:** `GET /api/v2/speech/status` (`mobile_entry.py` & `backend/server.py`) trả về JSON trạng thái thực (`ttsState`, `prewarmed`, `cacheSize`, `languagesReady`) không chứa bất kỳ dữ liệu cá nhân nào.

### 2.2 Web / WebView Audio Pipeline (`frontend/src/speech.ts`, `deviceAudio.ts`, `audioAccessibility.ts`)
- **LRU RAM Cache phía Frontend (`speech.ts`):** `ttsBlobCache` 80 mục theo `(language, normalizedText)` + móc telemetry (`PlayTelemetryHooks`) đo `T0–T7`.
- **Prewarm hai chiều (`deviceAudio.ts`):** `prewarm(language)` chủ động kích hoạt/đồng bộ trạng thái sẵn sàng của engine cục bộ ngay khi khởi động phiên.
- **Audio Accessibility Manager nâng cấp (`audioAccessibility.ts`):**
  - **8 mức ưu tiên:** `essential` (100) > `sentence` (90) > `card` (80) > `reply` (70) > `prompt` (60) > `vocabulary` (55) > `sentence_pattern` (55) > `tab` / `navigation` (50) > `status` (30).
  - **Máy trạng thái tường minh:** `AudioEngineState = "UNINITIALIZED" | "INITIALIZING" | "READY" | "DEGRADED"`.
  - **Bảo lưu lượt chạm chờ (Pending Tap Preservation):** Nếu trẻ chạm khi engine đang `INITIALIZING`, yêu cầu ưu tiên cao nhất được giữ lại và phát ngay lập tức khi engine chuyển sang `READY` (không bị rơi im lặng).
  - **Ranh giới hồ sơ (Profile-Scope Guard):** Đổi hồ sơ trẻ hoặc rời màn hình lập tức hủy audio phiên cũ để không phát nhầm giọng sang hồ sơ khác.
  - **Diagnostics Ring Buffer (`T0–T7`):** Chỉ lưu mã sự kiện, nguồn (`clip` / `ram_cache` / `piper_local`), độ trễ ms và mã lỗi — **0 nội dung văn bản nhạy cảm của trẻ**.

---

## 3. Ranh giới bảo mật & quyền riêng tư âm thanh (Bất biến)
- **100% âm thanh trẻ em xử lý cục bộ** (clip WAV đóng gói + Piper ONNX nội bộ + Vosk STT nội bộ).
- **0 byte giọng nói hoặc yêu cầu TTS/STT gửi ra Internet** (`test_eve_421.py` & `test_eve_422.py` xác nhận PASS).

---

## 4. Kết quả kiểm chứng

| Hạng mục kiểm chứng | Kết quả | Ghi chú |
|---|---|---|
| Biên dịch Kotlin (`:app:compileDebugKotlin`) | **PASS** | Biên dịch sạch trong `:app:assembleDebug` (`versionCode 20`) |
| TypeScript & Vite (`tsc --noEmit && npm run build`) | **PASS** | 0 lỗi, 2757 modules |
| Backend `/api/v2/speech/status` & hồi quy Python | **PASS** | 92/92 backend tests PASS |
| Đo p50/p95 độ trễ chạm-phát lần đầu trên điện thoại thật | **BLOCKED (`BLK-01`)** | Không có thiết bị Android vật lý (`adb devices -l` trống); xem `docs/testing/EVE-Audio-Latency-Test.md` |
