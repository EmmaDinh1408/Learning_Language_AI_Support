# EVE 4.2 — Biên bản Nghiệm thu Android (Android Acceptance)

**APK đối tượng nghiệm thu:** [`pc-apk/EVE-4.2.apk`](../../pc-apk/EVE-4.2.apk)  
- **Package:** `vn.eve.language`  
- **Version:** `versionName = 4.2`, `versionCode = 18` (`minSdk 24`, `targetSdk 35`, `compileSdk 36`)  
- **Kích thước:** `289,115,074` bytes (`275.72 MiB`)  
- **SHA-256:** `7216067322A5C8168C0E0A070C666FE8E39454EA91DEDB42780C08593FEE56BC`  
- **Chữ ký:** Canonical Android Debug (`9756ef9e59fb0ff51260e2c82159c8d2aa5ebbb4c7481582beca5028d7375ab1`, khớp 100% với `EVE.apk` & `EVE-4.1.apk`)

---

## 1. Trạng thái hiện tại: `BLOCKED` (`BLK-01`)

Kết quả lệnh kiểm tra trực tiếp trong phiên build 10/12/2026:
```text
adb devices
List of devices attached
(trống — không có điện thoại Android hay máy ảo nào đang kết nối)
```
Vì nguyên tắc trung thực tuyệt đối, mọi hạng mục đòi hỏi thiết bị Android thật đều được ghi nhận là **`BLOCKED`** cho đến khi chạy trực tiếp trên thiết bị ARM64 vật lý.

---

## 2. Những gì ĐÃ xác minh tĩnh trên file `pc-apk/EVE-4.2.apk` (`PASS`)

| Hạng mục kiểm tra tĩnh | Kết quả | Bằng chứng |
|---|---|---|
| Chữ ký số (`apksigner verify --verbose --print-certs`) | **PASS** | `Verifies`, v2=true, v3=true, cert SHA-256 `9756ef9e...` trùng khớp bản 4.1 |
| Căn chỉnh gói (`zipalign -c 4`) | **PASS** | `ZIPALIGN_OK` (exit code `0`) |
| Manifest & ABI (`aapt2 dump badging`) | **PASS** | `vn.eve.language`, `vc18`, `4.2`, `targetSdk 35`, `arm64-v8a` & `x86_64` |
| Mã Python Chaquopy (`assets/chaquopy/app.imy`) | **PASS** | 34 module `.pyc`, có đủ `intelligent_aac.pyc`, `core_vocabulary.pyc`, `smart_aac.pyc`, `knowledge_graph.pyc`, `content_studio.pyc`, `workspace.pyc`; **0** tệp `test_*.py`/`benchmark_*.py` |
| Tài nguyên Web & Model Offline | **PASS** | `assets/web/index.html`, bundle JS/CSS, 50 ảnh thẻ, MobileNetV2, **744** tệp Vosk VI/EN + Piper VI/EN |
| Quét bí mật (`service_role`, `gsk_`, `AIza`, `GROQ_API_KEY`, `GEMINI_API_KEY`) | **PASS** | `SECRET_LEAKS: []` |
| Bảo toàn 2 APK đối chiếu cũ | **PASS** | `EVE.apk` (`0BD5E441...`) và `EVE-4.1.apk` (`31DDB561...`) bất biến |

---

## 3. Quy trình nghiệm thu 10 bước khi có điện thoại Android thật

1. **Cài nâng cấp từ EVE 4.1 → EVE 4.2:** `adb install -r pc-apk/EVE-4.2.apk` → xác nhận giữ nguyên hồ sơ, PIN, thẻ ảnh, lịch và bật sẵn `aacSettings`.
2. **Cài sạch ở chế độ máy bay:** Gỡ app, bật Airplane Mode, cài `EVE-4.2.apk` → mở ngay bảng AAC (72 thẻ cốt lõi + 50 thẻ mặc định + 11 cụm Thiết yếu), chạm phát âm thanh tức thì.
3. **Thử 3 chế độ AAC:** Chuyển `Tự do` → `Thông minh` → `Hướng dẫn` → xác nhận thanh gợi ý cố định không nhảy giao diện.
4. **Thử câu dài 30–100+ thẻ:** Ghép liên tục > 30 thẻ có dấu câu và xuống dòng, cuộn mượt, bấm **Phát câu** nghe phát tuần tự không tràn RAM, bấm **Dừng** dừng ngay lập tức.
5. **Thử 8 ca an toàn gợi ý:** Gõ/ghép *"Con uống bánh mì"* (hiện gợi ý xem trước *"Con ăn bánh mì"*), *"Con ghét mẹ"* (không gợi ý *"yêu"*), *"Con cá biết bay"* (không chặn).
6. **Thử câu Thiết yếu 1 chạm:** Khi đang ghép dở 4 thẻ, chạm *"Giúp con"* ở thanh Thiết yếu → phát tiếng ngay mà 4 thẻ đang ghép vẫn còn nguyên.
7. **Thử Native Mic & VoiceBot:** Bấm micro trong Luyện nói / Hội thoại → kiểm tra quyền mic, nhận dạng Vosk VI/EN và giữ phiên phụ huynh khi chụp/chọn ảnh.
8. **Thử TalkBack & cỡ chữ 200%:** Kiểm tra nút di chuyển trái/phải/xóa/undo/redo trong thanh câu có nhãn đọc rõ ràng, vùng chạm `>= 48dp` (phụ huynh) / `>= 64dp` (trẻ).
9. **Thử đa hồ sơ & đổi ngôn ngữ VI↔EN:** Tạo hồ sơ thứ 2, ẩn 1 thẻ ở hồ sơ 1, xác nhận không rò rỉ gợi ý chéo hồ sơ.
10. **Kiểm tra RAM & Logcat:** Ghi nhận `dumpsys meminfo vn.eve.language` và xác nhận `logcat` không có crash/ANR.
