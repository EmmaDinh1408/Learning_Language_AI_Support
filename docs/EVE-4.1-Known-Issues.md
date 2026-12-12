# EVE 4.1 — Các Vấn đề Đã biết & Hạn chế Môi trường (Known Issues & Blockers)

- **Phiên bản:** EVE 4.1 (`versionCode 17`, `versionName 4.1`, `../pc-apk`)
- **Ngày cập nhật:** 2026-12-10

---

## 1. Hạn chế Môi trường Kiểm thử (Blockers — Đã ghi nhận trung thực)

| Mã | Hạng mục | Trạng thái | Nguyên nhân & Cách mở khóa |
|---|---|---|---|
| **BLK-01** | Nghiệm thu trực tiếp trên điện thoại Android vật lý (BUG-001 đa nhiệm, BUG-002 Photo Picker/Camera, BUG-003 Micro `AudioRecord` thật, BUG-008 nghe 5 tốc độ đọc, TalkBack) | **BLOCKED** | Không có thiết bị Android vật lý hoặc AVD kết nối tới máy build (`adb devices` trống). Toàn bộ mã nguồn Android/Frontend/Backend đã biên dịch, đóng gói và kiểm thử tự động thành công (**90/90 tests PASS**, `apksigner`/`zipalign`/`aapt2` PASS). Chỉ cần cài `../pc-apk` lên điện thoại Android thật để hoàn tất bảng kiểm trong [EVE-4.1-Android-Acceptance.md](testing/EVE-4.1-Android-Acceptance.md). |
| **BLK-02** | Triển khai live Supabase Edge Function `content-studio` | **BLOCKED** | Máy build Windows hiện không cài `supabase` CLI và không lưu `SUPABASE_ACCESS_TOKEN` cục bộ. Toàn bộ mã nguồn Edge Function (`supabase/functions/content-studio/handler.mjs`, `index.ts`) và unit tests (`7/7 PASS`) đã hoàn tất; cần chạy `supabase functions deploy content-studio --no-verify-jwt` trên máy có quyền quản trị dự án Supabase. Trong lúc chưa deploy, AI Content Studio hoạt động trung thực bằng chế độ **Mẫu khởi đầu ngoại tuyến** (`offline_starter_template`). |

---

## 2. Giới hạn Kỹ thuật Đã biết & Thiết kế Có chủ đích

1. **Khóa ký Debug Canonical (`Android Debug`, SHA-256 `9756ef9e...`):**
   - `../pc-apk` cố ý tiếp tục ký bằng keystore canonical của repo để bảo đảm nâng cấp đè từ `../pc-apk` (`vc16`) giữ nguyên 100% dữ liệu SQLite của người dùng. Trước khi phát hành lên Google Play Store cần chuyển sang Release Keystore riêng.
2. **Bảo toàn bản nháp khi hệ điều hành hủy tiến trình Android (Process Death):**
   - Bản nháp form Thêm thẻ (`CardEditor`) và vị trí tab Góc phụ huynh được lưu trong `sessionStorage` theo `profileId` giúp bảo toàn khi đa nhiệm, mở Photo Picker/Camera hoặc tạm hết hạn PIN. Nếu hệ điều hành Android chủ động hủy hoàn toàn tiến trình WebView trong thời gian quá dài ở nền, Android có thể dọn `sessionStorage` của WebView; khi mở lại app, quyền PIN sẽ tự động khóa an toàn (không tự khôi phục quyền quản trị đã hết hạn).
3. **Nén ảnh thẻ lớn khi giữ nháp:**
   - Ảnh lớn từ Camera/Photo Picker được tự động cắt vuông và nén JPEG trước khi lưu vào SQLite và bản nháp nhằm tránh tràn bộ nhớ WebView trên điện thoại RAM 4 GB.
4. **Cắt tốc độ phát cho clip AAC đóng gói sẵn:**
   - Khi chọn tốc độ đọc khác `1.0×` (`0.5×, 0.75×, 1.25×, 1.5×`), `deviceAudio.ts` ưu tiên phần tử `<audio>` với `preservesPitch = true` để tránh méo cao độ giọng nói thay vì `AudioBufferSourceNode.playbackRate` thuần túy.
5. **Khôi phục đồng bộ Cloud với bản ghi mở rộng EVE 4.1:**
   - Các bảng mở rộng EVE 4.1 (`topics`, `unified_plan`, `kg_*`, `daily_lessons`, `scenarios_v41`, `ai_content_jobs`) hiện lưu trữ ổn định và cách ly hoàn toàn theo `profileId` trong SQLite cục bộ trên thiết bị; luồng đồng bộ Cloud hiện tại tiếp tục đồng bộ hồ sơ, thẻ, lịch cơ bản, review và lịch sử trò chuyện đã bật đồng bộ mà không gây xung đột với schema 4.1.
