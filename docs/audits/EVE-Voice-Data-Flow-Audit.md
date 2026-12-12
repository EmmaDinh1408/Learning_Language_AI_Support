# EVE 4.2.1 — Voice Data Flow & Audio Privacy Audit

**Ngày kiểm toán:** 2026-12-10  
**Phiên bản:** EVE 4.2.1  
**Phạm vi:** Toàn bộ đường đi dữ liệu giọng nói từ Micro Android (`AudioRecord`) → WebView (`deviceAudio.ts`) → Local HTTP Loopback (`127.0.0.1`) → Local STT (`Vosk` / `Sherpa-ONNX`) → Companion / Safety Router → Local TTS (`Piper`) → Playback.

---

## 1. Luồng dữ liệu giọng nói chuẩn đã xác minh (End-to-End)

```mermaid
flowchart LR
    MIC["Android Microphone (Hardware)"] --> AR["NativeAudioRecorder.kt\n(16kHz mono 16-bit PCM, RAM only)"]
    AR -->|"eve-native-audio-done\n(in-process WebView)"| DA["frontend/src/deviceAudio.ts"]
    DA -->|"POST http://127.0.0.1:<port>/api/v2/speech/transcribe\n(WAV bytes, loopback only)"| SRV["backend/server.py#_transcribe"]
    SRV --> STT["Local On-Device STT\n(Sherpa-ONNX Zipformer / Vosk)"]
    STT -->|"Text transcript ONLY"| VC["frontend/src/VoiceChat.tsx\n& ChildActivities.tsx"]
    VC -->|"POST http://127.0.0.1:<port>/api/v2/chat/turn\n(text + optional local replay WAV)"| CS["backend/chat_store.py#turn"]
    CS --> SAFE["model/child_safety.py#inspect_input\n(PII & Safety Filter)"]
    SAFE -->|"If offline or blocked:\nLocal Companion"| OFF["model/companion.py\n(On-device offline reply)"]
    SAFE -->|"If Online AI opted-in by Parent PIN:\nSANITIZED TEXT ONLY (0 bytes audio!)"| EDGE["Supabase Edge /functions/v1/voice-companion\n(Groq / Gemini TEXT API)"]
    OFF --> TTS["backend/server.py#_synthesize\n(Local Piper TTS on-device)"]
    EDGE -->|"Validated safe text"| TTS
    TTS -->|"WAV loopback 127.0.0.1"| PLAY["DeviceAudio / WebAudio Playback"]
```

---

## 2. Kết quả kiểm toán từng điểm cuối (Endpoints & Payloads)

| Điểm gọi / Thành phần | Tệp mã nguồn | Đích mạng | Có gửi âm thanh (WAV/PCM/Base64)? | Kết luận |
|---|---|---|---|---|
| Thu âm Native Android | `android/app/src/main/java/vn/eve/language/NativeAudioRecorder.kt` | Không (RAM cục bộ) | Không ghi file tạm ra bộ nhớ ngoài, không gọi mạng | **PASS** |
| Bridge WebView ↔ Native | `android/app/src/main/java/vn/eve/language/MainActivity.kt` | Không (in-process) | Chỉ truyền Base64 WAV trong nội bộ WebView sau xác thực token + trusted loopback origin | **PASS** |
| Local STT | `backend/server.py` (`/api/v2/speech/transcribe`, `/api/speech/transcribe`) | `127.0.0.1` loopback | Chỉ xử lý bằng `transcribe_wav` (Sherpa-ONNX / Vosk cục bộ); **không** gọi Cloud STT, **không** fallback Whisper/Google/Deepgram | **PASS** |
| Local TTS | `backend/server.py` (`/api/v2/speech/synthesize`, `/api/speech/synthesize`) | `127.0.0.1` loopback | Chỉ xử lý bằng Piper cục bộ (`synthesize_vietnamese` / `synthesize_with_voice`); **không** gọi Cloud TTS | **PASS** |
| Cloud AI Companion (tùy chọn phụ huynh bật) | `backend/chat_store.py#_cloud_voice_reply` | `/functions/v1/voice-companion` | **KHÔNG (0 byte audio).** Payload chỉ gồm `{locale, text, ageGroup, replyLength, topics, history, profileId}` đã qua `child_safety.inspect_input` & `sanitize_history` | **PASS** |
| Lưu lịch sử cục bộ | `backend/chat_store.py#turn` | SQLite nội bộ thiết bị | Khi `save_history = 0` (mặc định): **KHÔNG** lưu audio và **KHÔNG** lưu bản ghi hội thoại vào SQLite. Chỉ lưu khi phụ huynh bật `save_history` sau mã PIN | **PASS** |
| Đồng bộ tài khoản gia đình (tùy chọn phụ huynh bật) | `backend/chat_sync.py` | Supabase RLS tài khoản riêng của phụ huynh (`eve_chat_turns`) | Tắt mặc định (`cloud_sync = 0`). Chỉ đồng bộ sao lưu cá nhân của chính tài khoản phụ huynh khi phụ huynh chủ động bật cả `save_history` và `cloud_sync`; **không bao giờ** gửi sang AI provider | **PASS (Verified Boundary)** |
| Logging / Telemetry | `NativeAudioRecorder.kt`, `MainActivity.kt`, `chat_store.py`, `server.py` | Không | Không ghi log raw audio/PCM/WAV hoặc nội dung giọng nói trẻ vào logcat/stdout | **PASS** |

---

## 3. Lỗi Micro P0 đã phát hiện và khắc phục (Milestone B.1)

Trong EVE 4.2, có **4 lỗi tương thích giao thức** giữa Kotlin `MainActivity.kt` và TypeScript `deviceAudio.ts` khiến Android đã cấp `RECORD_AUDIO` nhưng ứng dụng vẫn báo thiếu quyền / không mở được micro:

1. **Sai khóa JSON `getMicStatus`:** `MainActivity.kt` trả `permission: "granted"` nhưng `deviceAudio.ts` đọc `parsed.granted` (`undefined` → luôn `false`). **Đã sửa:** `MainActivity.kt` trả đầy đủ cả `permission`, `status`, `granted`, `permanentlyDenied`, `shouldShowRationale`, `muted`, `recording`; `deviceAudio.ts` đọc tương thích cả hai dạng.
2. **Sai payload `eve-native-mic-permission`:** `MainActivity.kt` phát `{status: "granted"}` nhưng `deviceAudio.ts` kiểm tra `detail?.granted`. **Đã sửa:** Đồng bộ đầy đủ payload hai chiều.
3. **Sai số lượng tham số `startRecording` & trường lỗi:** `deviceAudio.ts` gọi `bridge.startRecording(token)` (1 tham số) trong khi `@JavascriptInterface` yêu cầu `(token, maxMs)` (2 tham số) và đọc `startRes.error` thay vì `startRes.code`. **Đã sửa:** `deviceAudio.ts` truyền đủ `(token, 8000)`, `MainActivity.kt` bổ sung overload 1 tham số phòng vệ và trả đủ cả `code` lẫn `error`.
4. **Cập nhật quyền sau khi quay lại từ Android Settings (`onResume`):** Trước đây không phát lại trạng thái micro tươi mới khi người dùng quay về từ Cài đặt Android. **Đã sửa:** `MainActivity.kt#onResume()` phát `eve-native-mic-status` với quyền `RECORD_AUDIO` & trạng thái mute trực tiếp; `VoiceChat.tsx`, `ChildActivities.tsx`, và `DailyLessons.tsx` tự xóa lỗi cũ và bật lại micro ngay không cần khởi động lại app.
