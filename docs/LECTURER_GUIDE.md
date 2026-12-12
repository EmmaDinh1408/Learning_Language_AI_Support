# EVE 5.1 — Hướng Dẫn Nghiệm Thu Cho Giảng Viên (Độc Lập Không Cần Laptop)

Giảng viên có thể kiểm tra EVE trực tiếp trên điện thoại cá nhân mà **không cần cài Python, Node.js, Android Studio, Xcode hay kết nối cáp với máy phát triển**.

## 1. Chọn đúng phiên bản theo điện thoại của bạn

| Điện thoại | Cách sử dụng | Trạng thái |
|---|---|---|
| **Android (OPPO Reno14 F 5G, Samsung, Xiaomi/Redmi/POCO, Vivo, Realme, Honor, OnePlus, Pixel, Huawei EMUI hỗ trợ APK)** | Cài file duy nhất `pc-apk/EVE.apk` (bản **5.1.4**, `versionCode 16`, `288.913.394` byte). Hỗ trợ Android 7.0+ (`minSdk 24`), `arm64-v8a` & `x86_64`. | **PASS Emulator** (`adb install` & `install -r` & cold start `3979 ms`); **chờ cài thử trên máy thật**. |
| **iPhone / iPad (iOS / Safari)** | **Không cài được file `.apk`.** Mở đường link **HTTPS** của EVE Web App/PWA trên Safari → chọn **Chia sẻ** → **Thêm vào Màn hình chính**. | Build PWA sẵn sàng; cần link HTTPS đã deploy ([PWA_DEPLOYMENT.md](PWA_DEPLOYMENT.md)). |
| **Huawei HarmonyOS NEXT** (không hỗ trợ APK) | Mở bằng trình duyệt trên máy qua link **HTTPS** của EVE Web App/PWA. | Dùng bản Web/PWA theo trình duyệt. |

## 2. Đăng ký tài khoản thống nhất (Không cần cấp quyền thủ công)

- EVE sử dụng **một hệ thống tài khoản thống nhất**. Giảng viên hoặc người kiểm thử có thể tự chọn **Đăng ký** ngay trên ứng dụng bằng email cá nhân và mật khẩu bất kỳ để sử dụng toàn bộ chức năng (**VoiceBot 3+, Gemini Online AI, Offline AI, AAC 50 thẻ, Góc phụ huynh, PIN, Cloud Sync**) mà **không cần tài khoản demo định sẵn, mã kích hoạt hay cấp quyền thủ công**.

## 3. Hướng dẫn cài đặt & bảo toàn dữ liệu trên Android (`EVE.apk`)

1. **Chuyển file APK an toàn:** Chép `pc-apk/EVE.apk` qua cáp USB hoặc tải từ Google Drive. Kiểm tra dung lượng file trên điện thoại phải đúng **`288.913.394` byte** (`~275,5 MB`) — tránh gửi qua Zalo/Messenger ở chế độ thường vì file dung lượng lớn dễ bị lỗi giữa chừng gây báo lỗi phân tích cú pháp gói.
2. **Cài đặt:** Chạm mở `EVE.apk`, cấp quyền cài ứng dụng từ nguồn này nếu hệ điều hành hỏi (ColorOS / MIUI / One UI). Nếu trên máy đã cài bản EVE 4.0 / 5.0 / 5.1 debug trước đó, có thể **cài đè trực tiếp** để giữ nguyên dữ liệu cục bộ (cùng `applicationId` và chữ ký `Android Debug`).
   - *Lưu ý nếu từng cài bản ký khác:* Vui lòng bật đồng bộ Cloud trước khi gỡ bản cũ để bảo toàn dữ liệu trên Supabase.

## 4. Kịch bản nghiệm thu tính năng chính

1. **Cấp quyền & VoiceBot 3+:** Mở ứng dụng EVE → đăng ký/đăng nhập tài khoản → cấp quyền **Microphone** khi được hỏi. Trên màn hình **Nói chuyện với EVE**, xác nhận:
   - Giao diện tối giản nút lớn cho trẻ **không có khung nhập chữ hay bong bóng chatbot**.
   - Chạm **Bắt đầu nói** → nói tiếng Việt tự nhiên (hoặc thử câu ngắn, ví dụ *"Con chào cô"*, *"Con muốn uống nước"*) → chạm **Gửi câu nói** và nghe phản hồi giọng nói **Piper TTS**.
   - Thử các tình huống an toàn (ví dụ *"Con bị đau"*, *"Con muốn chơi với lửa"*) để kiểm tra Child Safety Engine phản hồi an toàn ngay tại máy.
2. **AAC 50 thẻ:** Chạm nút **Dùng thẻ AAC** hoặc mở bảng chính để ghép câu và nghe phát giọng nói Việt–Anh.
3. **Góc phụ huynh (PIN) & Gemini trực tuyến:** Vào **Góc phụ huynh**, thiết lập/nhập PIN để xem bản ghi chữ, chỉnh nhóm tuổi (`3-5`, `6-8`, `9-12`, `13-17`), bật **AI trực tuyến** (hiển thị nhãn `AI trực tuyến — Gemini 3.5 Flash Lite` / `Gemini 3.1 Flash Lite` khi trực tuyến và tự chuyển về `AI ngoại tuyến` nếu mất mạng/lỗi) và thử nút **Thu hồi quyền Cloud AI**. *(Lưu ý: dùng dữ liệu kiểm thử tổng hợp, không nhập thông tin thật của trẻ em).*
4. **Kiểm tra ngoại tuyến & đồng bộ Cloud:** Tắt Wi-Fi và dữ liệu di động để xác nhận VoiceBot + AAC hoạt động độc lập 100% không cần mạng và không cần laptop; bật lại mạng, đăng xuất rồi đăng nhập lại hoặc mở trên thiết bị thứ hai để kiểm tra khôi phục & đồng bộ dữ liệu, đồng thời tạo tài khoản thứ hai để xác nhận tách biệt dữ liệu.
