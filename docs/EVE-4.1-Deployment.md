# EVE 4.1 — Hướng dẫn Build, Đóng gói & Triển khai (Deployment Guide)

- **Phiên bản:** EVE 4.1 (`versionCode 17`, `versionName 4.1`)
- **APK bàn giao độc lập:** `pc-apk/EVE-4.1.apk` (`289,055,680` bytes, SHA-256 `31DDB56159998E2C3A4C29936A3A3D8FDC5BEC92E4C96B638EB43D948B414935`)
- **APK đối chiếu 4.0 / 5.1.4 (không đổi):** `pc-apk/EVE.apk` (`288,913,394` bytes, SHA-256 `0BD5E441548AE5EA3AA032CA218F0D0325CE2F897E572774F09172920620188F`)

---

## 1. Cài đặt cho Giảng viên / Người dùng cuối (Zero-Config)

Giảng viên chỉ cần nhận duy nhất tệp **`pc-apk/EVE-4.1.apk`**:
1. Chép `pc-apk/EVE-4.1.apk` sang điện thoại Android (`Android 7.0+ / API 24+`, hỗ trợ `arm64-v8a` & `x86_64`).
2. Chạm cài đặt (cho phép cài từ nguồn tin cậy nếu Android hỏi).
3. Mở ứng dụng **EVE** và sử dụng ngay:
   - **Không cần** bật laptop hay cài Python.
   - **Không cần** chạy server LAN.
   - **Không cần** nhập API key hay cấu hình Supabase.
   - Nếu máy đã cài `pc-apk/EVE.apk` trước đó, cài đè `EVE-4.1.apk` sẽ **giữ nguyên toàn bộ hồ sơ, thẻ, lịch và tiến độ** nhờ trùng chữ ký canonical (`9756ef9e59fb0ff51260e2c82159c8d2aa5ebbb4c7481582beca5028d7375ab1`).

---

## 2. Quy trình Build lại `pc-apk/EVE-4.1.apk` từ mã nguồn (Windows)

### Bước 1: Kiểm thử Backend, Model, Edge Function & Build Frontend
```cmd
py -3.12 -u -m unittest discover -s backend -p "test_*.py" -v
py -3.12 -u -m unittest discover -s model -p "test_*.py" -v
node --test supabase/functions/content-studio/index.test.mjs supabase/functions/voice-companion/index.test.mjs
cd frontend && npx tsc --noEmit && npm run build
```

### Bước 2: Build APK bằng Gradle đóng gói sẵn (giữ đúng canonical keystore)
```cmd
cd android
set "ANDROID_USER_HOME=%CD%\..\backend\models\android-toolchain\android-user"
set "GRADLE_USER_HOME=%CD%\..\backend\models\android-toolchain\gradle-cache"
set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
set "ANDROID_SDK_ROOT=%LOCALAPPDATA%\Android\Sdk"
set "EVE_BUILD_PYTHON=C:\Users\PHONG KH-TC\AppData\Local\Python\pythoncore-3.12-64\python.exe"
set "EVE_SUPABASE_URL=https://dkxnhbzbyrthrlczbgii.supabase.co"
set "EVE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_hYmpTVeb7kJPssJMmSOaCA_Kqh99ZSu"
"%CD%\..\backend\models\android-toolchain\gradle\gradle-8.14.4\bin\gradle.bat" :app:assembleDebug --no-daemon --console=plain
```

### Bước 3: Xác minh chữ ký, căn chỉnh, badging và xuất tệp
```cmd
set "JAVA_HOME=C:\Program Files\Android\Android Studio\jbr"
"%LOCALAPPDATA%\Android\Sdk\build-tools\36.0.0\apksigner.bat" verify --verbose --min-sdk-version 21 --print-certs android\app\build\outputs\apk\debug\app-debug.apk
"%LOCALAPPDATA%\Android\Sdk\build-tools\36.0.0\zipalign.exe" -c 4 android\app\build\outputs\apk\debug\app-debug.apk
"%LOCALAPPDATA%\Android\Sdk\build-tools\36.0.0\aapt2.exe" dump badging android\app\build\outputs\apk\debug\app-debug.apk
copy /Y android\app\build\outputs\apk\debug\app-debug.apk pc-apk\EVE-4.1.apk
```

---

## 3. Triển khai Supabase Edge Function `content-studio` (Tùy chọn cho Cloud AI Content Studio)

> **Lưu ý bảo mật:** Tuyệt đối **không** đưa `GEMINI_API_KEY`, `OPENAI_API_KEY`, `EVE_AI_API_KEY` hay `SUPABASE_SERVICE_ROLE_KEY` vào APK hoặc Git. Chỉ cấu hình bí mật phía Supabase Edge Secrets.

Khi môi trường có cài `supabase` CLI và đã đăng nhập:
```bash
supabase login
supabase link --project-ref dkxnhbzbyrthrlczbgii
supabase functions deploy content-studio --no-verify-jwt
```
Các Edge Secrets sử dụng chung cho gateway (`EVE_AI_API_KEY` hoặc `AI_API_KEY`, `EVE_AI_PROVIDER=gemini`, `EVE_AI_MODEL=gemini-3.5-flash-lite`, `EVE_AI_FALLBACK_MODEL=gemini-3.1-flash-lite`). Khi chưa deploy Edge Function hoặc điện thoại ngoại tuyến, ứng dụng vẫn chạy đầy đủ bằng **Mẫu khởi đầu ngoại tuyến** có nhãn nguồn trung thực (`offline_starter_template`).
