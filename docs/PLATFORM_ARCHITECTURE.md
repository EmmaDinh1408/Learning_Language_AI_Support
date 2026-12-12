# EVE 5.1 — Kiến Trúc Dùng Chung & Platform Adapters

Tài liệu mô tả cách tách **Shared Core** và **Platform Adapters** trong mã nguồn hiện tại nhằm tái sử dụng tối đa logic nghiệp vụ và giữ nguyên định hướng **VoiceBot 3+ / Child Safety / Hybrid AI** trên nhiều nền tảng.

## 1. Shared Core (Dùng chung giữa Android WebView & Web App/PWA)

| Thành phần | Vị trí mã nguồn | Vai trò dùng chung |
|---|---|---|
| **Giao diện & Luồng trẻ 3+** | [VoiceChat.tsx](../frontend/src/VoiceChat.tsx), [ChildActivities.tsx](../frontend/src/ChildActivities.tsx), [DeviceApp.tsx](../frontend/src/DeviceApp.tsx) | Giao diện ưu tiên giọng nói (`0` ô nhập văn bản cho trẻ), AAC 50 thẻ, kịch bản giao tiếp, thiết kế `--eve-*` và safe-area responsive ([device.css](../frontend/src/device.css)). |
| **Góc phụ huynh & Quản lý hồ sơ** | [DeviceParent.tsx](../frontend/src/DeviceParent.tsx), [ChatHistory.tsx](../frontend/src/ChatHistory.tsx), [ProfileManager.tsx](../frontend/src/ProfileManager.tsx), [SystemStatus.tsx](../frontend/src/SystemStatus.tsx) | PIN phụ huynh, cấu hình nhóm tuổi (`3-5`..`13-17`), thu hồi quyền Cloud AI, lịch sử hội thoại chỉ xem trong góc phụ huynh, quản lý thẻ/lịch học. |
| **Client Giao tiếp & Đồng bộ** | [deviceApi.ts](../frontend/src/deviceApi.ts), [api.ts](../frontend/src/api.ts) | Gọi REST nội bộ (`/api/v2/*`) khi chạy kèm Python Android runtime hoặc đồng bộ với Supabase Auth / Cloud Sync qua HTTPS. |
| **Child Safety & Gateway Cloud** | [child_safety.py](../model/child_safety.py), [voice-companion](../supabase/functions/voice-companion/handler.mjs), [gemini_adapter.mjs](../supabase/functions/voice-companion/gemini_adapter.mjs), [groq_adapter.mjs](../supabase/functions/voice-companion/groq_adapter.mjs) | Kiểm duyệt đầu vào/đầu ra tiếng Việt có dấu & không dấu, phản hồi cầu cứu an toàn cục bộ. Mọi tài khoản thống nhất (qua [Migration #15](../supabase/migrations/20261210060000_unified_account_access.sql)) sử dụng **Gemini** (`gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` ở lượt kế tiếp qua circuit breaker); **GroqCloud** được bảo lưu chưa kích hoạt (`groqEnabled="false"`). |
| **Dữ liệu AAC & Giọng mẫu** | [content.json](../frontend/src/content.json), `frontend/public/cards/*`, `frontend/public/voice/*` | 50 thẻ AAC Việt–Anh, 50 ảnh JPG và audio sprite `vi.wav` / `en.wav` + `clips.json`. |

## 2. Platform Adapters (Tách theo từng nền tảng)

| Adapter | Android Standalone (`EVE.apk`) | Web App / PWA (`frontend/dist`) | iOS Native (Định hướng tương lai) |
|---|---|---|---|
| **Storage Adapter** | SQLite cục bộ ([chat_store.py](../backend/chat_store.py), [workspace.py](../backend/workspace.py)) + Android Keystore AES-GCM ([OfflineAccountStore.kt](../android/app/src/main/java/vn/eve/language/OfflineAccountStore.kt)) | Cache tĩnh `CacheStorage` ([eve-worker.js](../frontend/src/eve-worker.js)) cho shell & AAC; dữ liệu đồng bộ qua Supabase khi trực tuyến (không lưu API key/JWT nhạy cảm trong cache dùng chung). | Cần native SQLite / Keychain bridge qua Capacitor/Swift plugin nếu đóng gói `.ipa`. |
| **STT Adapter** | `OfflineSpeech.kt` dùng **Vosk 0.3.47** (`vosk-model-small-vn-0.4`, `en-us-0.15`) cục bộ trên thiết bị (`RECORD_AUDIO`). | Web Audio `getUserMedia` + truyền thông báo trung thực khi chưa có engine STT offline cục bộ (chưa đóng gói `Vosk WASM`; không tự gửi audio lên Cloud STT chưa duyệt điều khoản trẻ em). | Cần native Swift/C++ bridge cho `libvosk` hoặc `SFSpeechRecognizer` (chỉ nếu được phép offline/on-device và tuân thủ quyền riêng tư trẻ em). |
| **TTS Adapter** | `OfflineSpeech.kt` dùng **Piper TTS** qua `sherpa-onnx.aar` (`vi_VN-vais1000-medium`, `en_US-ljspeech-medium`). | [deviceAudio.ts](../frontend/src/deviceAudio.ts) phát offline các clip thu sẵn (`voice/clips.json`, `vi.wav`, `en.wav`) bằng Web Audio API cho AAC, dự phòng `window.speechSynthesis`. | Có thể tái sử dụng `DeviceAudio` cho AAC + bridge `sherpa-onnx` iOS XCFramework / `AVSpeechSynthesizer`. |
| **Offline AI Adapter** | Chaquopy Python 3.12 chạy [companion.py](../model/companion.py) + [child_safety.py](../model/child_safety.py) + `knowledge.json` trên `127.0.0.1`. | Chưa có Python/Chaquopy trên trình duyệt (`BLOCKED` cho Offline Companion đầy đủ trên Web thuần). | Cần tách logic `companion.py` / `knowledge.json` sang TypeScript hoặc nhúng Swift/C++/PythonKit (không tự chạy qua WebView thuần). |

## 3. Lưu ý an toàn liên nền tảng
- Mọi lời gọi AI trực tuyến đều đi qua Supabase Edge Functions (`https://dkxnhbzbyrthrlczbgii.supabase.co/functions/v1/...`), giữ 4 Secrets `EVE_CHILD_*` trên server.
- Không nhúng API Key vào APK, bundle JavaScript, Service Worker, `localStorage` hay `IndexedDB`.
