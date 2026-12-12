# EVE 5.1 — Đánh Giá & Hướng Dẫn Build iOS Native (`.ipa`)

## 1. Kết luận nhanh về tính khả thi

- **Một file `.apk` tuyệt đối không chạy được trên iPhone/iPad.**
- **Hiện trạng P2 iOS Native (`BLOCKED`):** Môi trường phát triển hiện tại là **Windows**, không có **macOS**, **Xcode**, **iOS SDK**, chứng chỉ ký Apple hay tài khoản **Apple Developer Program**. Do đó chưa thể biên dịch file `.ipa` hay phát hành qua TestFlight/App Store mà không phát sinh hạ tầng/chi phí ngoài phạm vi.
- **Giải pháp thay thế ngay cho giảng viên dùng iPhone:** Dùng **EVE Web App / PWA** qua **Safari iOS** (xem [PWA_DEPLOYMENT.md](PWA_DEPLOYMENT.md)).

## 2. Đánh giá tái sử dụng mã nguồn cho iOS

- **Có thể tái sử dụng trực tiếp (~70% giao diện & luồng Supabase):**
  - Toàn bộ `frontend/` (React 19 + TypeScript + Vite) chạy tốt trong **WKWebView** qua **Capacitor** (không cần viết lại sang Flutter/React Native), giữ nguyên giao diện VoiceBot 3+, bảng AAC 50 thẻ, Góc phụ huynh, Supabase Auth, Cloud Sync và RLS.
  - Có thể tái sử dụng `docs` và cấu trúc `Info.plist` cấp quyền `NSMicrophoneUsageDescription`.
- **Không thể bê nguyên từ Android sang iOS:**
  - **Chaquopy (`com.chaquo.python`)** chỉ hỗ trợ Android, **không hỗ trợ iOS**. Toàn bộ [companion.py](../model/companion.py), [child_safety.py](../model/child_safety.py), [chat_store.py](../backend/chat_store.py) và [workspace.py](../backend/workspace.py) sẽ phải port sang TypeScript chạy trong WKWebView hoặc Swift/native module để tránh phụ thuộc Python runtime.
  - **Vosk & Sherpa-ONNX (Piper):** Cần biên dịch hoặc nhúng `libvosk` + `sherpa-onnx.xcframework` cho iOS ARM64 và viết Swift native plugin bridge sang JS, thay cho `OfflineSpeech.kt`.
  - **Lưu trữ cục bộ & Keychain:** Thay `OfflineAccountStore.kt` và `sqlite3` Python bằng `iOS Keychain` + `SQLite` native (hoặc Capacitor SQLite plugin).
- **Phiên bản iOS mục tiêu khuyến nghị:** **iOS 15.0+** (hỗ trợ tốt `WKWebView`, Web Audio, `env(safe-area-inset-*)` cho tai thỏ / Dynamic Island, và tương thích phần lớn các `xcframework` hiện đại).

## 3. Blockers bắt buộc phải giải quyết trước khi build iOS Native

1. **Phần cứng & Hệ điều hành:** Cần máy Mac (Apple Silicon / Intel) cài **macOS** + **Xcode**.
2. **Tài khoản & Ký số Apple:** Cần tài khoản **Apple Developer Program** (trả phí) để phát hành **TestFlight** / **Ad Hoc** cho máy giảng viên cài từ xa không cần cắm cáp vào Mac.
3. **Port Offline AI / STT / TTS sang iOS:** Chuyển Offline Companion + Child Safety sang JS/TS hoặc Swift, và đóng gói Vosk + Piper XCFramework cho `arm64` iOS.

## 4. Phương thức phân phối hợp lệ (khi đủ điều kiện)
- **TestFlight (Khuyên dùng cho giảng viên):** Mời qua Apple ID / link công khai tối đa 90 ngày, không cần jailbreak hay UDID.
- **Ad Hoc / App Store:** Ad Hoc cần đăng ký UDID từng iPhone; App Store cần qua quy trình Apple Kids/App Review nghiêm ngặt (đặc biệt về chính sách quyền riêng tư trẻ em và AI).
