# EVE

EVE giúp trẻ bày tỏ nhu cầu qua bảng thẻ AAC, luyện nói theo mẫu và trò chuyện bằng giọng nói. Phụ huynh quản lý hồ sơ, lịch học và học liệu trong khu vực bảo vệ bằng PIN.

## Phiên bản

Mã nguồn Android cấu hình **5.2.0 (versionCode 22)**, application ID **vn.eve.language**. Mobile Hybrid Release Candidate đã build và kiểm tra tại `android/app/build/outputs/mobile-apk/EVE.apk` (290,813,149 bytes; SHA-256 `FBE69C180E8C12C845647AC6237FE93BA2F17EE42B6E582D6F797381B5303AA8`). Publishable key của project hiện tại được xác thực qua Supabase Auth settings; APK chứa cấu hình Cloud cho frontend và Android/Python runtime. APK ký cùng fingerprint đầy đủ đã ghi nhận cho APK versionCode 21 (`9756ef9e59fb0ff51260e2c82159c8d2aa5ebbb4c7481582beca5028d7375ab1`). Tuy nhiên, APK versionCode 21 được ghi trước đây tại `dist-apk/EVE.apk` hiện không có trong worktree này; khả năng cập nhật được xác nhận theo signer fingerprint đã lưu, chưa so sánh/cài nâng cấp trực tiếp với file APK cũ.

## Sử dụng

1. Trên Android 7.0 trở lên, mở APK để cài hoặc cập nhật bằng cùng chữ ký. Khi cần bảo toàn dữ liệu, hãy cập nhật tại chỗ.
2. Tạo tài khoản EVE, xác minh email rồi đăng nhập. Nút **Tiếp tục mà không dùng tài khoản** mở bảng thẻ cho khách.
3. Chọn VIE hoặc EN. Chạm thẻ để ghép câu. Trong Luyện nói, nghe mẫu rồi nhấn micro để đối chiếu lời đọc với từ hoặc câu đích bằng STT.
4. Mở Góc phụ huynh bằng PIN để quản lý hồ sơ và học liệu. Tạo học liệu bằng AI cần tài khoản Cloud, kết nối mạng và hạn mức dịch vụ.

## Kiến trúc và nền tảng

Ứng dụng Android gồm giao diện React/TypeScript trong WebView, cầu nối Kotlin và Python nhúng qua Chaquopy. SQLite giữ dữ liệu trên thiết bị. Supabase Auth xác thực tài khoản. Database dùng RLS và các RPC để đồng bộ theo chủ sở hữu. VoiceBot kết hợp Vosk, bộ lọc an toàn, tuyến AI trực tuyến hoặc ngoại tuyến và Piper TTS. APK hỗ trợ arm64-v8a và x86_64.

PWA có bảng AAC và clip sau khi tải tài nguyên. Bản APK dành cho Android. URL GitHub Pages đã kiểm tra trả HTTP 404. Trải nghiệm Safari trên iPhone/iPad còn chờ nghiệm thu.

## Chạy dự án

Môi trường build Windows dùng Node.js, JDK 17, Gradle 8.14.4, SDK Android 36 và Build Tools 36.0.0. Cần các model Vosk, giọng Piper và AAR Sherpa-ONNX đã mô tả trong [tài liệu kỹ thuật](docs/Draft.md). Để chạy backend phát triển, dùng `py -m backend.server`. Frontend có thể chạy bằng `npm.cmd --prefix frontend run dev` sau khi cài dependency. Mobile Hybrid lấy `EVE_SUPABASE_URL` và `EVE_SUPABASE_PUBLISHABLE_KEY` từ process environment hoặc `frontend/.env.local` (file local, không commit); build script xác minh project/key, ánh xạ sang `VITE_SUPABASE_*`, truyền cấu hình cho Android/Python và dừng nếu thiếu hoặc không hợp lệ. Chạy `scripts/build_android.ps1` để build và kiểm tra APK Mobile; artifact chỉ được xuất tới `android/app/build/outputs/mobile-apk/EVE.apk` sau khi xác minh chữ ký tương thích. Target Offline riêng chỉ chạy rõ ràng bằng `scripts/build_android.ps1 -Offline` và luôn xuất vào `android/app/build/outputs/offline/EVE.apk`. Không đưa Service Role/Secret key hoặc AI provider key vào APK.

## Trạng thái nghiệm thu

Source hiện có callback xác minh email, yêu cầu đặt lại mật khẩu, đổi mật khẩu Cloud và kiểm tra recovery session. Các thay đổi này đã qua kiểm thử cục bộ nhưng **chưa có trong APK versionCode 22**; production email redirect, tài khoản thật và nghiệm thu trên điện thoại vẫn đang chờ.

Build preflight kiểm tra project/key qua Auth settings, cấu hình Cloud trong web bundle và DEX, application ID/version/SDK, ABI, signer SHA-256, ZIP alignment 16 KB và toàn bộ native ELF `PT_LOAD` alignment 16 KB. Quét APK không phát hiện Supabase Secret/Service Role, Gemini hoặc Groq key. Đây là **Release Candidate**: chưa kiểm thử trên thiết bị thật, đăng nhập/email confirmation, Cloud Sync/RLS production, Live AI hay phục hồi dữ liệu đầu cuối. Không deploy migration/function hoặc thay đổi Supabase production; migration 16 cần review trạng thái remote và backup trước vì xóa toàn bộ Specialist grants. APK versionCode 21 cũ không có tại đường dẫn đã ghi trong worktree hiện tại, nên chưa chạy cài nâng cấp trực tiếp. [Chi tiết kiến trúc và kiểm thử](docs/Draft.md) · [Lịch sử phiên bản](docs/version.md)
