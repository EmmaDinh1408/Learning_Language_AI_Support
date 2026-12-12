# EVE 4.2.1 — Android Microphone Acceptance & Diagnostic Report

**Ngày cập nhật:** 2026-12-10  
**Phiên bản:** EVE 4.2.1 (`versionCode 19`, `EVE-4.2.1.apk`)  
**Phạm vi:** Chuỗi thu âm Android Native (`MainActivity.kt` + `NativeAudioRecorder.kt`) ↔ WebView Bridge (`deviceAudio.ts`) ↔ Màn hình sử dụng Micro (`VoiceChat.tsx`, `ChildActivities.tsx`, `DailyLessons.tsx`) ↔ STT cục bộ (`server.py`, Vosk/Sherpa-ONNX).

---

## 1. Bốn lỗi P0 gốc rễ đã phát hiện và khắc phục

| # | Lỗi gốc rễ trong EVE 4.2 | Tác động trên điện thoại thật | Bản vá trong EVE 4.2.1 |
|---|---|---|---|
| **1** | `MainActivity.kt#getMicStatus` trả khóa `permission: "granted"` trong khi `deviceAudio.ts` đọc `parsed.granted` (`undefined` → `false`). | Điện thoại Android ĐÃ cấp `RECORD_AUDIO` nhưng ứng dụng vẫn báo chưa có quyền micro. | `MainActivity.kt` trả đủ cả `permission`, `status`, `granted`, `permanentlyDenied`, `shouldShowRationale`, `muted`, `recording`; `deviceAudio.ts` đọc tương thích ngược cả hai khóa. |
| **2** | Sự kiện `eve-native-mic-permission` phát `{status: "granted"}` nhưng `deviceAudio.ts` kiểm tra `detail?.granted`. | Ngay sau khi phụ huynh bấm "Cho phép" trên popup hệ thống Android, WebView vẫn hiểu là bị từ chối. | Chuẩn hóa payload sự kiện hai chiều gồm đầy đủ `status`, `permission`, `granted`, `permanentlyDenied`. |
| **3** | `deviceAudio.ts` gọi `bridge.startRecording(token)` (1 tham số) trong khi `@JavascriptInterface` định nghĩa `startRecording(token, maxMs)` (2 tham số) và đọc `startRes.error` thay vì `startRes.code`. | Gọi cầu nối thất bại hoặc trả lỗi không rõ nguyên nhân khi bấm nút micro. | `deviceAudio.ts` truyền đủ `(token, 8000)`; `MainActivity.kt` thêm overload 1 tham số phòng vệ và trả đủ cả `code` lẫn `error`. |
| **4** | `MainActivity.kt#onResume()` không phát trạng thái quyền micro tươi mới sau khi quay lại từ Cài đặt ứng dụng Android. | Phụ huynh vào Cài đặt Android bật quyền Micro rồi quay lại app vẫn phải tắt app mở lại. | `onResume()` phát ngay `eve-native-mic-status`; `VoiceChat.tsx`, `ChildActivities.tsx`, `DailyLessons.tsx` tự lắng nghe để xóa banner lỗi và mở lại nút micro tức thì. |

Ngoài ra, `NativeAudioRecorder.kt` được gia cố thêm:
- Thử tuần tự nguồn âm thanh `VOICE_RECOGNITION` → `MIC` → `DEFAULT` để tương thích đa dạng OEM Android (Samsung, Xiaomi, OPPO, Pixel).
- Giải phóng `AudioRecord` bắt buộc trong khối `finally` khi hoàn tất, dừng thủ công, quá giờ `8000ms` hoặc khi Activity gọi `onPause()`/`onDestroy()`.
- Phát hiện hệ thống đang tắt tiếng micro (`AudioManager.isMicrophoneMute`) và trả mã lỗi `mic_muted` thân thiện.
- Chuẩn hóa **12 trạng thái lỗi rõ ràng** trong `deviceAudio.ts` (từ chối tạm thời, từ chối vĩnh viễn + nút mở Cài đặt Android, micro đang bận, micro bị tắt tiếng, không có giọng/quá nhỏ, bridge không sẵn sàng, hết thời gian, hủy khi chuyển màn hình...).

---

## 2. Ma trận nghiệm thu Micro (`MIC-001` – `MIC-010`)

