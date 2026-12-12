# EVE 4.1 — Biên bản Nghiệm thu Android (Build, Packaging & Device Checklist)

- **APK bàn giao EVE 4.1:** `../../pc-apk`
- **APK đối chiếu 4.0 / 5.1.4 (giữ nguyên không đổi):** `../../pc-apk`
- **Ngày kiểm tra:** 2026-12-10

---

## 1. Kết quả Xác minh Đóng gói & Bảo mật APK (Automated — PASS)

| Hạng mục | Kết quả đo thực tế | Trạng thái |
|---|---|---|
| **Gradle Build** | `gradle.bat :app:assembleDebug --no-daemon --console=plain` — `BUILD SUCCESSFUL in 44s` | **PASS** |
| **Application ID & Version** | `vn.eve.language`, `versionCode='17'`, `versionName='4.1'` | **PASS** |
| **SDK Compatibility** | `minSdkVersion='24'` (Android 7.0+), `targetSdkVersion='35'`, `compileSdkVersion='36'` | **PASS** |
| **APK Signature (`apksigner`)** | `Verifies` — v1: `true`, v2: `true`, v3: `true` | **PASS** |
| **Canonical Certificate SHA-256** | `9756ef9e59fb0ff51260e2c82159c8d2aa5ebbb4c7481582beca5028d7375ab1` (khớp 100% với `../../pc-apk` để nâng cấp giữ dữ liệu) | **PASS** |
| **Zipalign (`zipalign -c 4`)** | Exit code `0` (`ZIPALIGN_OK=1`) | **PASS** |
| **Native ABIs** | `arm64-v8a` (15 `.so`), `x86_64` (15 `.so`), `useLegacyPackaging = true` (tương thích máy 16 KB page Android 15+) | **PASS** |
| **Permissions (`aapt2`)** | Chỉ có `INTERNET` và `RECORD_AUDIO` (không yêu cầu quyền đọc toàn bộ bộ nhớ `READ_EXTERNAL_STORAGE` / `MANAGE_EXTERNAL_STORAGE`) | **PASS** |
| **Hardware Features** | `camera` và `microphone` đặt `required="false"` | **PASS** |
| **Dung lượng & SHA-256 `EVE-4.1.apk`** | `289,055,680` bytes (~275.67 MB), SHA-256 `31DDB56159998E2C3A4C29936A3A3D8FDC5BEC92E4C96B638EB43D948B414935` | **PASS** |
| **Bảo toàn `EVE.apk` cũ** | `288,913,394` bytes, SHA-256 `0BD5E441548AE5EA3AA032CA218F0D0325CE2F897E572774F09172920620188F` (không bị ghi đè) | **PASS** |
| **Tài nguyên đóng gói ngoại tuyến** | `assets/web/index.html`, Vosk VI/EN, Piper VI/EN, 6 module Python EVE 4.1 (`topics`, `planner_v41`, `knowledge_graph`, `lessons`, `scenarios_v41`, `content_studio`) trong `assets/chaquopy/app.imy` | **PASS** |
| **Quét bí mật (Secret Scan)** | `secret_leaks = []` trên toàn bộ `assets/web/`, `classes*.dex`, `assets/chaquopy/app.imy` | **PASS** |

---

## 2. Nghiệm thu trên Điện thoại Android Thật (BLOCKED — Chờ Thiết bị Vật lý)

- **Nguyên nhân Blocker:** Lệnh `adb devices` trả về danh sách trống (`List of devices attached` — không có điện thoại vật lý hoặc AVD nào đang kết nối tại thời điểm build).
- **Quy trình nghiệm thu nhanh (5–10 phút) cho giảng viên / người kiểm thử khi cài `../../pc-apk`:**

| # | Kịch bản kiểm thử trên máy thật | Kỳ vọng nghiệm thu | Trạng thái hiện tại |
|---|---|---|---|
| A1 | Cài trực tiếp `../../pc-apk` ở **chế độ máy bay** (không kết nối laptop, không nhập key) | Mở app thành công, bảng AAC 50 thẻ + giọng đọc Piper VI/EN + 22 tình huống + Bài học hôm nay chạy ngay ngoại tuyến. | **BLOCKED (Chờ máy thật)** |
| A2 | Nâng cấp đè từ `../../pc-apk` (`vc16`) lên `../../pc-apk` (`vc17`) | Cài đè thành công không báo xung đột chữ ký; hồ sơ, PIN, thẻ và lịch cũ còn nguyên. | **BLOCKED (Chờ máy thật)** |
| A3 | **BUG-001:** Mở Góc phụ huynh → nhập PIN → nhấn nút Đa nhiệm sang app khác 15 giây → quay lại EVE | Vẫn ở đúng tab phụ huynh, không bị đá về màn hình trẻ, không mất dữ liệu đang gõ. | **BLOCKED (Chờ máy thật)** |
| A4 | **BUG-002:** Góc phụ huynh → Kế hoạch học tập → Thẻ của bé → Thêm thẻ → nhập nhãn VI/EN → Chọn ảnh (Photo Picker) hoặc Chụp ảnh → quay lại EVE | Hiển thị ảnh đã chọn, giữ nguyên nhãn VI/EN & chủ đề, không thoát chế độ phụ huynh. Thử hủy chọn & chọn lại 2 lần không crash. | **BLOCKED (Chờ máy thật)** |
| A5 | **BUG-003:** Vào **Luyện nói** hoặc **Nói chuyện** → cấp quyền Micro → nói một câu tiếng Việt & tiếng Anh | Thu âm mượt qua Native `AudioRecord`, nhận dạng Vosk trả chữ đúng và phát giọng Piper rõ ràng. Thử từ chối vĩnh viễn quyền Micro → hiện nút mở Cài đặt Android. | **BLOCKED (Chờ máy thật)** |
| A6 | **BUG-008:** Vào Cài đặt → thử đủ 5 tốc độ đọc `0.5×, 0.75×, 1.0×, 1.25×, 1.5×` + bấm Nghe thử | Tốc độ thay đổi rõ rệt và cao độ giọng nói tự nhiên, không bị méo tiếng. | **BLOCKED (Chờ máy thật)** |
| A7 | **UI/UX & TalkBack:** Kiểm tra 3 tab phụ huynh, Bottom Nav di động, nút Xuất CSV, phóng to chữ hệ thống & bật TalkBack | Không tràn ngang, chạm thoải mái, không hiện thuật ngữ kỹ thuật ngoài mục Chẩn đoán kỹ thuật. | **BLOCKED (Chờ máy thật)** |
