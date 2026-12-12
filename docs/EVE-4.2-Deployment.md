# EVE 4.2 / 4.2.1 / 4.2.2 — Hướng dẫn Triển khai & Đóng gói (Deployment Guide)

**APK phát hành mới nhất cho Mobile (EVE 4.2.2):** [`android/app/build/outputs/eve/EVE-4.2.2.apk`](../android/app/build/outputs/eve/EVE-4.2.2.apk)  
- **Application ID:** `vn.eve.language`  
- **Version:** `versionName = 4.2.2`, `versionCode = 20`  
- **SDK:** `minSdk = 24` (Android 7.0+), `targetSdk = 35`, `compileSdk = 36`  
- **ABIs:** `arm64-v8a`, `x86_64`  
- **Dung lượng:** `290,098,295` bytes (`276.66 MB`)  
- **SHA-256:** `E2A962935DDB14D8EB2977884D8DBDC234158B5C7067099E127BF8F7C3E2F1DF`  
- **Chữ ký:** Canonical Android Debug (`9756ef9e59fb0ff51260e2c82159c8d2aa5ebbb4c7481582beca5028d7375ab1`, v2+v3) — cài nâng cấp đè trực tiếp từ EVE 4.2.1/4.2/4.1 không mất dữ liệu.

---

## 1. Dành cho Giảng viên / Phụ huynh cài đặt trực tiếp tại nhà

Chỉ cần **1 tệp duy nhất**: `android/app/build/outputs/eve/EVE-4.2.1.apk`. **Không cần** laptop, Python, server LAN, nhập API key hay cấu hình Supabase.

1. Sao chép `EVE-4.2.1.apk` sang điện thoại Android (Android 7.0 trở lên).
2. Mở tệp APK để cài đặt (cho phép cài ứng dụng từ nguồn này nếu Android hỏi). Nếu máy đã có `EVE.apk` (`vc16`), `EVE-4.1.apk` (`vc17`), hoặc `EVE-4.2.apk` (`vc18`), Android sẽ tự **nâng cấp giữ nguyên toàn bộ dữ liệu**.
3. Mở ứng dụng **EVE**, cấp quyền **Micro** khi luyện nói/hội thoại. Toàn bộ bảng AAC (**166 thẻ song ngữ duy nhất** + 5 dấu câu + 11 cụm Thiết yếu = 182 mục), Audio Accessibility Manager, Intelligent AAC 6 tầng, Vosk STT và Piper TTS chạy hoàn toàn ngoại tuyến ngay lần mở đầu.

---

## 2. Quy trình Build lại từ mã nguồn trên Windows

```cmd
:: 1. Kiểm thử & build Frontend
cd frontend
npx tsc --noEmit && npm run build
cd ..

:: 2. Chạy toàn bộ 111 kiểm thử tự động
python -m unittest discover -s backend -p "test_*.py"
python -m unittest discover -s model -p "test_*.py"
node --test supabase/functions/content-studio/index.test.mjs supabase/functions/voice-companion/index.test.mjs

:: 3. Build APK bằng Gradle Toolchain cục bộ (Android Studio JBR + Python 3.12)
cd android
set "ANDROID_USER_HOME=%CD%\..\backend\models\android-toolchain\android-user"
set "GRADLE_USER_HOME=%CD%\..\backend\models\android-toolchain\gradle-cache"
set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
set "EVE_BUILD_PYTHON=C:\Users\PHONG KH-TC\AppData\Local\Python\pythoncore-3.12-64\python.exe"
set "EVE_SUPABASE_URL=https://dkxnhbzbyrthrlczbgii.supabase.co"
set "EVE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_hYmpTVeb7kJPssJMmSOaCA_Kqh99ZSu"
"..\backend\models\android-toolchain\gradle\gradle-8.14.4\bin\gradle.bat" :app:assembleDebug --no-daemon --console=plain
copy /Y "app\build\outputs\apk\debug\app-debug.apk" "app\build\outputs\eve\EVE-4.2.1.apk"
```

---

## 3. Triển khai tùy chọn Supabase Edge Function `content-studio` (Khắc phục BLK-02)

Khi có máy cài `supabase` CLI và đăng nhập quản trị viên dự án:
```bash
supabase login
supabase functions deploy content-studio --project-ref dkxnhbzbyrthrlczbgii --use-api
```
Đảm bảo các secrets trên Supabase Console (`EVE_AI_API_KEY` / `AI_API_KEY`, `EVE_AI_PROVIDER`, `EVE_AI_MODEL`) chỉ lưu trên máy chủ — **không bao giờ** nhúng vào APK hay gói web.

---

## 4. Bảng đối chiếu các APK bảo lưu & phát hành

| Tệp APK | `versionName` | `versionCode` | Kích thước (bytes) | SHA-256 | Vai trò |
|---|---:|---:|---:|---|---|
| `android/app/build/outputs/eve/EVE.apk` | `5.1.4` | `16` | `288,913,394` | `0BD5E441548AE5EA3AA032CA218F0D0325CE2F897E572774F09172920620188F` | Bản đối chiếu cũ (bất biến) |
| `android/app/build/outputs/eve/EVE-4.1.apk` | `4.1` | `17` | `289,055,680` | `31DDB56159998E2C3A4C29936A3A3D8FDC5BEC92E4C96B638EB43D948B414935` | Bản đối chiếu EVE 4.1 (bất biến) |
| `android/app/build/outputs/eve/EVE-4.2.apk` | `4.2` | `18` | `289,115,074` | `7216067322A5C8168C0E0A070C666FE8E39454EA91DEDB42780C08593FEE56BC` | Bản đối chiếu EVE 4.2 (bất biến) |
| `android/app/build/outputs/eve/EVE-4.2.1.apk` | `4.2.1` | `19` | `289,144,056` | `3BE1E7882109159B087C7F2BBCA4D868375C3E42FBCCE0E805930539A2B26FE9` | Bản đối chiếu EVE 4.2.1 (bất biến) |
| **`android/app/build/outputs/eve/EVE-4.2.2.apk`** | **`4.2.2`** | **`20`** | **`290,098,295`** | **`E2A962935DDB14D8EB2977884D8DBDC234158B5C7067099E127BF8F7C3E2F1DF`** | **Bản phát hành Mobile EVE 4.2.2 mới nhất** |
