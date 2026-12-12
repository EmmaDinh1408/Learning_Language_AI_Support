# EVE 5.1 — Bảng Tương Thích Đa Nền Tảng (Mobile Compatibility Matrix)

Cập nhật: **10/12/2026** · Nhánh sản phẩm: **EVE 5.1.4** (`versionCode 16`).

## 1. Phân biệt rõ các bản phân phối

| Bản phân phối | Công nghệ cốt lõi | Phiên bản / Hiện trạng | Ghi chú |
|---|---|---|---|
| **Android Universal APK** (`pc-apk/EVE.apk`) | Kotlin `MainActivity` + `WebView` + Chaquopy (Python 3.12) + `vosk-android:0.3.47` + `sherpa-onnx.aar` (Piper) + SQLite + Gemini Academic Demo qua Supabase | **5.1.4 (`versionCode 16`) · PASS Emulator (`adb install`, `install -r`, cold start `3979 ms`), `NOT TESTED` trên máy thật** | Không phụ thuộc Google Mobile Services (GMS). Không chạy được trên iOS hoặc HarmonyOS NEXT không hỗ trợ APK. |
| **Web App / PWA** (`frontend/dist`) | React 19 + TypeScript + Vite + Service Worker ([eve-worker.js](../frontend/src/eve-worker.js)) + Web Audio API + Supabase HTTPS | **Build `PASS`, chưa deploy lên domain HTTPS công khai (`BLOCKED`)** | Chạy qua trình duyệt mobile trên Android, iPhone, iPad, Huawei. Chế độ `?mode=pwa` cache sẵn AAC 50 thẻ + `voice/vi.wav`, `en.wav`. |
| **iOS Native (`.ipa`)** | Chưa đóng gói native trên môi trường Windows hiện tại | **`BLOCKED` (thiếu macOS, Xcode, iOS SDK, chứng chỉ Apple)** | Không dùng file `.apk` cho iPhone; cần dùng Web App/PWA qua Safari hoặc build Xcode trên macOS. |

## 2. Ma trận tương thích Android & Đa thiết bị

