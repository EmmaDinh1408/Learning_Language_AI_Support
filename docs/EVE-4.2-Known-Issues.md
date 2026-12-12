# EVE 4.2 — Các Vấn đề Đã biết & Hạn chế Minh bạch (Known Issues)

**Cập nhật:** 10/12/2026 · **Phiên bản:** `EVE 4.2` (`../pc-apk`, `versionCode 18`)

---

## 1. Hai Blocker mở từ môi trường (Không che giấu)

| Mã | Mức độ | Mô tả chính xác | Trạng thái | Cách xử lý |
|---|---|---|---|---|
| **BLK-01** | Cao | **Chưa nghiệm thu trên điện thoại Android vật lý.** `adb devices` trên máy build trả danh sách trống nên chưa đo thực tế trên thiết bị ARM64 (mic thật, Piper TTS câu dài, TalkBack, cài nâng cấp 4.1 → 4.2, đỉnh RAM 4 GB). | `BLOCKED` | Cài trực tiếp `../pc-apk` lên điện thoại Android và chạy 10 bước trong [EVE-4.2-Android-Acceptance.md](testing/EVE-4.2-Android-Acceptance.md). |
| **BLK-02** | Trung bình | **Chưa deploy live Edge Function `content-studio` lên Supabase.** Máy build chưa cài `supabase` CLI; probe trực tiếp `POST .../functions/v1/content-studio` trả HTTP `404`. | `BLOCKED` (live) / `PASS` (9/9 unit tests cục bộ) | Chạy `supabase functions deploy content-studio --use-api` từ máy có Supabase CLI & token. Trong lúc chờ, ứng dụng hoạt động bình thường với **Mẫu khởi đầu ngoại tuyến** gắn nhãn minh bạch `offline_starter_template` (không giả mạo Cloud AI). |

---

## 2. Hạn chế kỹ thuật đã biết & Kế hoạch theo dõi

1. **Tập benchmark 522 câu là dữ liệu tổng hợp (`synthetic`):** Dù đảm bảo quyền riêng tư tuyệt đối (0 dữ liệu trẻ thật) và chia `dev/val/test` chặt chẽ, các chỉ số Top-1 (`48.03%`) / Top-3 (`69.29%`) cần được kiểm chứng thêm qua thử nghiệm thực tế có đồng thuận với gia đình và chuyên gia ngôn ngữ trị liệu.
2. **Giọng đọc thẻ tùy chỉnh tiếng Anh ngoài bộ đóng gói:** 50 thẻ mặc định có clip WAV đóng gói sẵn cho cả Việt–Anh; với thẻ tùy chỉnh mới, tiếng Việt dùng Piper offline đi kèm APK, còn tiếng Anh phụ thuộc Piper EN đóng gói trên Android hoặc TTS trình duyệt khi chạy Web PC.
3. **APK Debug ký bằng Canonical Android Debug Keystore:** Để giữ khả năng nâng cấp liên tục không mất dữ liệu từ `EVE.apk` (`vc16`) → `EVE-4.1.apk` (`vc17`) → `EVE-4.2.apk` (`vc18`), APK hiện vẫn dùng chữ ký Debug chuẩn (`9756ef9e...`, v2+v3). Khi phát hành lên Google Play Store cần chuyển sang Release Keystore chính thức.
4. **Mục lịch sử số phiên bản `EVE.apk (5.1.4)` vs `EVE-4.1 / EVE-4.2`:** Tệp đối chiếu `../pc-apk` trước đây mang `versionName 5.1.4` (`versionCode 16`) từ nhánh thử nghiệm Cloud/Gemini, còn lộ trình học thuật chính thức nâng tiếp `versionCode 17` (`4.1`) và `versionCode 18` (`4.2`). Vì `versionCode` tăng nghiêm ngặt (`16 → 17 → 18`) và cùng chữ ký `9756ef9e...`, Android cho phép cài đè nâng cấp trực tiếp an toàn.