| Mã TC | Kịch bản kiểm thử | Kiểm tra Mã nguồn / Build | Kiểm tra Thiết bị Android thật | Ghi chú |
|---|---|---|---|---|
| **MIC-001** | Cài sạch APK → bấm Micro lần đầu → cấp quyền `RECORD_AUDIO` | **PASS** (`AndroidManifest.xml`, `aapt2` có `RECORD_AUDIO`, `MainActivity.kt` + `deviceAudio.ts` đồng bộ payload) | **BLOCKED (`BLK-01`)** | Chờ điện thoại Android vật lý kết nối ADB |
| **MIC-002** | Từ chối quyền 1 lần → bấm lại Micro → xin lại quyền mượt mà | **PASS** (Logic `shouldShowRequestPermissionRationale` & `permission_denied`) | **BLOCKED (`BLK-01`)** | Không kẹt trạng thái từ chối vĩnh viễn |
| **MIC-003** | Từ chối vĩnh viễn ("Không hỏi lại") → hiện nút mở Cài đặt Android → bật quyền → quay lại app dùng được ngay | **PASS** (`openAppSettings()` + `onResume()` phát `eve-native-mic-status`) | **BLOCKED (`BLK-01`)** | Các màn hình tự xóa thông báo lỗi khi `granted: true` |
| **MIC-004** | Bấm Micro khi EVE đang đọc TTS → TTS dừng ngay trước khi mở `AudioRecord` | **PASS** (`audioAccessibility.setMicActive(true)` + `stopSpeech()` trước `startRecording`) | **BLOCKED (`BLK-01`)** | Chặn chồng âm và lọt tiếng loa vào STT |
| **MIC-005** | Thu âm trong **Trò chuyện với EVE** (`VoiceChat`) → trả về bản nháp để bé xác nhận | **PASS** (Compilation + `test_server.py` WAV loopback STT PASS) | **BLOCKED (`BLK-01`)** | Chờ kiểm chứng giọng nói thật qua mic điện thoại |
| **MIC-006** | Thu âm trong **Luyện nói** (`ChildActivities#Practice`) → chấm khớp giữ dấu thanh | **PASS** (`test_server.py` & `test_speech_recognition.py` PASS) | **BLOCKED (`BLK-01`)** | Đã xác minh đối sánh Unicode NFC + dấu thanh |
| **MIC-007** | Thu âm trong **Bài học hằng ngày** (`DailyLessons`) | **PASS** (Đồng bộ `deviceAudio.ts` + listener `eve-native-mic-status`) | **BLOCKED (`BLK-01`)** | Chờ chạy thực tế trên máy |
| **MIC-008** | Nhấn nút Home / khóa màn hình / đổi tab khi đang thu âm | **PASS** (`MainActivity.kt#onPause()` gọi `nativeRecorder.cancel()`, FE gọi `cancel()` ở cleanup) | **BLOCKED (`BLK-01`)** | Giải phóng `AudioRecord` trong `finally`, không rò mic |
| **MIC-009** | Đổi hồ sơ trẻ khi vừa thu âm xong | **PASS** (Hủy request đang chờ bằng generation/abort & dừng audio) | **BLOCKED (`BLK-01`)** | Không lẫn transcript sang hồ sơ khác |
| **MIC-010** | Bật chế độ máy bay (Offline hoàn toàn) → thu âm → Vosk cục bộ trả chữ | **PASS** (744 tệp model Vosk/Piper đóng gói trong `EVE-4.2.1.apk`, 0 gọi mạng) | **BLOCKED (`BLK-01`)** | Cần chạy 1 vòng thực tế trên điện thoại ở Airplane Mode |

---

## 3. Hướng dẫn nghiệm thu nhanh trên điện thoại thật (Checklist cho chủ dự án)

1. Cài đè `android/app/build/outputs/eve/EVE-4.2.1.apk` lên máy Android đã có EVE 4.2 (hoặc cài mới).
2. Vào **Trò chuyện với EVE** → bấm nút Micro → chọn **Cho phép khi dùng ứng dụng** → nói *"Con muốn uống nước"* → xác nhận bản ghi hiện đúng tiếng Việt.
3. Vào Cài đặt Android → tắt quyền Micro của EVE → quay lại app → bấm Micro → bấm **Mở Cài đặt** → bật lại quyền Micro → nhấn Back quay lại EVE → xác nhận lỗi tự biến mất và Micro thu được ngay không cần khởi động lại ứng dụng.
4. Bật **Chế độ máy bay** → lặp lại thu âm ở **Luyện nói** và **Trò chuyện** để xác nhận STT & TTS hoạt động hoàn toàn ngoại tuyến.
