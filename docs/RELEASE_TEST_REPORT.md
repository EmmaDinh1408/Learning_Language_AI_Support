# EVE 5.1.4 — Báo Cáo Kiểm Thử Phát Hành (Release Test Report)

Cập nhật: **10/12/2026** · Phiên bản hiện tại: **EVE 5.1.4 (`versionCode 16`)** & **Web PWA**.

## 1. Tổng hợp trạng thái nghiệm thu theo thành phần

| Hạng mục | Trạng thái | Bằng chứng thực tế |
|---|---|---|
| **Android APK ([pc-apk/EVE.apk](file:///c:/Users/PHONG%20KH-TC/Documents/261/Learning_Language_AI_Support/pc-apk/EVE.apk))** | **PASS** | `vn.eve.language`, `5.1.4`, `versionCode 16`, `minSdk 24`, `targetSdk 35`, `288.913.394` byte, SHA-256 `0BD5E441548AE5EA3AA032CA218F0D0325CE2F897E572774F09172920620188F`. Không có thay đổi Android/APK sau Migration #15. `apksigner` v1+v2+v3 (`9756ef9e...`), `zipalign -c 4`, `aapt2`, `zipfile` 902 entries và `secret_scan_hits: []` đều PASS. |
| **Android Emulator (`Medium_Phone_API_37.0` trên `D:\eve-avd`)** | **PASS (Cài đặt & Cold Start x86_64)** | Khởi chạy sạch từ `D:\eve-avd` (`release=17`, `sdk=37`, `abi=x86_64`, `PAGE_SIZE=4096`): `adb install pc-apk/EVE.apk` → **`Performing Streamed Install` / `Success`** (`exit 0`); `adb install -r pc-apk/EVE.apk` → **`Success`** (`exit 0`); `am start -W -n vn.eve.language/.MainActivity` → `Status: ok`, `LaunchState: COLD`, **`TotalTime: 3979 ms`**, `pidof vn.eve.language = 3588` sau 15 giây, không có crash `AndroidRuntime:E` hay `linker:E` trong `logcat`. |
| **Điện thoại thật OPPO Reno14 F 5G (ColorOS 15 / Android 15 · `arm64-v8a`)** | **NOT TESTED** | Chưa kết nối máy thật qua ADB; không đánh đồng kết quả Emulator `x86_64` (page 4096) với máy `arm64-v8a` thật. Chờ người dùng cài đặt nghiệm thu. |
| **Gemini Live API (Academic Demo Mode)** | **PASS** | Kiểm thử trực tiếp tới `generativelanguage.googleapis.com/v1beta`: `gemini-3.5-flash-lite` (`1.516,4 ms` & `1.175,1 ms`, `HTTP 200`, `safetyValid=true`) và `gemini-3.1-flash-lite` (`1.119,3 ms` & `10.880,3 ms`, `HTTP 200`, `safetyValid=true`). Xem [GEMINI_INTEGRATION_REPORT.md](GEMINI_INTEGRATION_REPORT.md). |
| **Edge Functions (`voice-companion`, `adult-ai-demo`, `scenario-branch`)** | **PASS** | Deploy `voice-companion` chế độ tài khoản thống nhất (`mode: "standard"`, `verify_jwt=false` tại proxy, Gemini adapter + GroqCloud bảo lưu inactive); live probe không auth trả `HTTP 401`; bộ test `node --test` đạt **11/11**. |
| **Python Backend & Fresh Account E2E** | **PASS** | `python3.12 -m unittest` 6 module (gồm đăng ký tài khoản mới → đăng nhập → setup → PIN → VoiceBot → AAC → Cloud Sync → đăng xuất/đăng nhập lại → tách biệt tài khoản & `child_safety.py`) đạt **56/56 OK** trong `31,276s`. |
| **Database Migrations & RLS (Supabase + PGlite)** | **PASS (15/15)** | Đã áp dụng **15/15 migration** (bao gồm [Migration #15](../supabase/migrations/20261210060000_unified_account_access.sql)) lên `Eve` (`dkxnhbzbyrthrlczbgii`) và xác minh trên PGlite: tài khoản mới không cần allowlist thủ công vẫn truy cập được đầy đủ chức năng, vẫn giữ revoke (`enabled=false`) và RLS. |
| **Web App / PWA Build (`frontend/dist`)** | **PASS build / `BLOCKED` HTTPS công khai** | `tsc --noEmit` & Vite build (`1.31s`) đạt (`base: "./"`, `VoiceChat.tsx` hiển thị đúng nguồn Gemini/Groq/Offline), `web_bundle_secret_hits: []`. Chưa push & kích hoạt GitHub Pages từ máy local (`BLOCKED`); Web thuần chưa có Vosk/Piper WASM offline (`BLOCKED`). |
| **GroqCloud (`EVE_CHILD_*`)** | **Tạm ngừng & Bảo lưu** | Giữ nguyên `groq_adapter.mjs` và 5 Secrets `EVE_CHILD_*` chưa kích hoạt theo quyết định chuyển về Gemini cho Academic Demo. Xem lịch sử tại [GROQ_INTEGRATION_REPORT.md](GROQ_INTEGRATION_REPORT.md). |
| **iOS Native (`.ipa`)** | **BLOCKED** | Môi trường Windows, thiếu macOS, Xcode, iOS SDK, tài khoản Apple Developer Program. |

## 2. ELF Alignment & Ghi chú 16 KB Page Size

- 14/15 `.so` trong `lib/arm64-v8a/` căn lề `16384`/`65536`, riêng `libvosk.so` có `PT_LOAD align=4096`.
- Bản `5.1.4` giữ `useLegacyPackaging = true` (`extractNativeLibs="true"`). Emulator đã kiểm thử có `PAGE_SIZE=4096`, nên **tương thích ELF `16 KB` thực tế vẫn ở trạng thái `NOT TESTED`** cho tới khi chạy trên máy/AVD page `16384`.
