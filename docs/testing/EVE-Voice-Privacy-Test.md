# EVE 4.2.1 — Voice Privacy & Local Pipeline Test Report

**Phiên bản:** EVE 4.2.1  
**Mục tiêu kiểm thử:** Xác minh 100% âm thanh giọng nói gốc của trẻ được xử lý cục bộ trên thiết bị, không gửi ra dịch vụ AI bên ngoài, không tự động fallback Cloud STT/TTS, và tôn trọng nghiêm ngặt cài đặt `save_history`.

---

## 1. Ma trận kịch bản kiểm thử Quyền riêng tư Giọng nói (`VOICE-001` – `VOICE-010`)

| Mã TC | Kịch bản kiểm thử | Phương thức kiểm chứng | Kết quả | Ghi chú |
|---|---|---|---|---|
| **VOICE-001** | Bật chế độ máy bay (Offline hoàn toàn) → thu âm → STT cục bộ | Kiểm tra kiến trúc `server.py` + unit test `test_server.py` & `test_mobile_entry.py` (không dùng mạng) | **PASS (Automated) / BLOCKED (Physical Device `BLK-01`)** | STT chạy 100% cục bộ bằng Sherpa-ONNX / Vosk |
| **VOICE-002** | Bật mạng + bật Online AI → gửi lượt hội thoại từ giọng nói | Unit test `test_eve_421.py` bắt payload `_post("/functions/v1/voice-companion")` | **PASS** | Payload chỉ chứa `locale, text, ageGroup, replyLength, topics, history, profileId`; khẳng định **không có** khóa `audio`/`wav`/`pcm`/`recording` và 0 byte nhị phân |
| **VOICE-003** | Kiểm tra 0 yêu cầu gửi tệp/stream audio tới dịch vụ AI ngoài | Static audit toàn bộ `backend/`, `model/`, `frontend/src/` + unit test | **PASS** | Không tồn tại URL/SDK Cloud STT hay Cloud TTS |
| **VOICE-004** | Kiểm tra 0 yêu cầu audio/WAV/PCM/Base64 ra Cloud STT | `test_server.py#test_speech_audio_is_sent_only_to_local_transcriber_and_not_persisted` | **PASS** | `/api/v2/speech/transcribe` chỉ gọi `transcribe_wav` cục bộ |
| **VOICE-005** | Kiểm tra 0 yêu cầu TTS ra Cloud TTS | `test_server.py` + `test_mobile_entry.py` + grep toàn repo | **PASS** | `/api/v2/speech/synthesize` chỉ gọi Piper cục bộ |
| **VOICE-006** | Khi `save_history = OFF` → xác minh audio không bị lưu vào SQLite | Unit test `test_eve_421.py` (kiểm tra bảng `companion_turns` sau lượt có gửi WAV loopback) | **PASS** | `COUNT(*) FROM companion_turns == 0` khi `save_history = 0` |
| **VOICE-007** | Tắt Internet giữa chừng khi đang nói chuyện với AI | `chat_store.py#turn` tự fallback sang `companion.reply` ngoại tuyến | **PASS** | Không crash, không lộ lỗi kỹ thuật, trả lời bằng AI ngoại tuyến |
| **VOICE-008** | Xác minh logcat/stdout không in nội dung âm thanh/transcript nhạy cảm | Static audit `NativeAudioRecorder.kt`, `MainActivity.kt`, `chat_store.py`, `server.py` | **PASS (Static) / BLOCKED (Device Logcat `BLK-01`)** | Không có lệnh `Log.d`/`print` in audio hoặc transcript |
| **VOICE-009** | Đổi hồ sơ trẻ / đóng ứng dụng giữa lúc thu âm | `MainActivity.kt#onPause()` hủy `nativeRecorder.cancel()` + `eve-audio-stop`; `VoiceChat`/`Practice`/`DailyLessons` gọi `cancel()` | **PASS (Code/Unit) / BLOCKED (Physical Device `BLK-01`)** | Không rò rỉ luồng thu âm hoặc âm thanh giữa các hồ sơ |
| **VOICE-010** | Bật `Online AI = ON` với câu chứa số điện thoại / địa chỉ / PII | `child_safety.inspect_input` chặn trước khi gửi cloud (`allow_cloud = False`) | **PASS** | Không gửi PII ra ngoài, trả phản hồi an toàn cục bộ |

---

## 2. Hạn chế môi trường hiện tại

- `BLK-01`: Không có thiết bị Android vật lý kết nối ADB trong phiên build này, nên bước bắt gói mạng thực địa (mitmproxy/Charles) và logcat trên điện thoại thật được đánh dấu trung thực là **BLOCKED (`BLK-01`)** và phải chạy xác nhận lại khi cài `EVE-4.2.1.apk` lên máy thật.
