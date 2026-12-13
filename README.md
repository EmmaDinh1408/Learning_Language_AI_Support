# EVE

EVE giúp trẻ bày tỏ nhu cầu qua bảng thẻ AAC, luyện nói theo mẫu và trò chuyện bằng giọng nói. Phụ huynh quản lý hồ sơ, lịch học và học liệu trong khu vực bảo vệ bằng PIN.

## Phiên bản

**EVE 5.2.0 (versionCode 25)** là Mobile Hybrid **Release Candidate** (chưa phải bản ổn định, chưa xác minh Gemini live, chưa nghiệm thu máy thật) cho Android, application ID `vn.eve.language`. APK tại `android/app/build/outputs/mobile-apk/EVE.apk`, 290.822.180 byte, SHA-256 `18A8D87255EAC231B179B102C6ACBB8F68FC58F22FCA66C6FCF33849957EE0A2`. Build từ commit `ef85af1` (cộng thay đổi versionCode) lúc 08:55 ngày 13/12/2026 (UTC+7). Cùng chứng thư với RC 22 đến RC 24 (SHA-256 `9756ef9e…7375ab1`), cập nhật tại chỗ được. Bản RC 24 (SHA-256 `7A5DE085…2835`) được sao lưu ngoài repository trước khi build.

Người dùng đã ghi nhận lỗi giọng nói khi thử RC25 trên OPPO. Hồ sơ tái hiện và phạm vi kiểm thử nằm trong [Draft](docs/Draft.md#rc25--điều-tra-lỗi-giọng-nói-trên-oppo--13122026).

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

RC 24 giữ các sửa đổi Auth về xác minh và gửi lại email, quên, đặt lại và đổi mật khẩu, cùng đường phát Piper cho thẻ và câu AAC của khách. Nghiệm thu tính năng trên RC 23 ở AVD xác nhận cài đè từ 4.2.2 giữ dữ liệu tổng hợp, phát đủ 167 thẻ ở mỗi ngôn ngữ trong chế độ máy bay, phát cả câu và phát lại. Bốn ca thu âm native ở hai mục luyện nói đạt trong phạm vi phản hồi im lặng. RC 24 đã qua kiểm tra đóng gói và tương thích chữ ký, còn chờ cài đặt trên OPPO.

Kiểm tra APK xác nhận Supabase Hybrid trong web bundle và DEX, metadata, ABI, chữ ký, ZIP alignment, 126 ELF tương thích 16 KB và không phát hiện các mẫu khóa riêng đã quét. Tài khoản tổng hợp đăng nhập production từ APK và API đồng bộ báo thành công. Supabase đã có callback Android trong Redirect URLs. Site URL vẫn là localhost cho luồng không chỉ định đích, và SMTP mặc định cần được thay để đăng ký bằng email ngoài nhóm dự án. Email đầu cuối, khôi phục Cloud sau cài lại, Live Gemini, phát âm và micro trên OPPO còn chờ nghiệm thu. Migration 20261210070000 tiếp tục chờ đánh giá dữ liệu và tương thích.

Kiểm toán AI ngày 13/12/2026 (Claude Code): ma trận 18 tính năng AI trong [docs/Draft.md](docs/Draft.md). Chưa có lượt Gemini thật nào được xác minh. Điều khoản Gemini API (hiệu lực 23/03/2026) cấm dùng dịch vụ trong ứng dụng hướng tới người dưới 18 tuổi, nên Gemini live cho VoiceBot trẻ em được ghi BLOCKED chờ quyết định của chủ dự án. Mã nguồn sau APK 24 đã sửa nhãn trạng thái VoiceBot và chưa đóng gói APK mới. [Chi tiết kiến trúc và kiểm thử](docs/Draft.md) · [Lịch sử phiên bản](docs/version.md)

Kiểm toán TTS sau RC24 tìm thấy mismatch inference parameters riêng cho Piper VIE và đã căn chỉnh theo model config; nguyên nhân âm “th” và mức cải thiện vẫn **chưa được người nghe xác minh**. 77 WAV mẫu before/after để nghe nằm tại [docs/testing/vietnamese-tts/](docs/testing/vietnamese-tts/) (`HUMAN_LISTENING_PENDING`). Full AAC playback trên AVD bị chặn bởi account safety guard; RC24 chính thức không đổi. Xem [audit TTS/AAC và learning parity](docs/Draft.md#eve-vietnamese-tts-aac-learning-parity).
