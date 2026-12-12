# EVE 4.2.2 — Known Issues, Environment Blockers & On-Device Verification Checklist

**Cập nhật lần cuối:** 2026-12-10  
**Phiên bản mới nhất:** EVE 4.2.2 (`versionCode 20`, `android/app/build/outputs/eve/EVE-4.2.2.apk`)  
**SHA-256:** `E2A962935DDB14D8EB2977884D8DBDC234158B5C7067099E127BF8F7C3E2F1DF`

---

## 1. Hạn chế môi trường hiện tại (Honest Environment Blockers)

| Mã | Mức độ | Mô tả thực tế | Ảnh hưởng | Cách khắc phục |
|---|---|---|---|---|
| **`BLK-01`** | **BLOCKED (Environment)** | Không có điện thoại Android vật lý hoặc AVD đang kết nối với máy build (`adb devices -l` trả danh sách trống ngày 10/12/2026). | Chưa thể tự động đo độ trễ chạm-phát thực địa (`T5 - T0`), nghe loa thật, kiểm thử TalkBack, thu âm Micro phần cứng hoặc thao tác khởi động lại app trên điện thoại thật. | Chủ dự án cài trực tiếp **`android/app/build/outputs/eve/EVE-4.2.2.apk`** lên điện thoại Android và kiểm tra theo Checklist mục 3 bên dưới. |
| **`BLK-02`** | **BLOCKED (Environment)** | Máy Windows hiện tại chưa cài `supabase` CLI (`supabase CLI in PATH: False`) và không có `SUPABASE_ACCESS_TOKEN`. Dò HTTP trực tiếp tới `https://dkxnhbzbyrthrlczbgii.supabase.co/functions/v1/` cho thấy **`content-studio` đang trả HTTP `404 NOT_FOUND`** (chưa deploy), còn `voice-companion` và `adult-ai-demo` trả `401`. | Chưa thể chạy lệnh deploy trực tiếp 3 Edge Functions bản 4.2.2 (tương thích 7 Secrets) và migration `20261210070000_remove_specialist_mode.sql` lên dự án Supabase remote. Toàn bộ **22/22** kiểm thử hợp đồng Edge cục bộ (`node --test`) đã PASS. | Trên máy có `npx supabase` và tài khoản quản trị dự án, chạy:<br>`npx supabase login`<br>`npx supabase link --project-ref dkxnhbzbyrthrlczbgii`<br>`npx supabase db push`<br>`npx supabase functions deploy content-studio voice-companion adult-ai-demo --project-ref dkxnhbzbyrthrlczbgii --use-api` |

---

## 2. Lưu ý kỹ thuật đã biết (Non-Blocking)

1. **Cảnh báo kích thước chunk Vite (`index-Bnj9F7Qi.js` ~595 kB, `cardVision-BdjzQ9iz.js` ~518 kB):** Đây là gói đóng gói 100% cục bộ trong `assets/web/` cho Android WebView (`127.0.0.1`), không tải qua mạng di động nên không ảnh hưởng tốc độ mở APK. Chunk `SpecialistPortal` đã được gỡ hoàn toàn.
2. **Cảnh báo Gradle deprecation (cho Gradle 9.0):** Dự án sử dụng Gradle `8.14.4` ổn định với Chaquopy và AGP hiện tại; không nâng lên Gradle 9.0 ở bản sửa lỗi này.
3. **Quyền riêng tư giọng nói trẻ em (Bất biến):** Toàn bộ STT (Vosk) và TTS (Piper) chạy cục bộ trên thiết bị. `0 byte` giọng nói gốc của trẻ được gửi tới nhà cung cấp AI bên ngoài. Đồng bộ hội thoại về tài khoản Supabase riêng (có RLS theo `owner_id`) mặc định tắt và chỉ kích hoạt khi phụ huynh chủ động bật sau PIN.
4. **Kiểm tra PGlite (`scripts/check_supabase_rls.mjs`):** Script yêu cầu truyền thư mục cài sẵn `@electric-sql/pglite` làm đối số dòng lệnh (`node scripts/check_supabase_rls.mjs <pglite-dir>`).

---

## 3. Checklist nghiệm thu nhanh trên điện thoại thật (sau khi cài `EVE-4.2.2.apk`)

- [ ] **Cài đặt & Nâng cấp không mất dữ liệu:** Cài `android/app/build/outputs/eve/EVE-4.2.2.apk` (`vc20`, `4.2.2`) đè lên `EVE-4.2.1.apk` (`vc19`) hoặc cài sạch; xác nhận giữ nguyên hồ sơ, thẻ ảnh, lịch và tiến độ cũ.
- [ ] **Âm thanh lần chạm đầu (Milestone A & B):** Bật Chế độ máy bay → mở app → chạm ngay tab **Bài học hôm nay**, **Luyện nói**, và cụm **Giao tiếp thiết yếu** (`Giúp con`, `Con muốn uống nước`) → xác nhận phát tiếng rõ ràng ngay lần chạm đầu (không im lặng).
- [ ] **Trò chuyện & Tri thức sản phẩm (Milestone D):** Hỏi *"Ứng dụng này tên gì?"* → xác nhận EVE trả lời đúng về **EVE — Cùng con cất lời** (nhãn `product_knowledge`), thử nút **Nghe lại** và **Dừng**; thử hỏi câu không rõ ý xác nhận phản hồi trung tính không chèn gợi ý ngẫu nhiên.
- [ ] **Luyện nói `Từ vựng` vs `Mẫu câu` & Lưu tiến độ (Milestone F & G):** Mở **Luyện nói** → chuyển giữa **`Từ vựng`** và **`Mẫu câu`** → ghép thử 1 mẫu câu (nghe lại/dừng) → chuyển sang tab khác hoặc tắt hẳn app mở lại → xác nhận vẫn nhớ đúng vị trí đang học dở.
- [ ] **Content Studio Offline 15 chủ đề & Cloud Health (Milestone C/C+/E/H):** Vào **Góc phụ huynh → Trợ lý tạo nội dung**:
  - Xem thanh **Trạng thái Cloud AI** & bấm **Kiểm tra kết nối Cloud AI**; thử **Đăng nhập Cloud trực tiếp** ngay trong màn hình này (không còn thông báo ngõ cụt).
  - Sinh ngoại tuyến chủ đề **"Động vật"** (`20 thẻ`) → xác nhận ra đúng 20 con vật thật, **0** thẻ ghép máy rác; thử chủ đề ngoài 15 chủ đề (ví dụ `"Vật lý lượng tử"`) → xác nhận từ chối trung thực kèm gợi ý chủ đề.
- [ ] **Gỡ bỏ hoàn toàn Chế độ Chuyên gia (Milestone I):** Xác nhận Góc phụ huynh chỉ còn **3 tab chính** và toàn hệ thống chỉ còn **2 vai trò Trẻ em & Phụ huynh** (không còn mục Chuyên gia hay Đề xuất chuyên gia).