| Hãng / Hệ điều hành | Dòng máy đại diện | Kiến trúc / Trình duyệt | Phương thức cài | Trạng thái | Ghi chú kỹ thuật |
|---|---|---|---|---|---|
| **OPPO ColorOS** | **OPPO Reno14 F 5G** (và các máy OPPO ARM64, Android 7.0–15+) | `arm64-v8a` | Cài `pc-apk/EVE.apk` | **PASS đóng gói / `NOT TESTED` trên máy thật** | Bản `5.1.3` đã khắc phục lỗi phân tích gói từ `5.1.1`/`5.1.2`: thêm `@mipmap/ic_launcher`, bật `useLegacyPackaging = true` (`extractNativeLibs="true"` tương thích page 16 KB của `libvosk.so` 4 KB), hạ `minSdk 24`, ký v1+v2+v3. Chờ người dùng cài thử trên máy thật. |
| **Samsung One UI** | Galaxy A / S / M / Tab ARM64 (Android 7.0+) | `arm64-v8a` / Chrome, Samsung Internet | `EVE.apk` hoặc PWA | **PASS đóng gói / `NOT TESTED` máy thật** | Không phụ thuộc GMS; hỗ trợ tốt. |
| **Xiaomi / Redmi / POCO (MIUI & HyperOS)** | Các máy ARM64 Android 7.0+ | `arm64-v8a` | `EVE.apk` hoặc PWA | **PASS đóng gói / `NOT TESTED` máy thật** | Lưu ý bật quyền cài từ nguồn không xác định cho trình quản lý tệp khi cài APK Debug. |
| **Realme UI / OnePlus OxygenOS / Vivo FuntouchOS / Honor MagicOS / Google Pixel** | Các máy ARM64 Android 7.0+ | `arm64-v8a` | `EVE.apk` hoặc PWA | **PASS đóng gói / `NOT TESTED` máy thật** | Cùng chuẩn đóng gói Universal `arm64-v8a`, không phụ thuộc GMS. |
| **Huawei EMUI (còn hỗ trợ Android APK)** | Máy EMUI ARM64 Android 7.0+ | `arm64-v8a` / Huawei Browser | `EVE.apk` hoặc PWA | **PASS đóng gói / `NOT TESTED` máy thật** | EVE không dùng Firebase, Google Sign-In hay Play Services nên tương thích máy Huawei không có GMS. |
| **Huawei HarmonyOS NEXT** (không còn hỗ trợ APK) | Thiết bị thuần HarmonyOS NEXT | Huawei Browser | Web App / PWA HTTPS | **`BLOCKED` APK / PWA khả thi** | Không cài được file `.apk` và chưa có HarmonyOS HAP SDK/source; dùng qua trình duyệt HTTPS. |
| **Android 32-bit thuần (`armeabi-v7a`) hoặc Android < 7.0** | Máy đời cũ CPU 32-bit / API < 24 | `armeabi-v7a` | — | **Không hỗ trợ APK (`BLOCKED`)** | `EVE.apk` đóng gói cho `arm64-v8a` và `x86_64` với `minSdk 24`. Dùng Web App trên Chrome nếu trình duyệt hỗ trợ. |
| **Android Emulator** | AVD `Medium_Phone_API_37.0` (`Android 17`, `API 37`, `PAGE_SIZE=4096`) | `x86_64` | `adb install` & `adb install -r pc-apk/EVE.apk` | **`PASS` (Cài đặt & Cold start)** | Đã khởi chạy từ `D:\eve-avd`: cài mới `Success`, cài đè `Success`, `am start -W` cold start `3979 ms`, `pidof vn.eve.language = 3588` không crash. Không đánh đồng x86_64 page 4096 với OPPO ARM64 thật. |
| **Apple iPhone / iPad (iOS / iPadOS)** | iPhone, iPad | Safari iOS / iPadOS | **Web App / PWA HTTPS** (`Thêm vào MH chính`) | **Build PWA `PASS` / Chưa host HTTPS (`BLOCKED`)** | Không cài được `.apk`. `index.html` đã bổ sung `viewport-fit=cover`, `apple-mobile-web-app-capable`, `apple-touch-icon`. VoiceBot offline (Vosk/Piper WASM) chưa hỗ trợ trên Safari Web; giữ AAC 50 thẻ + clip giọng nói mẫu. |

## 3. Tương thích API, ABI, Page Alignment & Bảo mật Android

- **`minSdkVersion 24` (Android 7.0+) – `targetSdkVersion 35` (`compileSdk 36`):** Phù hợp `MainActivity.kt` (API 24), `network_security.xml` (API 24), `OfflineAccountStore.kt` (API 23), `vosk-android:0.3.47` (API 21), `sherpa-onnx.aar` (API 21) và Chaquopy `17.2.0` (API 24).
- **ELF 16 KB & Packaging:** `libvosk.so` có `PT_LOAD` `4096` byte trong khi 14 `.so` khác là `16384`/`65536`; bật `useLegacyPackaging = true` (`extractNativeLibs="true"`) bảo đảm cài đặt an toàn trên các thiết bị Android 15+ (OPPO Reno14 F 5G, Pixel, Samsung mới) đồng thời giảm dung lượng APK xuống `288.913.320` byte.
- **Chữ ký & Tài nguyên:** Bật đủ `v1 (JAR)` + `v2` + `v3` với cùng chứng chỉ `Android Debug` (`9756ef9e...`), bổ sung `@mipmap/ic_launcher` (`xhdpi` + `xxxhdpi`).
- **Quyền & Vòng đời:** Chỉ yêu cầu `INTERNET` và `RECORD_AUDIO`; giải phóng audio/mic khi tạm dừng app (`eve-pause` / `visibilitychange`); dùng `127.0.0.1` cho WebView–Python nội bộ và HTTPS cho Supabase.
