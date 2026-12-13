# EVE — Version 1

Ngày đối chiếu 29/11/2026. Mốc này dựa trên các tệp trong thư mục làm việc hiện tại, kể cả thay đổi chưa commit. Tài liệu đối chiếu là `EVE_Bao_cao_BTL_Hoan_chinh.docx`. Mã FR, UC và NFR bên dưới theo bản Word. Chương 7 của báo cáo ghi nhận kết quả prototype trình duyệt và để ngỏ nghiệm thu Android trên APK.

## EVE 5.2.0 · Mobile Hybrid Release Candidate · versionCode 26

- Build ngày 13/12/2026 09:32 (UTC+7) từ `71df7aa`. APK `android/app/build/outputs/mobile-apk/EVE.apk`, 290.822.276 byte, SHA-256 `7034220A0209E650B5618094614CFD3AE30A5D562E47F40CA7EBBFA282F5F088`.
- `vn.eve.language`, versionCode 26, minSdk 24, targetSdk 35, ABI arm64-v8a và x86_64. Chữ ký v2/v3 hợp lệ, SHA-256 chứng thư `9756ef9e59fb0ff51260e2c82159c8d2aa5ebbb4c7481582beca5028d7375ab1`, cùng chứng thư RC22–25. Đã sao lưu và đối chiếu hash RC25.
- PASS ZIP integrity, ZIP 16 KB, ELF 16 KB (150 thư viện, gồm archive Chaquopy) và quét mẫu khóa trong runtime (39 mục). Đối chiếu 747 mục asset Vosk/Piper/AAC trùng byte với RC25. Cấu hình Cloud Hybrid đạt kiểm tra đóng gói. DEX có bridge thu âm ba đối số và `requestId`.
- Hai bản sửa runtime là phân tách sự kiện của từng bản ghi micro và trạng thái Cloud của từng lượt VoiceBot. Trên AVD RC26, cài đè RC25 thành công; 167/167 thẻ mỗi ngôn ngữ, phát câu và replay đạt. STT VIE tổng hợp còn sai số. Sau khi cấp quyền tạm trên AVD, micro bài học đạt 4/4 ca bắt đầu/dừng và phản hồi im lặng. Edge local 22/22. Nghiệm thu OPPO, nghe chất lượng tiếng Việt và Gemini live vẫn đang mở.

## Theo dõi sau RC26 · Engine giọng Việt

Đã xác minh desktop và Android dùng hai graph Piper khác hash và bảng token khác phạm vi. Đang phân tích WAV đối chứng. APK phân phối vẫn là RC26.

## EVE 5.2.0 · Mobile Hybrid Release Candidate · versionCode 25

- Build ngày 13/12/2026 08:55 (UTC+7) từ commit `ef85af1` bằng `scripts/build_android.ps1` (Hybrid). Đường dẫn: `android/app/build/outputs/mobile-apk/EVE.apk`. 290.822.180 byte, SHA-256 `18A8D87255EAC231B179B102C6ACBB8F68FC58F22FCA66C6FCF33849957EE0A2`. `vn.eve.language`, versionName 5.2.0, versionCode 25, minSdk 24, targetSdk 35, ABI arm64-v8a và x86_64.
- Kiểm tra độc lập: apksigner v2/v3 hợp lệ, một signer SHA-256 `9756ef9e…7375ab1` (trùng RC 24), `zipalign -c -P 16` đạt, `aapt` badging đúng. Quét bundle web: 0 mẫu GroqCloud, 0 khóa (`AIza`, `sb_secret_`, `gsk_`), 0 mẫu mock AI. Có nhãn "AI ngoại tuyến" mới.
- So với RC 24: chỉ khác `assets/chaquopy/app.imy` (Python `child_safety`), ba gói web đã băm lại (`index`, `CloudParent`, `cardVision`) và `classes3.dex` (cấu hình Piper VIE của Copilot, commit `a2e72fb`). Các asset âm thanh, model và thư viện native còn lại giống RC 24 về kích thước (1002 tệp).
- Nội dung mới: nhãn VoiceBot Offline trung thực kèm lý do, nhãn "Gemini" thay "GroqCloud", bộ lọc lịch sử client khớp `isInputSafe` của Edge (tránh rơi Offline im lặng sau lượt nhạy cảm), tham số Piper VIE + NFC của Copilot.
- **Chưa xác minh:** Gemini live (POLICY_BLOCKED theo điều khoản dưới 18, và chưa có phiên Cloud đã xác minh), cài thử và chạy trên OPPO, nghe chất lượng tiếng Việt (HUMAN_LISTENING_PENDING), laptop tắt. Không tuyên bố "Full AI Verified".
- Kiểm thử trước build: Python 126/126, Edge 22/22, TypeScript và Vite build đạt.

## Theo dõi sau RC25 · Voice Pipeline

Đã xác nhận tham số Piper VIE và NFC từ DEX RC25; WAV AAC đóng gói giữ nguyên từ RC24. Bộ kiểm thử tổng hợp tái hiện lỗi Vosk bỏ từ. Đã sửa tranh chấp sự kiện ghi âm và trạng thái Cloud giữa các lượt. Độ rõ tiếng Việt và đường thu trên OPPO vẫn cần nghiệm thu. Xem [Draft](Draft.md#rc25--điều-tra-lỗi-giọng-nói-trên-oppo--13122026).

## EVE 5.2.0 · Vietnamese TTS/AAC và learning parity · đã đóng gói trong RC 25

- Android VIE trước đây không truyền inference parameters của Piper config; đã căn chỉnh noise scale `0.5`, noise width `0.333`, length scale `1.0` riêng cho VIE và chuẩn hóa đầu vào NFC. Đây là mismatch cấu hình đã sửa, chưa phải bằng chứng âm “th” đã hết hoặc chất lượng phát âm đạt.
- 77 WAV nghiệm thu (12 baseline, 65 sau thay đổi) trong `docs/testing/vietnamese-tts/`; định dạng kỹ thuật PASS, mọi nghe kiểm chứng **HUMAN_LISTENING_PENDING**. Full AAC playback hiện tại **BLOCKED** bởi account guard; không xóa dữ liệu hay đổi tài khoản AVD.
- 71 Python tests, TypeScript/Vite, Kotlin compile và debug APK build PASS. Static clip audit 50/50 default IDs mỗi ngôn ngữ; không tuyên bố đã playback toàn bộ catalog hoặc nghiệm thu phát âm.
- Không có hồi quy học tập được tái hiện trong automated tests; UI learning flows, microphone vật lý, Vosk với giọng thật và OPPO **NOT TESTED/BLOCKED**. Chi tiết ma trận, sample hashes và handover: [Vietnamese TTS/AAC audit](Draft.md#eve-vietnamese-tts-aac-learning-parity).
- APK chính thức RC24 giữ nguyên SHA-256 `7A5DE085F307ED082E6099752A5C78650AF962D0155F869ADC6A189D82DD2835`; APK debug nội bộ được giữ ngoài repository. Không đổi versionCode. Commit code/assets: `a2e72fb` (local); commit tài liệu theo sau.

## EVE 5.2.0 · Kiểm toán AI sau RC 24 · đã đóng gói trong RC 25

Ngày 13/12/2026, Claude Code tiếp quản từ commit `0bf6d7d`. APK 24 được sao lưu rồi thay bằng RC 25 (xem mục versionCode 25 bên trên).

- Sửa nhãn VoiceBot trẻ em: mọi câu trả lời Offline đều có nhãn "AI ngoại tuyến", kèm lý do khi Online bị bỏ qua. Trước đó nhãn của câu trả lời `local` để trống.
- Đổi nhãn "GroqCloud" thành "Gemini" ở trạng thái AI trẻ em. Sửa `.env.example` theo bộ secret `EVE_AI_*` thực tế.
- Ma trận 18 tính năng AI và kết quả anti-mock có trong `docs/Draft.md`. Quét bundle, tài sản APK sinh ra và mã nguồn không thấy dữ liệu AI giả hay khóa nhà cung cấp.
- Gemini live vẫn BLOCKED: điều khoản Gemini API cấm ứng dụng hướng tới người dưới 18 tuổi, và Free Tier dùng nội dung để cải tiến sản phẩm. Consent ledger còn ghi nhà cung cấp `groq`. Cả hai chờ quyết định của chủ dự án trước khi đổi production.
- Sửa thêm lỗi parity: bộ lọc lịch sử client `sanitize_history` không loại chủ đề người lớn, nỗi sợ, "không muốn nói nữa" như Edge, gây 422 và rơi Offline ở các lượt sau. Commit `ef85af1`.
- Kiểm thử: Python 126/126, Edge Function 22/22, TypeScript và Vite build đạt.

## EVE 5.2.0 · Mobile Hybrid Release Candidate · versionCode 24

Build 12/12/2026 lúc 23:48:27.636 (UTC+7). APK `android/app/build/outputs/mobile-apk/EVE.apk`, 290.821.643 byte, SHA-256 `7A5DE085F307ED082E6099752A5C78650AF962D0155F869ADC6A189D82DD2835`.

- Build mới từ checkpoint `1d9b31e`. Thay đổi mã chỉ nâng versionCode từ 23 lên 24 và cập nhật kiểm tra versionCode tương ứng trong pipeline. VersionName vẫn là 5.2.0.
- Vite production build và Gradle `:app:assembleDebug` tạo APK mới. Đối chiếu toàn bộ 197 tệp web runtime, ZIP CRC, zipalign 16 KB, 126 ELF và 859 mục quét mẫu khóa riêng đều đạt. Cấu hình Supabase Hybrid, runtime Chaquopy, Vosk/Piper VIE/EN và tài nguyên âm thanh AAC có trong gói.
- Application ID, chứng thư và chữ ký v2/v3 tương thích với APK 22 và 23 đã đối chiếu. Bản 23 được sao lưu trước build. Cài đè trên OPPO còn chờ kiểm thử.

## EVE 5.2.0 · Mobile Hybrid Release Candidate · versionCode 23

Ngày 12/12/2026. APK Android ký bằng chứng thư của EVE tại `android/app/build/outputs/mobile-apk/EVE.apk`. Dung lượng 290.821.650 byte. SHA-256 `C36D295BA2221AAAA6E86B767CC7DA2EBD5F4A03F77CB535C001504B8B813BC6`.

- Đưa luồng xác minh email, gửi lại email, quên, đặt lại và đổi mật khẩu từ checkpoint Auth vào APK. Mở callback `vn.eve.language://auth/callback`.
- Khôi phục đường phát Piper cho thẻ AAC và câu của khách trên Android. Giữ thứ tự thẻ, ưu tiên phát câu, kiểm tra clip, hủy theo hồ sơ và sửa tranh chấp khóa khi đổi giọng.
- Python 122/122, Auth 23/23 ở baseline, Edge 22/22, PGlite 16 migration, kiểm thử audio, TypeScript và Vite đạt. AVD giữ dữ liệu mẫu khi cài đè 4.2.2 (20). Playback ngoại tuyến đạt 167/167 thẻ mỗi ngôn ngữ, phát cả câu và phát lại. Micro native đạt bốn ca ghi âm và xử lý im lặng.
- Supabase Hybrid có trong gói. APK đăng nhập được bằng tài khoản tổng hợp đã xác minh và Cloud Sync báo `synced`. Production có Site URL localhost và allowlist redirect rỗng. Email thật, đồng bộ hai thiết bị, khôi phục sau cài lại, Live Gemini và nghiệm thu OPPO còn chờ. Không có migration hoặc deployment mới.

### Theo dõi Auth sau khi cập nhật Dashboard

Production đã xác minh `vn.eve.language://auth/callback` có trong Redirect URLs. Supabase chấp nhận một yêu cầu khôi phục mật khẩu cho tài khoản thử với callback này (HTTP 200). APK 23 xử lý đúng deep link hết hạn giả lập trên AVD. Bộ Auth 24/24 có ca mới xác minh signup, resend và recover gửi cùng callback. Luồng đọc thư rồi đặt lại và đổi mật khẩu thật còn chờ. Site URL vẫn là localhost và SMTP mặc định giới hạn người nhận. Các thay đổi trong đợt theo dõi chỉ thêm kiểm thử và tài liệu. APK 23 là bản Mobile Hybrid tại thời điểm checkpoint này.

## Checkpoint bổ sung EVE 5.2.0 — 2026-12-12

- Source mobile auth hiện chuyển redirect xác minh/resend/recovery sang `vn.eve.language://auth/callback`; backend xác minh callback session, bảo vệ reset bằng recovery session và đồng bộ verifier offline sau đổi/đặt lại mật khẩu. Forgot/reset/change password có chuỗi VIE/EN.
- `py -3 -m unittest backend.test_server`: 23/23 PASS; `py -3 -m unittest discover`: 121/121 PASS. `npm run build` và `npx tsc --noEmit -p tsconfig.json` trong `frontend`: PASS (Vite cảnh báo bundle lớn hơn 500 kB). Đây là local/unit evidence; không xác minh Supabase production/email thật.
- Feature parity với EVE 4.2.2 chưa hoàn tất: Git không có tag hoặc branch 4.2.2 trong repository hiện tại; tài liệu lịch sử có checkpoint nhưng source-level matrix cần thêm bằng chứng. AAC playback thực tế chưa kiểm thử.
- Mobile Hybrid APK tại đường dẫn chính thức vẫn là version 5.2.0/code 22, chưa build lại; thay đổi source chưa có trong APK. Email redirect allowlist/template, Cloud Sync và nghiệm thu thiết bị thật: **BLOCKED / NOT TESTED**.

## 1. Các nội dung đã hiện thực và cải tiến trong Version 1

1. **Bảng AAC Việt–Anh (FR-01).** Có 12 thẻ mặc định thuộc 4 chủ đề, biểu tượng và màu theo loại từ. Trẻ chọn tối đa 5 thẻ theo thứ tự, bỏ thẻ cuối, nghe từng thẻ và phát cả câu khi bật âm thanh. Nút phát bị vô hiệu khi câu rỗng. [Giao diện AAC](../frontend/src/App.tsx#L372) · [Bộ thẻ mặc định](../backend/server.py#L49)
2. **Danh mục AAC có lời gợi ý.** Khi chạm “Ăn, uống”, EVE đọc “Con muốn ăn hay uống gì?”. Các nhóm nhu cầu, cảm xúc và hành động cũng có lời gợi ý Việt–Anh. Đây là bổ sung cho thao tác lọc theo chủ đề trong báo cáo. [Lời gợi ý và thao tác danh mục](../frontend/src/App.tsx#L390)
3. **Pipeline đọc chữ đã thành mã chạy (FR-01, FR-08).** Tiếng Việt dùng Piper qua API cục bộ để đọc văn bản, kể cả nhãn tùy chỉnh, câu ghép và lời EVE. Có phương án chuyển chữ thành âm bằng WebAssembly khi thiếu thành phần gốc. Tiếng Anh lấy giọng từ trình duyệt hoặc thiết bị. [TTS backend](../model/speech_synthesis.py) · [Phát âm trên web](../frontend/src/speech.ts)
4. **Micro và nhận dạng cục bộ (một phần FR-02).** Chạm micro để thu, chạm lần nữa để gửi hoặc tự kết thúc sau tối đa 8 giây. Web tạo WAV mono 16 kHz. Backend ưu tiên Sherpa-ONNX Zipformer cho tiếng Việt, dùng Vosk cho tiếng Anh và có đường dự phòng Vosk tiếng Việt. Giao diện hiện văn bản EVE nghe được, thông báo lỗi và có câu gợi ý chạm thay cho micro. [Luồng micro](../frontend/src/App.tsx#L592) · [Bộ mã hóa WAV](../frontend/src/audio.ts) · [STT backend](../model/speech_recognition.py)
5. **Bạn đồng hành EVE chạy cục bộ.** Hai chế độ “Hội thoại” và “Luyện câu” cho phép gửi câu nhận dạng hoặc chạm câu gợi ý, nhận phản hồi ngắn kèm lựa chọn và nghe đọc lại. Qwen qua Ollama dùng loopback. Chế độ mặc định có đường lui về phản hồi tuyển chọn nếu Ollama không truy cập được hoặc thiếu model. Một số ý định nhạy cảm dùng bộ phản hồi tuyển chọn ngay. Đây là chức năng bổ sung ngoài luồng kịch bản cố định. [Chọn bộ phản hồi](../model/local_assistant.py) · [Tích hợp Qwen](../model/ollama_partner.py)
6. **Lịch trực quan có thao tác hoàn thành (một phần FR-04).** Có 4 hoạt động mẫu song ngữ theo giờ. Trẻ xem số việc đã xong, đánh dấu hoặc hoàn tác. SQLite giữ trạng thái sau khi tải lại app. [Màn hình lịch](../frontend/src/App.tsx#L903) · [Dữ liệu và thao tác lịch](../backend/server.py#L641)
7. **Tài khoản, phiên và góc phụ huynh cục bộ (giao một phần với FR-05, FR-06, FR-11, FR-13).** Có đăng ký email, tên phụ huynh, biệt danh trẻ, đăng nhập và đăng xuất qua API Python. Mật khẩu được băm PBKDF2 có salt, token phiên được lưu dạng băm và cookie dùng HttpOnly/SameSite. Giao diện yêu cầu nhập lại mật khẩu để mở góc phụ huynh. SQLite tách thẻ, lịch, tùy chọn và sự kiện theo tài khoản. [Dữ liệu và phiên](../backend/server.py#L78) · [Cổng phụ huynh](../frontend/src/App.tsx#L1013)
8. **Thẻ tùy chỉnh và cài đặt (một phần FR-07, FR-08).** Có danh sách và tìm kiếm thẻ, tạo thẻ chữ Việt–Anh, xem trước với biểu tượng, chọn loại từ và xóa thẻ. Có lưới 2 hoặc 3 cột, hiện hoặc ẩn bản dịch, tốc độ 0,75×/0,85×/1,0× và bật/tắt giọng đọc. Màn trẻ có nút đổi Việt–Anh và tùy chọn được lưu cục bộ. Công tắc hiện bản dịch và ba mức tốc độ là phần bổ sung. [Quản lý thẻ và cài đặt](../frontend/src/App.tsx#L1066) · [API cài đặt](../backend/server.py#L607)
9. **Dashboard số liệu thực và xử lý giọng nói trong bộ nhớ (một phần FR-09, NFR-06).** Dashboard hiển thị tổng lượt chọn thẻ AAC, lượt EVE trả lời và số thẻ. API xử lý audio và văn bản trong bộ nhớ. Bảng sự kiện lưu loại hoạt động và thời điểm, còn nội dung hội thoại và âm thanh chỉ được xử lý cho lượt hiện tại. Giao diện mô tả đây là số lượt sử dụng và không có điểm phát âm. [Truy vấn tiến độ](../backend/server.py#L408) · [Ghi sự kiện và xử lý audio](../backend/server.py#L498)
10. **Có quy trình chạy và kiểm thử trong repo.** README có hướng dẫn khởi động web/API và script tải model STT/TTS. Đã chạy thành công build Vite, kiểm tra TypeScript và **27/27 bài kiểm thử Python**. Phạm vi kiểm tra lần này gồm đọc mã, build và bộ kiểm thử có sẵn. Chưa chạy nghiệm thu micro, giọng thật, Qwen thật hoặc môi trường Android trên thiết bị. [Hướng dẫn chạy](../README.md) · [Kiểm thử API](../backend/test_server.py)

## 2. Những gì báo cáo có mà app hiện tại còn thiếu

1. **AAC đủ bộ và dùng ngay khi cài sạch (FR-01, NFR-01).** Còn thiếu 38 thẻ và 1 chủ đề mặc định so với mục tiêu 50 thẻ, 5 chủ đề. Thiếu thao tác xóa toàn bộ câu trong một lần, AAC mẫu trước khi tạo hồ sơ, clip Việt–Anh đóng gói cho từng thẻ và phát clip theo thứ tự làm dự phòng khi thiếu giọng. Hiện AAC tải thẻ sau đăng nhập qua API cục bộ. TTS tiếng Việt cần cài model, còn đường tiếng Anh chưa kiểm tra giọng có hoạt động cục bộ hay phụ thuộc dịch vụ của thiết bị.
2. **Luyện nói theo mẫu hoàn chỉnh (FR-02, BR-02/03).** Thiếu chọn thẻ làm mẫu, nghe lại chính mẫu, chuyển sang mẫu tiếp theo và đối sánh kết quả STT theo quy tắc NFC, chữ thường, bỏ dấu câu ở biên, chuẩn hóa khoảng trắng và giữ dấu thanh. Thiếu ba trạng thái luyện `matched`, `other`, `unavailable` và lượt thống kê riêng. Nút “Luyện câu” hiện thay bộ gợi ý ban đầu nhưng vẫn gửi cùng API hội thoại. Khả năng STT theo ngôn ngữ được phát hiện qua lỗi API sau khi gửi.
3. **Tập hội thoại có ít nhất 3 tình huống đã duyệt (FR-03, BR-07, NFR-03).** Thiếu kịch bản đóng gói theo ngôn ngữ, màn chọn tình huống, các thẻ trả lời và sơ đồ nhánh hợp lệ, trạng thái kết thúc/tập lại và ghi một lượt khi hoàn tất. Thiếu API chỉ chọn mã nhánh, mốc dự phòng 3 giây và vô hiệu phản hồi cũ khi đổi lượt hoặc rời màn.
4. **Hồ sơ không cần tài khoản và PIN riêng (FR-05/06, NFR-05).** Thiếu luồng tạo một hồ sơ thiết bị chỉ với biệt danh tối đa 30 ký tự và xác nhận PIN 6 số. Thiếu bộ xác minh PIN trong kho bảo mật, khóa 30 giây sau 5 lần sai, giữ mốc khóa qua khởi động lại, khóa khi về nền hoặc không thao tác 5 phút và kiểm tra quyền quản trị ở mọi đường truy cập. Hiện xác minh mật khẩu chỉ mở trạng thái giao diện. Các API quản trị kiểm tra cookie tài khoản và chưa kiểm tra một phiên quyền phụ huynh riêng.
5. **Quản lý ảnh và vòng đời thẻ riêng (FR-07, NFR-07).** Thiếu chọn/chụp ảnh, xem trước ảnh, cắt và mã hóa lại để loại metadata, lưu ảnh riêng và xử lý an toàn khi ghi lỗi. Thiếu sửa thẻ, chọn chủ đề trong form, ẩn có xác nhận và giữ tham chiếu. Báo cáo cho phép để trống nhãn Anh và chỉ hiện thẻ ở ngôn ngữ có nhãn. App bắt buộc hai nhãn và dùng thao tác xóa bản ghi.
6. **Tinh chỉnh cách đọc và khả năng tiếp cận (FR-08, NFR-04).** Thiếu công tắc riêng cho đọc khi chạm để nút “Phát cả câu” vẫn phát, tốc độ 0,8×, nghe thử trong cài đặt và luồng giảm số cột theo không gian hay cỡ chữ. Báo cáo quy định nghe mẫu theo thao tác. App tự đọc lời chào khi vào màn EVE nếu bật giọng, dù màn Cài đặt ghi “không tự phát âm thanh”. CSS đã có bố cục đáp ứng và giảm chuyển động. Còn thiếu bằng chứng kiểm tra vùng chạm 64/48 dp, tương phản 4,5:1, TalkBack, chữ 130% và xoay ngang theo điều kiện của báo cáo.
7. **Tiến độ theo ngày và quyền ghi lịch sử (FR-09/12, BR-04/05, NFR-07).** Thiếu lựa chọn “Hôm nay/7 ngày”, dữ liệu từng ngày địa phương, ba nhóm AAC/luyện/tình huống và trạng thái lịch sử tắt hoặc rỗng. Thiếu ID sự kiện do thiết bị sinh để chống đếm lặp và cơ chế phân biệt dữ liệu mẫu nếu dùng. Hiện API cộng lượt chọn thẻ và lượt trả lời EVE trong cửa sổ 7×24 giờ theo UTC.
8. **Lịch lặp theo ngày và quản lý lịch (FR-04/10, mức Could).** Thiếu dấu hoàn thành riêng theo ngày địa phương, tự chuyển trạng thái sang ngày mới, và màn phụ huynh để tạo, sửa, ẩn, sắp xếp lên/xuống hay chọn ảnh thẻ. Mỗi hoạt động mẫu hiện chỉ có một cờ `done` dùng qua các ngày.
9. **Kết nối/ngắt tài khoản tùy chọn và quản lý AI (FR-11–13, NFR-05/06).** Thiếu Supabase Auth với JWT trong kho bảo mật, công tắc AI và công tắc lịch sử độc lập mặc định tắt, ngắt kết nối ngay cả khi mất mạng nhưng vẫn dùng AAC, và vô hiệu kết quả đang chờ khi tắt AI. Thiếu Edge Function xác minh JWT, giới hạn 10 lượt/phút/tài khoản và chỉ gửi mã kịch bản/lượt/thẻ cùng ngôn ngữ để lấy mã nhánh hợp lệ. Hiện chỉ có đăng xuất khỏi tài khoản local và cấu hình bộ AI qua biến môi trường backend.
10. **Xóa lịch sử hoặc đặt lại hồ sơ (FR-14, NFR-07).** Thiếu màn quyền riêng tư có phạm vi xóa, xác nhận bằng PIN, xóa riêng lịch sử hoặc đặt lại toàn bộ hồ sơ/thẻ/lịch/tùy chọn/phiên. Thiếu cơ chế tiếp tục dọn khi đặt lại bị gián đoạn và đưa app về AAC mẫu. Thao tác xóa thẻ và đăng xuất hiện có xử lý hai phạm vi riêng đó.
11. **Vòng đời micro và phát tiếng (NFR-09).** Hiện đã dọn luồng ghi được thiết lập khi rời màn và có cơ chế hủy phát khi đổi yêu cầu. Còn thiếu dừng TTS trước khi bật mic, hủy cả ghi lẫn phát khi tab/app về nền, chặn kết quả STT/AI cũ tiếp tục đổi giao diện hoặc phát tiếng, và dọn quyền micro được cấp muộn sau khi rời màn.
12. **Bản Android và bằng chứng nghiệm thu (Chương 4–7, NFR-01/02/03/08).** Repo chưa có dự án Flutter/Riverpod/MVVM, APK ARM64, AVD hay biên bản đo thiết bị. Còn thiếu nghiệm thu Android API 31–34, APK ≤60 MB, lần mở đầu ở chế độ máy bay, p95 phản hồi AAC ≤100 ms và phát clip ≤500 ms, cùng ca đo chuyển nhánh và bộ TC-01–14 trên Android. Kết quả prototype trong báo cáo và build web lần này áp dụng cho hai môi trường kiểm tra tương ứng.

## 3. Xung đột cần chốt hướng

Ở mỗi dòng, cột “Đề xuất” chọn phương án phù hợp hơn với tiêu chí ghi trong dòng. Mã **X01–X10** dùng để chốt từng quyết định.

| Mã | Quyết định | App hiện tại | Báo cáo | Đề xuất |
| --- | --- | --- | --- | --- |
| X01 | Nền tảng và kiến trúc | Web React/Vite, API Python và SQLite qua loopback. Có thể build ngay từ repo. | Android Flutter/Riverpod/MVVM, SQLite trong app và APK. | **Báo cáo** nếu đầu ra bắt buộc là APK của môn Phát triển ứng dụng trên thiết bị di động. **Hiện tại** nếu đầu ra được duyệt là web demo chạy local. |
| X02 | Truy cập AAC và tài khoản | Có thể tạo nhiều tài khoản local trong cùng SQLite. Bắt buộc đăng ký/đăng nhập trước AAC và đăng xuất quay về màn đăng nhập. | AAC mẫu mở ngay. Tối đa một hồ sơ trẻ trên thiết bị. Tài khoản demo chỉ để bật AI và có thể ngắt riêng. | **Báo cáo**. Trẻ có thể vào AAC ngay khi mở hoặc mất phiên, còn tài khoản chỉ phục vụ tính năng tùy chọn. |
| X03 | Cổng quản trị | Nhập lại mật khẩu tài khoản; giao diện chuyển chế độ, API vẫn dùng phiên tài khoản. | PIN riêng kèm khóa tạm, tự khóa và kiểm tra quyền quản trị. | **Báo cáo**. Quyền quản trị có thời hạn riêng phù hợp tình huống trẻ và phụ huynh dùng chung thiết bị. |
| X04 | Nhận dạng giọng nói | Sherpa-ONNX Zipformer/Vosk, cài model riêng và gọi API cục bộ. | Adapter nhận dạng Android tại thiết bị, kiểm tra hỗ trợ theo ngôn ngữ và giữ luồng nghe/chạm khi thiếu. | **Hiện tại** cho bản web vì đã có đường nhận dạng Việt–Anh. **Báo cáo** cho bản APK vì đặc tả theo vòng đời và khả năng của thiết bị Android. Độ chính xác tương đối chưa được đo. |
| X05 | Giọng đọc AAC | Piper tiếng Việt tạo âm cho văn bản tùy chỉnh, tiếng Anh dựa vào trình duyệt. Cần cài giọng/model phù hợp. | TTS thiết bị và clip mặc định Việt–Anh luôn có đường phát dự phòng sau cài sạch. | **Báo cáo** cho yêu cầu AAC sẵn sàng ngoại tuyến từ lần mở đầu. **Hiện tại** nếu ưu tiên chạy web local và đọc linh hoạt các câu hoặc thẻ riêng sau cài đặt. |
| X06 | Luyện nói | Câu nhận dạng hoặc câu chạm đều đi vào cùng luồng nhận phản hồi hội thoại. | Có mẫu rõ ràng, nút nghe lại/chuyển mẫu, phản hồi trung tính theo độ khớp văn bản. | **Báo cáo** cho mục tiêu luyện nói theo mẫu. Phụ huynh có thể kiểm thử từng kết quả theo TC-02. |
| X07 | Hội thoại và AI | Qwen cục bộ sinh câu trả lời và gợi ý từ văn bản trẻ, fallback theo luật khi thiếu model/kết nối. Ollama có timeout 45 giây. | Nội dung và lựa chọn đều thuộc kịch bản đã duyệt. AI tùy chọn chỉ chọn mã nhánh, tự quay về nhánh cục bộ sau 3 giây. | **Báo cáo** cho màn trẻ vì kiểm soát được nội dung và phương án dự phòng. **Hiện tại** có lợi thế về độ linh hoạt và xử lý cục bộ nếu phạm vi sản phẩm được đổi sang hội thoại mở. |
| X08 | Thẻ, ngôn ngữ và âm thanh | Bắt buộc hai nhãn, thẻ chữ với icon, xóa bản ghi. Công tắc giọng đọc chi phối cả đọc khi chạm và đọc câu. EVE tự đọc lời chào khi vào màn nếu bật giọng. | Ảnh riêng, nhãn Anh tùy chọn, sửa/ẩn thẻ, công tắc đọc khi chạm tách riêng và nghe mẫu theo thao tác. | **Báo cáo**. Phụ huynh có thể nhanh chóng thêm ảnh với một nhãn và trẻ vẫn chủ động phát câu khi tắt đọc tự động. |
| X09 | Tiến độ và quyền riêng tư | Ghi sự kiện tự động khi chọn thẻ hoặc nhận phản hồi, tổng cửa sổ 7×24 giờ. | Lịch sử mặc định tắt, đếm thao tác hoàn tất có ID chống trùng, thống kê theo ngày địa phương, cho phép xóa. | **Báo cáo**. Số lượt gần với hoạt động được mô tả trên dashboard và phụ huynh chủ động quyết định việc thu thập. |
| X10 | Trạng thái lịch | Danh sách mẫu theo giờ, cờ hoàn thành tồn tại qua mọi ngày. | Lịch lặp mỗi ngày, đánh dấu theo ngày và phụ huynh quản lý danh sách. | **Báo cáo** nếu tiếp tục gọi là lịch hằng ngày. **Hiện tại** đủ cho demo một danh sách cố định. Báo cáo xếp tính năng lịch ở mức Could. |

**Đề xuất chốt chung.** Nếu mục tiêu là nộp bài đúng yêu cầu Android trong báo cáo, chọn hướng **Báo cáo**, lấy X01, X02, X06 và X07 làm các quyết định định hình phạm vi. Nếu mục tiêu là có bản chạy sớm và môn học chấp nhận web local, chọn **Hiện tại** và cập nhật lại đặc tả, sơ đồ, tiêu chí nghiệm thu cùng phạm vi AI cho khớp bản web. Chưa chốt hoặc thay mã theo bất kỳ phương án nào.

# EVE — Version 2

Ngày triển khai 29/11/2026. Version 2 dùng React/Vite, API Python và SQLite trên máy để đưa các luồng trong báo cáo vào ứng dụng hiện tại. Đường dẫn gốc mở Version 2. Đường dẫn `/?version=1` vẫn mở bản cũ cùng dữ liệu tài khoản và Qwen cục bộ. Hồ sơ Version 2 tạo mới và có dữ liệu riêng. [Cách chạy](../README.md)

## 4. Tiến độ theo 12 nhóm của Version 1

1. **AAC dùng ngay (FR-01, NFR-01).** Có 50 thẻ Việt–Anh, 5 chủ đề và clip cho từng thẻ. Bảng mẫu mở trước khi tạo hồ sơ và dùng bộ dữ liệu tĩnh nếu API cục bộ gặp lỗi. Trẻ ghép tối đa 5 thẻ, bỏ thẻ cuối, xóa cả câu và phát theo thứ tự. Các lời gợi ý danh mục và câu tình huống cũng có clip. Thẻ riêng tiếng Việt dùng Piper nếu đã cài model. Thẻ riêng tiếng Anh dùng giọng trình duyệt có cờ chạy cục bộ. Khi thiếu giọng tùy chỉnh, câu vẫn hiển thị và có thông báo. Ca cài mới bằng APK trong chế độ máy bay còn chờ bản Android. [Dữ liệu AAC](../frontend/src/content.json) · [Audio đóng gói](../frontend/public/voice/) · [Phát audio](../frontend/src/deviceAudio.ts)
2. **Luyện nói theo mẫu (FR-02).** Chọn một thẻ trong bộ mẫu, nghe, thử nói hoặc chuyển thẻ. Cơ chế nhận dạng kiểm tra runtime/model theo tiếng Việt hoặc Anh và chỉ thu sau thao tác. Mỗi lượt tối đa 8 giây. Kết quả dùng NFC, chữ thường, bỏ dấu câu và khoảng trắng ở hai biên, gộp khoảng trắng nội bộ và giữ dấu thanh. App phản hồi theo `matched`, `other` hoặc `unavailable`. Audio và transcript xử lý tạm trong bộ nhớ. Khi STT thiếu hoặc quyền mic bị từ chối, trẻ vẫn nghe và đổi mẫu được. Còn cần kiểm tra độ chính xác với mic thật và giọng trẻ. [Luồng luyện nói](../frontend/src/ChildActivities.tsx) · [API nhận dạng](../backend/server.py)
3. **Tập tình huống (FR-03, NFR-03).** Có ba kịch bản Việt–Anh là ăn sáng, giờ chơi và cảm xúc. Mỗi kịch bản có câu hỏi, thẻ lựa chọn, lượt tiếp theo, kết thúc và tập lại. Câu hỏi và phản hồi đều lấy từ dữ liệu đóng gói. Khi bật AI, web chờ tối đa 3 giây, chỉ dùng mã nhánh thuộc danh sách của lựa chọn hiện tại và quay về nhánh mặc định nếu yêu cầu lỗi hoặc hết hạn. Khi rời màn, đổi ngôn ngữ, đổi tình huống hoặc ẩn tab, yêu cầu cũ bị hủy. Kịch bản đã viết sẵn cần được người phụ trách nội dung duyệt trước khi dùng để can thiệp. Chưa đo độ trễ trên Android hoặc tích hợp với dịch vụ đang triển khai. [Kịch bản](../frontend/src/content.json) · [Luồng tình huống](../frontend/src/ChildActivities.tsx)
4. **Hồ sơ thiết bị và cổng PIN (FR-05/06).** Có một hồ sơ chỉ gồm biệt danh tối đa 30 ký tự và PIN 6 số có xác nhận. PIN được băm PBKDF2 có salt. Sai 5 lần liên tiếp khóa 30 giây. SQLite giữ thời điểm khóa qua khởi động lại. Quyền cổng hết hạn sau 5 phút không thao tác. Rời góc phụ huynh hoặc ẩn trang sẽ khóa giao diện. API quản trị yêu cầu mã phiên phía phụ huynh, còn AAC dùng được khi cổng khóa. Bản web lưu bộ xác minh PIN trong SQLite, còn Android Keystore vẫn thuộc phần Android. [API hộ gia đình](../backend/workspace.py) · [Cổng PIN](../frontend/src/DeviceApp.tsx)
5. **Quản lý thẻ ảnh (FR-07).** Có chọn ảnh/chụp ảnh qua trình duyệt, cắt vuông, giảm kích thước, mã hóa lại JPEG để bỏ metadata, xem trước, tạo, sửa, ẩn có xác nhận và hiện lại. Tiếng Việt bắt buộc, tiếng Anh tùy chọn. Khi đổi sang tiếng Anh, thẻ thiếu nhãn Anh tự ẩn. SQLite lưu ảnh và thông tin thẻ trong cùng giao dịch, nên thao tác lưu lỗi giữ bản cũ. Thẻ ẩn giữ ID để lịch vẫn có tham chiếu và dùng biểu tượng mặc định. Tính năng chụp ảnh phụ thuộc hỗ trợ của trình duyệt. Android Photo Picker còn chờ bản Android. [Biểu mẫu và xử lý ảnh](../frontend/src/DeviceParent.tsx) · [Lưu thẻ](../backend/workspace.py)
6. **Cài đặt và khả năng tiếp cận (FR-08, NFR-04).** Có lưới tối đa 2 hoặc 3 cột, tốc độ 0,8× và 1×, nghe thử, đổi Việt–Anh, bật/tắt bản dịch và bật/tắt đọc khi chạm độc lập với nút phát cả câu. Lưới giảm cột ở chiều rộng nhỏ. Các thao tác trẻ đặt vùng chạm tối thiểu 64 CSS px, nút quản trị 48 CSS px, trạng thái có nhãn và vùng thông báo đọc được bởi trình đọc màn hình. Giọng đọc bắt đầu sau thao tác của người dùng. Còn cần kiểm chứng TalkBack, độ tương phản từng trạng thái, vùng chạm theo dp và bố cục trên Android. [Cài đặt](../frontend/src/DeviceParent.tsx) · [Bố cục](../frontend/src/device.css)
7. **Thống kê và quyền ghi lịch sử (FR-09/12, NFR-07).** Mặc định không ghi. Khi bật, app đếm lúc câu AAC bắt đầu phát, lúc xử lý xong một lượt luyện và lúc hoàn tất tình huống. Backend chống trùng bằng UUID và tổng hợp riêng theo ngày địa phương cho Hôm nay hoặc 7 ngày lịch. Dashboard hiển thị số thật hoặc trạng thái rỗng. Tắt lịch sử dừng ghi mới và vẫn có thể xóa số cũ. APK chưa có ca kiểm thử này trên thiết bị. [Thống kê](../frontend/src/DeviceParent.tsx) · [Các lượt sử dụng](../backend/workspace.py)
8. **Lịch lặp theo ngày (FR-04/10).** Trẻ có thể đánh dấu và hoàn tác. SQLite lưu dấu theo ngày địa phương và ID hoạt động. Màn hình tải trạng thái ngày mới mà không thay số liệu ngày cũ. Phụ huynh có thể tạo, sửa, ẩn, hiện lại, đưa lên/xuống và chọn thẻ làm hình minh họa. Ca qua ngày có kiểm thử ở API, còn nghiệm thu vòng đời trên Android chưa thực hiện. [Màn hình lịch](../frontend/src/ChildActivities.tsx) · [Quản lý lịch](../frontend/src/DeviceParent.tsx)
9. **Tài khoản demo và AI tùy chọn (FR-11–13, NFR-05/06).** Có giao diện kết nối/ngắt Supabase, trạng thái phiên, lựa chọn lịch sử và AI độc lập, mặc định tắt. Backend giữ JWT trong bộ nhớ, xóa phiên trên máy khi ngắt, và bỏ nhánh trả về nếu quyền AI đã bị vô hiệu hóa. Edge Function kiểm tra phiên Supabase, dùng SQL giới hạn 10 lượt/60 giây/tài khoản và xác thực mã nhánh trả về. Gemini nhận mã tình huống/lượt/thẻ/ngôn ngữ cùng danh sách mã nhánh được phép. Khóa Gemini nằm ở Edge. Đã kiểm thử hợp đồng bằng phản hồi giả lập và chạy migration trong PostgreSQL WASM. Còn thiếu triển khai vào dự án Supabase, nghiệm thu Gemini đầu cuối và lưu phiên trong kho bảo mật Android. [Kết nối tài khoản](../backend/scenario_account.py) · [Edge Function](../supabase/functions/scenario-branch/) · [Giới hạn tần suất](../supabase/migrations/)
10. **Xóa dữ liệu có xác nhận (FR-14).** Phụ huynh chọn xóa riêng lịch sử hoặc đặt lại Version 2 và nhập lại PIN. Đặt lại dọn hồ sơ, ảnh, thẻ, lịch, cài đặt và sự kiện trong một giao dịch SQLite, xóa phiên cục bộ và về AAC mẫu. Cơ sở dữ liệu dùng `secure_delete`. Giao dịch SQLite dùng cơ chế rollback khi ghi gián đoạn. Phiên từ xa của tài khoản demo có thể còn hiệu lực đến khi hết hạn nếu dịch vụ không liên lạc được. Các mục Version 1 có vòng đời theo tài khoản cũ. [Xác nhận xóa](../frontend/src/DeviceParent.tsx) · [Thao tác dữ liệu](../backend/workspace.py)
11. **Vòng đời micro và âm thanh (NFR-09).** App dừng giọng đang phát trước khi bật mic. Khi rời màn, đổi mẫu hoặc ẩn trang, app hủy lượt đang thu/nhận dạng, giải phóng track và bỏ callback muộn. Nếu người dùng cấp quyền sau khi đã hủy, track vừa cấp cũng được dừng. Khi chuyển màn hoặc ẩn trang, app dừng phát audio và hủy yêu cầu tổng hợp tiếng đang chờ. Còn cần nghiệm thu trên các thiết bị Android thật. [Điều phối âm thanh và micro](../frontend/src/deviceAudio.ts) · [Tích hợp vòng đời](../frontend/src/ChildActivities.tsx)
12. **Android và nghiệm thu (Chương 4–7).** Version 2 đã build dưới dạng web local. Chưa có dự án Flutter/Riverpod/MVVM và APK ARM64. Máy kiểm tra chưa có Flutter, Android SDK/ADB hoặc thiết bị Android được kết nối. Các mốc Android API 31–34, APK ≤60 MB, p95 chạm ≤100 ms, p95 bắt đầu clip ≤500 ms, lần mở đầu ở chế độ máy bay và bộ TC-01–14 trên AVD/máy thật vẫn còn thiếu. Kết quả web chỉ dùng để xác nhận bản web.

## 5. Kiểm tra và nguồn âm thanh

- Build Vite và kiểm tra TypeScript đạt. Bộ kiểm thử Python có **34 bài đạt**, gồm 7 bài mới cho hồ sơ, cổng PIN, thẻ ảnh, lịch theo ngày, quyền riêng tư, nhánh AI và clip đóng gói. Kiểm thử hợp đồng Edge chạy bằng Node có **4 bài đạt** với dịch vụ giả lập.
- Kiểm thử Chrome headless đạt các luồng AAC khách, giới hạn 5 thẻ, hồ sơ và PIN, thêm ảnh từ trình duyệt, bật lịch sử, đổi cài đặt, phát cả hai gói giọng, hoàn thành tình huống, hoàn tác lịch, nhận dạng với mic giả lập, đếm lượt và đặt lại hồ sơ. Bảng 50 thẻ và clip vẫn dùng được khi trình duyệt chặn API cục bộ. Không có cuộn ngang ở 360, 430, 800 CSS px, màn ngang và chữ 130% trong các ca đã chạy. Micro và khả năng nghe, hiểu giọng đọc trên thiết bị thật vẫn cần đánh giá.
- Kiểm tra migration trong PostgreSQL WASM xác nhận 10 lượt đầu được chấp nhận, lượt 11 cùng tài khoản bị chặn, tài khoản khác có hạn mức riêng và vai trò client bị từ chối truy cập bảng hoặc hàm.
- Giọng Việt tạo bằng Piper `vi_VN-vais1000-medium` từ VAIS-1000 (CC BY 4.0). Giọng Anh tạo bằng Piper `en_US-ljspeech-medium` từ dữ liệu LJ Speech thuộc phạm vi công cộng. Các bản WAV là câu tổng hợp từ nội dung EVE. [Model Việt](https://huggingface.co/rhasspy/piper-voices/blob/main/vi/vi_VN/vais1000/medium/MODEL_CARD) · [Giấy phép CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [Model Anh](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/medium/MODEL_CARD) · [LJ Speech](https://keithito.com/LJ-Speech-Dataset/) · [Script dựng lại clip](../scripts/build_aac_clips.py)

## 6. Tiêu chí nghiệm thu đã chốt cho bản web và APK tiếp theo

1. **Dung lượng sau cài tối đa 30 GB (X01).** Mốc này thay cho mục tiêu APK ≤60 MB của báo cáo ban đầu. Đo trên Android sau khi cài APK, mở lần đầu ở chế độ máy bay và hoàn thành một lượt hội thoại. Tính dung lượng ứng dụng và dữ liệu cần để chạy, gồm mô hình AI, model nhận dạng và giọng đọc, tài nguyên đóng gói, tệp giải nén cùng cache khởi tạo. Đo trên hồ sơ mới. Ghi riêng dung lượng phát sinh từ lịch sử và âm thanh khi sử dụng lâu dài.
2. **Hội thoại mở ngoại tuyến và trực tuyến (X04–X07).** Bé có thể hỏi câu mới, hỏi tiếp trong cùng mạch và nghe EVE trả lời ngay từ lần đầu mở APK khi mất mạng. Hai chế độ giữ cách nói và cách tiếp nối cuộc trò chuyện tương đồng. Chế độ có mạng có thể hiểu câu khó hơn và trả lời linh hoạt hơn. Phạm vi nghiệm thu là trò chuyện như một người bạn với trẻ, gồm tình huống đời thường, kể chuyện ngắn và hỏi đáp đơn giản.
3. **Đo chất lượng phản hồi trên cùng bộ câu thoại.** So sánh APK ngoại tuyến, chế độ có mạng và một mốc tham chiếu như Gemini Flash, ChatGPT hoặc Claude Sonnet, trong cùng phạm vi trò chuyện với trẻ. Dùng mẫu Việt–Anh gồm câu ngắn, lời thiếu từ, bé đổi ý, câu hỏi nối tiếp, cảm xúc và lượt cần nhớ thông tin từ phiên trước. Ví dụ, sau “Con muốn sữa” và “À thôi, lấy nước”, EVE cần theo lựa chọn mới. Chỉ dùng câu thử tự tạo khi gửi tới dịch vụ tham chiếu.
4. **Tách lỗi nghe khỏi lỗi trả lời.** Chạy bộ ca bằng cả văn bản chuẩn và audio. Lượt văn bản kiểm tra AI hiểu đúng ý, giữ ngữ cảnh, trả lời phù hợp với trẻ và xử lý khi cần hỏi lại. Lượt audio kiểm tra toàn bộ đường mic, nhận dạng, trả lời và phát giọng. Ghi riêng số lượt hiểu đúng, lỗi sai ý, lỗi nhớ nhầm, ví dụ đầu ra và thời gian từ khi bé nói xong đến lúc EVE bắt đầu trả lời. Đánh giá chất lượng ngoại tuyến bằng kết quả đo thực tế trên thiết bị.
5. **Trạng thái lúc chốt tiêu chí.** Ở thời điểm Version 2, repo có hội thoại theo kịch bản và đường tích hợp Qwen thử nghiệm từ Version 1. Lần kiểm tra lúc đó chưa có APK hội thoại mở và chưa lấy được kết quả từ Ollama. Số đo sau khi triển khai nằm ở mục Version 3 bên dưới.

# EVE — Version 3

Ngày triển khai 29/11/2026. Phần này theo yêu cầu hội thoại mở Việt–Anh, bộ nhớ dài hạn, lịch sử chữ và âm thanh cho phụ huynh, cùng web và APK dùng chung giao diện.

1. **Hội thoại EVE.** Bản web gọi model local qua Ollama hoặc llama.cpp. Mặc định Ollama dùng Qwen 3.5 2B. Android dùng Qwen2.5 1.5B Instruct qua LiteRT-LM. Màn trẻ có mic, phát phản hồi bằng giọng, nghe lại giọng bé và mở phiên mới. Khi đổi màn để dùng AAC hoặc lịch, phiên đang mở vẫn giữ trong bộ nhớ của trang. Màn trẻ chỉ có điều khiển nghe/nói. Cha mẹ xem bản chữ qua PIN hoặc tài khoản trên web. [Giao diện nói chuyện](../frontend/src/VoiceChat.tsx) · [Bộ điều phối AI](../model/companion.py)
2. **Lịch sử, nghe lại và bộ nhớ.** Khi phụ huynh bật lưu, SQLite lưu lời bé, lời EVE và bản ghi WAV của bé. Bộ nhớ lưu sở thích bé nói rõ, ví dụ “Con thích khủng long”, và đưa các mục đã lưu vào ngữ cảnh khi mở phiên mới. Phụ huynh có thể sửa hoặc xóa sở thích, nghe audio và xóa từng phiên. Cài đặt lưu, đồng bộ và AI trực tuyến tách nhau. [API thoại](../backend/chat_store.py) · [Màn lịch sử](../frontend/src/ChatHistory.tsx)
3. **Web phụ huynh và đồng bộ.** `/?parent=cloud` đăng nhập tài khoản và đọc lịch sử, nghe WAV, xem mục ghi nhớ khi đã bật đồng bộ trên thiết bị. Bản ghi gửi lại sau lỗi mạng, có thể tải xuống khi liên kết cùng tài khoản ở máy mới. Hàng đã xóa được đánh dấu để bản sao cũ không tạo lại audio. Quyền cơ sở dữ liệu dựa trên ID tài khoản. Có mã cho Gemini thông qua Edge khi liên kết và bật AI trực tuyến. Chưa nghiệm thu với dự án Supabase và khóa Gemini thật. [Web phụ huynh](../frontend/src/CloudParent.tsx) · [Đồng bộ](../backend/chat_sync.py) · [Migration](../supabase/migrations/20261129010000_voice_history.sql)
4. **Android.** APK dùng WebView và Python nhúng để chạy UI, API và SQLite trong ứng dụng. Vosk xử lý âm thanh mic, Piper qua Sherpa-ONNX phát giọng Việt–Anh, LiteRT-LM chạy model đóng gói. Giao diện và model dùng trực tiếp từ bộ cài và bộ nhớ riêng của app. Hồ sơ và PIN nằm trong vùng dữ liệu riêng của ứng dụng. [Nguồn Android](../android/) · [Script build](../scripts/build_android.ps1)
5. **Kiểm tra chất lượng AI trên PC.** Qwen 3.5 2B bản GGUF Q4_K_M qua llama.cpp chạy 8 ca với chữ và 8 ca với audio Piper tự tạo qua STT cục bộ. Mỗi nhóm có 7/8 ca khớp dấu hiệu từ khóa. Khi đọc từng câu vẫn thấy lỗi EVE nhầm người trong tình huống cảm xúc, câu giải thích mưa thiếu ý và STT nhận “EVE” thành “cà phê”. Điểm từ khóa chỉ hỗ trợ rà soát. Chưa xác nhận tương đương Gemini Flash, ChatGPT hay Claude Sonnet và chưa dùng mẫu giọng trẻ thật. [Bài đo có thể chạy lại](../scripts/check_companion_quality.py) · [Model PC](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF)
6. **Kiểm thử web và đồng bộ.** TypeScript và build frontend đạt. Qua 36 bài kiểm thử Python và 6 bài kiểm thử Edge bằng Node. Chrome headless xác nhận mic thử đi qua Vosk thật, màn trẻ chỉ có điều khiển giọng, phiên mới không hiện audio cũ, phụ huynh mở lịch sử bằng PIN và nghe hoặc xóa bản ghi. Kiểm thử Python xác nhận lưu ngoài mạng, gửi lại và khôi phục cả WAV ở kho mô phỏng. PostgreSQL WASM xác nhận phân quyền giữa hai tài khoản và không khôi phục bản ghi đã xóa từ bản sao cũ.
7. **Bản cài Android.** Gradle build thành công APK debug có cả ARM64 và x86_64. Chữ ký APK được kiểm tra bằng `apksigner`. File APK là 1.999.891.494 byte. Các tệp mà app giải nén để dùng ngoại tuyến chiếm 1.889.817.085 byte, tương ứng tổng khoảng 3,89 GB cho APK và bộ tài nguyên, trước khi tính cache trên thiết bị. [APK thử nghiệm](../pc-apk/EVE-debug.apk)
8. **Kiểm tra model Android.** Qwen2.5 1.5B chạy trực tiếp trên máy ảo API 34 ở chế độ máy bay, có 6/7 ca văn bản khớp dấu hiệu từ khóa và mất 4,3–14,9 giây mỗi lượt trong nhóm này. Ca ghi nhớ lưu câu “Con thích khủng long” rồi hỏi lại ở phiên mới cho kết quả đúng sở thích. Ca giải thích mưa trả lời sai trọng tâm, và ca xin nước tiếng Anh còn hứa hành động thực tế. Những lỗi này cần được tính vào đánh giá thủ công.
9. **Nghiệm thu APK cuối ở chế độ máy bay.** Cài sạch trên AVD Android API 34 x86_64 và mở 50 thẻ AAC. Vosk nhận đúng mẫu audio tự tạo “I like trains”. Piper trong APK tạo WAV có mẫu âm thanh cho cả tiếng Việt và Anh. Qwen trên thiết bị trả lời đúng màu diều trong câu hỏi nối tiếp. Đo sau lượt đó được 1.953.052 KiB vùng cài và 3.382.296 KiB dữ liệu riêng, gồm cache model. Tổng khoảng **5,46 GB**, dưới mốc 30 GB. Micro thật và hiệu năng trên điện thoại ARM64 vẫn cần đo trên thiết bị vật lý.

## Bàn giao Version 3

- **APK để chấm và thử ngoại tuyến.** Dùng [EVE-debug.apk](../pc-apk/EVE-debug.apk) để cài bản đã ký debug. Đây là file cần giữ để cài trực tiếp trên điện thoại hoặc gửi cho người chấm.
- **Web để dùng và kiểm thử.** Mở ứng dụng cục bộ theo [README](../README.md#chạy-ứng-dụng-trên-windows). Cổng phụ huynh nằm ở `/?parent=cloud`. Cần cấu hình dự án Supabase trước khi kiểm tra đăng nhập và nhận lịch sử đã đồng bộ với tài khoản thật.
- **Phần còn chờ nghiệm thu.** Kiểm tra mic và độ trễ trên điện thoại ARM64, kiểm thử đồng bộ chữ và audio giữa hai thiết bị với Supabase thật, và so sánh phản hồi hội thoại với một dịch vụ AI tham chiếu trên cùng bộ ca.

### Dung lượng trên máy Windows dùng để build và thử

Đo ngày 29/11/2026. Ổ C còn khoảng **14,7 GB** trống. Những tệp phục vụ lần build và kiểm thử Version 3 chiếm khoảng **26,9 GB** trên máy Windows. Con số **5,46 GB** ở mục nghiệm thu là dung lượng của app sau khi chạy bên trong Android.

| Hạng mục | Dung lượng |
| --- | ---: |
| Dữ liệu AVD thử nghiệm trong `backend/models/android-toolchain/android-user` | 13,02 GB |
| Android Emulator và ảnh hệ điều hành AVD trong `backend/models/android-toolchain/sdk` | 5,60 GB |
| Phần còn lại của bộ công cụ Android, gồm SDK build, Gradle, JDK, model và giọng Android | 4,30 GB |
| Qwen GGUF và llama.cpp để chạy hoặc đo AI trên PC | 1,37 GB |
| APK bàn giao trong `pc-apk` | 2,00 GB |
| Tệp trung gian còn lại trong `android/app/build` | 0,61 GB |

Nếu chỉ cần APK đã build và tiếp tục chạy web, có thể dọn riêng AVD, Android Emulator và ảnh hệ điều hành để thu hồi khoảng **18,6 GB**. Giữ SDK build và model Android nếu còn cần tạo APK mới. Giữ `backend/models/eve-benchmark` nếu còn chạy hội thoại Qwen trên PC bằng llama.cpp.


# EVE — Version 3.1


Mục này ghi lại trạng thái lịch sử. [Cấu hình và chức năng bản 4.0.1](#eve--version-401)

Ngày cập nhật 02–03/12/2026. Bản cập nhật hoàn thiện mô hình 3 thiết bị đồng bộ từ xa (**App 1 máy trẻ · App 2 máy phụ huynh · Web phụ huynh**), sửa lỗi luồng PIN/hồ sơ, nâng cấp hộp thoại AI Gemini + AI ngoại tuyến nhẹ cho máy 4 GB RAM, loại bỏ phụ thuộc Ollama ở luồng chat chính, và bật chế độ chạy độc lập (Offline-First) cho APK Android.

## 1. Các thay đổi đã thực hiện

1. **Sửa lỗi luồng thiết lập PIN & hồ sơ thiết bị (`409 Thiết bị đã có hồ sơ.`).**
   - Nguyên nhân: Khi chưa đăng nhập, `GET /api/v2/state` trả về `name: null` để ẩn thông tin hồ sơ; sau khi đăng nhập qua `AuthScreen`, `handleLogin` không gọi lại `reload()` nên giao diện vẫn giữ `state.name = null` và mở nhầm modal `Thiết lập PIN phụ huynh` (`POST /api/v2/setup`) dù SQLite đã có hồ sơ.
   - Đã sửa: Gọi `void reload()` ngay trong `handleLogin`, đồng thời khi bấm **Góc phụ huynh** sẽ gọi song song `api.parentPinStatus()` và `device.state(...)` mới nhất trước khi quyết định chế độ `setup` hay `unlock`. [DeviceApp](../frontend/src/DeviceApp.tsx)
2. **Nâng cấp hộp thoại AI của bé (`VoiceChat`) giữ nguyên bảng màu UI.**
   - Giao diện hội thoại hiển thị đầy đủ bong bóng chat **Con ↔ EVE** kèm nhãn nguồn trả lời (`Gemini AI` / `AI ngoại tuyến`), nút **Nghe giọng của con**, nút **Nghe EVE**, và hỗ trợ **cả nói qua micro lẫn nhập chữ trực tiếp** (vẫn nhắn tin được khi thiếu micro hoặc STT cục bộ).
   - Giữ nguyên 100% hệ thống biến màu `--eve-*` trong stylesheet hiện tại. [VoiceChat](../frontend/src/VoiceChat.tsx) · [CSS giao diện](../frontend/src/device.css)
3. **Kiến trúc AI 2 tầng không phụ thuộc Ollama (tối ưu cho điện thoại 4 GB RAM).**
   - Gỡ bỏ gọi Ollama (`127.0.0.1:11434`) khỏi luồng chat chính trong `companion.py` để loại bỏ tình trạng timeout và không yêu cầu người dùng phổ thông cài đặt LLM trên laptop.
   - **Tầng trực tuyến:** Gọi Google Gemini (`gemini-3.5-flash-lite`, tự tắt `thinkingBudget` khi dùng model 2.5 nếu cấu hình thủ công, `maxOutputTokens: 512`), hỗ trợ cả `GEMINI_API_KEY` lẫn `EVE_GEMINI_API_KEY`.
   - **Tầng ngoại tuyến (`offline_companion.py`):** Bộ phản hồi ngoại tuyến theo luật hỗ trợ **29 chữ cái tiếng Việt** (`Ă, Â, Đ, Ê, Ô, Ơ, Ư`) và **26 chữ cái tiếng Anh** kèm học nối tiếp từng chữ; giải toán cộng/trừ/nhân cơ bản; dịch Việt–Anh và luyện từ mới theo **50 thẻ AAC**; **25+ con vật**, **10 màu sắc**; đố vui nhiều lượt; kể chuyện tương tác phân nhánh; ghi nhớ sở thích (`memories`); hiểu mẫu câu `"Con muốn..."` / `"Con thích..."` và bộ lọc an toàn (`SAFEGUARD`). [Bộ điều phối AI](../model/companion.py) · [AI ngoại tuyến](../model/offline_companion.py)
4. **Kết nối và nạp cấu hình `.env` cho Gemini API thật.**
   - Bổ sung `_load_dotenv()` khi khởi động `backend.server` để tự đọc `.env` / `backend/.env`, thêm `.env.example` và cập nhật `.gitignore` chặn commit key bí mật.
   - Tự động bật `onlineAi` mặc định trong `chat_store.py` khi backend đã cấu hình Gemini API key hoặc đã gắn phiên Supabase.
   - Cập nhật model mặc định sang `gemini-3.5-flash-lite` ở backend Python, `.env.example` và Edge Function `voice-companion` (vì `gemini-2.5-flash` trả HTTP 404 với key mới, còn `gemini-3.5-flash-lite` trả HTTP 200 OK). [Server Python](../backend/server.py) · [Chat store](../backend/chat_store.py) · [Edge Function thoại](../supabase/functions/voice-companion/index.ts) · [Mẫu cấu hình](../.env.example)
5. **Đồng bộ từ xa 3 thiết bị (App 1 máy trẻ · App 2 máy phụ huynh · Web phụ huynh).**
   - **Migration Supabase:** Thêm 3 bảng có Row Level Security theo `owner_id = auth.uid()` gồm `eve_device_workspace` (biệt danh, cài đặt, thẻ kèm ảnh, lịch, cờ `history_enabled`/`ai_enabled`), `eve_device_events` (thống kê AAC/luyện nói/tình huống) và `eve_device_marks` (trạng thái hoàn thành lịch theo ngày), kèm trigger `eve_workspace_revision()` chống ghi đè bản mới bằng dữ liệu cũ. [Migration workspace sync](../supabase/migrations/20261202020000_workspace_sync.sql)
   - **Backend đồng bộ 2 chiều:** Thêm `backend/workspace_sync.py`, thêm endpoint `POST /api/v2/sync` và tự động migrate cột đồng bộ (`updated_at`, `sync_dirty`, `done`, `dirty`) trong `backend/workspace.py`; tự động gắn phiên Supabase vào `workspace.account` ngay lúc đăng nhập/đăng ký trong `backend/server.py`. [Workspace sync](../backend/workspace_sync.py) · [Workspace](../backend/workspace.py)
   - **Frontend App 1, App 2 & Web phụ huynh:** `DeviceApp.tsx` đồng bộ định kỳ mỗi 30 giây, khi có mạng lại và ngay khi đánh dấu lịch; `DeviceParent.tsx` thêm nút **Đồng bộ từ xa** và tự đồng bộ khi mở/lưu; `CloudParent.tsx` (`/?parent=cloud`) nâng cấp thành cổng quản trị từ xa 5 tab đầy đủ (**Tiến độ**, **Thẻ của bé**, **Quản lý lịch**, **Cài đặt**, **Hội thoại**) tự làm mới mỗi 30 giây. [Web phụ huynh](../frontend/src/CloudParent.tsx) · [Góc phụ huynh](../frontend/src/DeviceParent.tsx)
6. **Chế độ chạy độc lập (Offline-First) cho Android APK.**
   - Cập nhật `MainActivity.kt` và `mobile_entry.py`: khi mở APK, phụ huynh có thể chọn **Chạy độc lập (Offline)** để chạy trực tiếp `EveServer` + SQLite (`eve.sqlite3`) qua Chaquopy ngay trên điện thoại không cần laptop hay Wi-Fi LAN, hoặc chọn **Kết nối máy chủ** để dùng chung backend trên laptop. [MainActivity](../android/app/src/main/java/vn/eve/language/MainActivity.kt) · [Mobile entry](../android/app/src/main/python/mobile_entry.py)

## 2. Kiểm thử và xác minh Version 3.1

- **Kiểm thử Python (`python3.12 -m unittest discover`):** **53/53 bài pass**, gồm 6 bài kiểm thử mới cho AI ngoại tuyến ([test_offline_companion.py](../model/test_offline_companion.py)).
- **Kiểm thử Edge Function (`node --test`):** **6/6 bài pass** cho `scenario-branch` và `voice-companion`.
- **Frontend (`tsc --noEmit` & `npm --prefix frontend run build`):** 0 lỗi TypeScript, build Vite thành công.
- **Kiểm thử Gemini API thật:** Gọi `companion.reply('con muốn xem anime', 'vi', [], [], allow_online=True)` với `GEMINI_API_KEY` và `gemini-3.5-flash-lite` trả về phản hồi tiếng Việt tự nhiên với `provider='gemini'`.
- **Kiểm tra dung lượng:** Toàn bộ mã nguồn bổ sung trong Version 3.1 chỉ chiếm khoảng ~50 KB; phần dung lượng ~18,1 GB trên máy Windows thuộc về bộ công cụ Android (`backend/models/android-toolchain`, gồm `android-user` 12,5 GB và `sdk` 5,4 GB) cùng các model giọng nói/STT đã có từ trước.


# EVE — Version 3.2

## Phạm vi Version 3.2

- AI Router ưu tiên câu hướng dẫn cố định khi trẻ cần hỗ trợ, sau đó dùng Offline Companion Việt–Anh theo luật. AAC và tình huống đi theo nội dung có sẵn. Backend trả `onlineAi: false` và từ chối bật; hai endpoint Edge cũ trả `410` trong mã nguồn. [Router](../model/companion.py) · [Backend hội thoại](../backend/chat_store.py)
- Phụ huynh có thể bật riêng lịch sử sử dụng, lưu hội thoại, đồng bộ hồ sơ và đồng bộ hội thoại. Đồng bộ hồ sơ cần được bật trên từng thiết bị và gắn với tài khoản Supabase. SQLite nâng cấp `device_events.card_ids` với danh sách rỗng cho các bản ghi cũ. AAC lưu tối đa năm mã thẻ theo đúng thứ tự, kể cả thẻ lặp. Luyện nói lưu mã thẻ mẫu. Đồng bộ chỉ gửi sự kiện tổng hợp theo lượt, còn danh sách mã thẻ giữ cục bộ. [Workspace](../backend/workspace.py) · [Đồng bộ](../backend/workspace_sync.py)
- Android hỗ trợ backend SQLite qua Chaquopy hoặc proxy đến laptop. Bản dựng độc lập có clip AAC và luồng nhập chữ. Runtime và model STT/TTS động chưa đóng gói. APK trên ARM64 4 GB RAM, micro, p95 AAC, cài sạch ở chế độ máy bay và đồng bộ ba thiết bị trên Supabase production còn chờ nghiệm thu.

## Benchmark Qwen trên Windows

Tám câu chữ giả lập Việt–Anh. llama.cpp b9000 chạy CPU, bốn luồng, context 1024, tối đa 120 token đầu ra, temperature 0. Thời gian đo từ lúc gửi yêu cầu đến khi nhận xong phản hồi. RAM là peak working set của riêng llama-server.

| Bộ xử lý | Khớp từ khóa | Trung vị | Lâu nhất | RAM đỉnh |
| --- | ---: | ---: | ---: | ---: |
| Qwen3-0.6B Q4_K_M | 6/8 | 0,66 s | 1,44 s | 803 MiB |
| Qwen2.5-0.5B-Instruct Q4_K_M | 4/8 | 0,73 s | 3,12 s | 511 MiB |
| Offline Companion | 3/8 | 0,35 ms | 5 ms | Chưa đo |

Qwen3 trả lời vòng lặp về mưa và dùng sai sở thích. Qwen2.5 nhầm người trong câu hỏi nối tiếp. Điểm từ khóa dùng để sàng lọc. Cả hai Qwen chỉ chạy trong bộ đo trên PC. [Script](../scripts/check_companion_quality.py) · [Qwen3 Q4](https://huggingface.co/lmstudio-community/Qwen3-0.6B-GGUF) · [Qwen2.5 Q4](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) · [llama.cpp b9000](https://github.com/ggml-org/llama.cpp/releases/tag/b9000)

## Kiểm tra bản cập nhật

Python 3.12 đạt 46 bài kiểm thử. Hai bài kiểm thử endpoint Edge, TypeScript và build Vite đều đạt.

## Lộ trình

- 3.3 dự kiến thống kê theo thẻ, ôn từ ngắt quãng và kế hoạch học thích ứng. 3.4 dự kiến Smart AAC, tạo thẻ, biên tập tình huống và thử trợ lý phụ huynh. GPT-5.4 mini là ứng viên thử nghiệm riêng với dữ liệu giả lập. Trước khi xử lý dữ liệu cá nhân của trẻ, đánh giá điều khoản, giới hạn lưu giữ và ZDR trong trường hợp áp dụng. [Hướng dẫn OpenAI cho ứng dụng phục vụ người dưới 18 tuổi](https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance)

# EVE — Version 3.3

Cập nhật ngày 03/12/2026.

## Adaptive Learning

- **Kế hoạch ôn từ.** Mỗi ngôn ngữ có tối đa 5 thẻ mỗi ngày. EVE chọn thẻ đến hạn trước, sau đó đến thẻ chưa ôn đã xuất hiện nhiều hơn trong câu AAC hoặc lượt luyện nói trong 7 ngày gần nhất. Các thẻ còn lại theo thứ tự bộ thẻ. Kế hoạch bỏ qua thẻ ẩn và thẻ thiếu nhãn ở ngôn ngữ đang chọn.
- **Ôn ngắt quãng.** **Ôn lại** đặt hạn ngày kế tiếp. **Con nhớ rồi** đặt 2 ngày ở lần đầu, sau đó gấp đôi khoảng trước đến tối đa 30 ngày. SQLite giữ một lượt cho mỗi thẻ, ngôn ngữ và ngày. Gửi lại cùng lượt giữ nguyên kết quả. Yêu cầu ôn sớm không đổi lịch. Khi tắt lưu lịch sử, trẻ vẫn ôn thử trong phiên.
- **Tiến độ qua PIN.** Bảng hôm nay hoặc 7 ngày đếm số lần thẻ xuất hiện trong câu AAC, lượt luyện nói và lượt ôn. Câu dùng lặp một thẻ được cộng theo số lần xuất hiện. Giãn lịch dựa vào lựa chọn ôn của trẻ. Kết quả STT và số lượt dùng thẻ chỉ phản ánh hoạt động.
- **Dữ liệu cục bộ.** Backend tự tạo bảng `device_card_reviews` và dùng lại `device_events.card_ids` từ 3.2. Lượt cũ thiếu mã thẻ vẫn được tính trong thống kê tổng. Xóa lịch sử trên máy xóa lượt ôn và hạn ôn. Cổng Supabase hiển thị thống kê tổng đã đồng bộ, còn chi tiết từng thẻ và lịch ôn nằm trên backend ghi nhận. [Bộ lập lịch](../backend/adaptive_learning.py) · [Màn ôn từ](../frontend/src/VocabularyReview.tsx)

## Benchmark riêng trên Windows

Tám câu chữ giả lập về dịch từ, toán, kể chuyện và yêu cầu hỗ trợ. Dùng `py -m scripts.check_companion_quality --suite learning` cho Offline Companion hoặc thêm `--model` để đo Qwen qua llama.cpp b9000. Cấu hình CPU 4 luồng, context 1024.

| Bộ xử lý | Khớp từ khóa | Trung vị | Lâu nhất | RAM đỉnh tiến trình |
| --- | ---: | ---: | ---: | ---: |
| Qwen3-0.6B Q4_K_M | 5/8 | 0,94 s | 1,47 s | 829 MiB |
| Qwen2.5-0.5B-Instruct Q4_K_M | 4/8 | 0,75 s | 3,30 s | 515 MiB |
| Offline Companion | 6/8 | 0,15 ms | 8,1 ms | Chưa đo |

Qwen3 thêm một từ dịch sai dù câu trả lời khớp từ khóa. Qwen2.5 dịch sai “chuối” và “water”. Offline Companion đưa lời hướng dẫn trong hai ca cần người chăm sóc, nhưng bỏ sót bài toán có lời văn. Đây là bộ đo từ khóa trên Windows. Qwen chạy riêng trong công cụ benchmark.

## Kiểm tra và nghiệm thu

- Python 3.12 đạt 49 bài. Hai bài Edge, TypeScript và build Vite đều đạt.
- Nâng cấp SQLite từ schema 3.2 giữ nguyên lượt AAC theo thẻ. Hạn ôn vẫn được đọc đúng sau khi khởi động lại backend.
- Chrome ở khung 375 px với backend Python và SQLite tạm đã qua luồng ôn thử, mở bằng PIN, bật lưu lịch sử, gửi hai lựa chọn ôn, xem thống kê và mở lại kế hoạch giữ nguyên tiến độ.
- APK độc lập trên ARM64 4 GB, STT/TTS động, hiệu năng điện thoại và Supabase production chờ nghiệm thu. Version 3.4 tiếp tục lộ trình Smart AAC, Smart Card, Scenario Studio và thử trợ lý phụ huynh khi đủ điều kiện.

# EVE — Version 3.4

Cập nhật ngày 03/12/2026.

## Tính năng

- **Smart AAC.** Xếp tối đa 3 gợi ý theo ngữ cảnh đuôi dài nhất, tối đa 3 thẻ. Khi cùng độ dài, xếp theo tần suất có trọng số ưu tiên lượt gần đây. Backend đọc tối đa 256 câu AAC đã phát trong 30 ngày và chỉ dùng lịch sử khi tài khoản đã đăng nhập và phụ huynh bật lưu. Chế độ khách có gợi ý theo luật. Hàng gợi ý dùng thao tác chạm thẻ của bảng chính và giữ thứ tự bảng. [Backend Smart AAC](../backend/smart_aac.py)
- **Scenario Studio.** Phụ huynh nhập lời thoại, chọn đúng 2 thẻ trả lời và 1–2 thẻ kết thúc. Backend kiểm tra cấu trúc, thẻ đang hiển thị và bản dịch tiếng Anh nếu có. Bản nháp yêu cầu thao tác **Mở cho trẻ**. Sửa một tình huống đã mở đưa bản sửa về bản nháp. Trẻ đi theo nhánh đã soạn. Tình huống có thẻ đang ẩn sẽ không xuất hiện phía trẻ. SQLite nâng cấp tự động và lưu tối đa 12 tình huống trên backend hiện tại. [Trình soạn](../frontend/src/ScenarioStudio.tsx) · [Workspace](../backend/workspace.py)
- **Smart Card.** MobileNet V2 chạy trên CPU trong trình duyệt/WebView. Mô hình kèm bản dựng, tải khi bấm **Gợi ý nhãn từ ảnh**, và chỉ gợi ý các nhóm đồ vật đã ánh xạ Việt–Anh. Phụ huynh duyệt, sửa rồi lưu. Phân tích ảnh chạy cục bộ. Ảnh đã lưu có thể đồng bộ khi bật quyền đồng bộ bộ thẻ. [Mô hình đóng gói](../frontend/public/vision/) · [MobileNet cho TensorFlow.js](https://www.tensorflow.org/js/models)
- **Nhận xét tiến độ.** So sánh số ngày ghi nhận hoạt động trong hai khoảng 7 ngày và nêu thẻ AAC được dùng nhiều. Số liệu mô tả hoạt động trên backend. Tính năng dùng dữ liệu cục bộ của Góc phụ huynh có PIN.

## Kiểm tra và nghiệm thu

- Python 3.12 đạt 52 bài, gồm quyền dùng lịch sử AAC, xếp ngữ cảnh, vòng đời tình huống và thống kê ngày. Hai bài Edge, TypeScript và build Vite đều đạt.
- Chrome 375 px với SQLite tạm và truy cập loopback đã qua chọn gợi ý AAC, giữ thứ tự bảng, lưu nháp, mở tình huống, hoàn tất nhánh phía trẻ, phân tích ảnh chuối và lưu thẻ sau duyệt.
- Nâng cấp thử từ schema 3.3 giữ nguyên hồ sơ khi thêm cột tình huống. Tệp mô hình và giấy phép MobileNet đi kèm chiếm khoảng 14,1 MB.
- Script build Android hoàn tất bước build web rồi dừng vì máy thiếu `gradle.bat`. Chưa có APK 3.4 mới.
- APK trên ARM64 4 GB, STT/TTS động trên APK độc lập và đồng bộ trên Supabase production còn chờ nghiệm thu. Thử trợ lý phụ huynh qua Cloud AI phụ thuộc điều kiện xử lý dữ liệu. Qwen hiện nằm trong luồng nghiên cứu benchmark.
# EVE — Version 3.5

**03/12/2026** · Tối ưu Android và chuẩn bị nghiệm thu triển khai.

- **Android độc lập.** Khôi phục build Gradle 8.14.4. APK debug 3.5 (`versionCode 4`) hỗ trợ `arm64-v8a` và `x86_64`. Vosk và Piper qua Sherpa-ONNX xử lý giọng Việt–Anh trên máy. Tải model theo ngôn ngữ khi cần. APK giữ dữ liệu SQLite khi nâng cấp và dùng cùng giao diện cho chế độ độc lập và LAN. Offline Companion tiếp tục phản hồi theo luật. [Hướng dẫn build](../README.md#build-android-trên-windows) · [Adapter Android](../android/app/src/main/java/vn/eve/language/OfflineSpeech.kt)
- **Quyền riêng tư.** Thao tác xóa lịch sử có xác nhận PIN. SQLite lưu mốc xóa khi đã bật đồng bộ hồ sơ. RPC Supabase xóa những lượt thuộc tài khoản trước hoặc tại mốc và chặn bản sao gửi lại chúng. Mốc được gửi khi kết nối lại. Ảnh dùng để gợi ý nhãn được xử lý cục bộ; ảnh đã lưu có thể đồng bộ cùng thẻ. Bản nháp và nội dung tình huống đã mở lưu trên backend đang dùng. [Migration](../supabase/migrations/20261203000000_device_history_deletions.sql) · [Luồng UC-20–23](Draft.md#76-gợi-ý-aac-soạn-tình-huống-smart-card-và-nhận-xét-uc-2023)
- **Khả năng truy cập.** Bổ sung liên kết bỏ qua điều hướng, tăng vùng chạm ở điều hướng và phát lại giọng, duy trì chiều rộng tối thiểu của cột thẻ và áp dụng cỡ chữ Android cho WebView.

### Kết quả kiểm thử 3.5

- **APK.** `../pc-apk`, 362.348.518 byte. SHA-256 `b25b5c5e261795e3cf46b16f2b0f2215212f56cb189bfc56f63ecc0da58effdf`.
- **Hồi quy.** 55 bài Python, 2 bài Edge, TypeScript và Vite build đều đạt. PostgreSQL cục bộ chạy cả 5 migration; kiểm tra cô lập hai tài khoản, truy cập ẩn danh, gửi lặp, xóa và chặn gửi lại lịch sử cũ. Backend cũng qua kiểm thử xóa khi mất mạng rồi gửi mốc khi kết nối lại. [Kiểm thử RLS](../scripts/check_supabase_rls.mjs)
- **Android AVD.** Bản debug 3.5 chạy độc lập trong chế độ máy bay trên x86_64 API 34, RAM 4 GB. AAC p95 từ chạm mô phỏng đến cập nhật khung hình 111,9 ms (14 lượt). Không tràn ngang tại 100% và 200% trên viewport 412 CSS px. WAV tổng hợp cho hai câu tiếng Việt có WER 50% và 25%; hai câu tiếng Anh đạt 0%. Một lần đo PSS tiến trình là 395.971 KiB. [Ảnh màn hình](evidence/eve-35-aac-avd.png) · [Ma trận kiểm thử](Draft.md#83-kiểm-thử-và-giới-hạn)
- **Smart AAC.** Tập giả lập kiểm tra theo thời gian, Top-1 60,3%, Top-3 78,2% trên 78 dự đoán. Có thể tránh 29/41 lần chuyển chủ đề với giả định bộ lọc đang bật; backend p95 1,95 ms. [Kịch bản đo](../scripts/benchmark_smart_aac.py)
- **Smart Card.** Chrome PC gán đúng 3/6 mẫu trong phạm vi, từ chối 6/6 mẫu ngoài phạm vi, p95 sau tải model 4.607 ms, heap JavaScript lấy mẫu tối đa 54 MiB. [Kịch bản đo](../scripts/benchmark_smart_card.mjs)

Các số đo Android dùng bản debug 3.5 trước lần chỉnh câu xác nhận xóa lịch sử. APK bàn giao đã được build lại và kiểm tra metadata, ABI, model đóng gói, nội dung thông báo và SHA-256. Lượt cài sạch lặp lại bị gián đoạn lúc AVD khởi động.

### Còn chờ nghiệm thu

- Máy thật ARM64 4 GB, micro và giọng người nói thật, TalkBack, độ tương phản và toàn bộ vùng chạm, độ trễ và bộ nhớ trên máy thật.
- Supabase production trên hai Android và web, gồm đổi quyền và xóa lịch sử trong lúc thiết bị khác offline. Chưa áp dụng migration 3.5 lên dự án thật.
- Smart Card cần bộ ảnh đại diện và đo tỷ lệ phụ huynh chấp nhận gợi ý. Smart AAC cần đo số thao tác trong phiên sử dụng thực tế.

# EVE — Version 3.6

**03/12/2026** · Speech Intelligence & Quality Assurance · Advanced MVP / Pre-Beta.

- **APK bàn giao** `../pc-apk`, `versionName 3.6`, `versionCode 5`, `arm64-v8a` và `x86_64`. Dung lượng 362.348.510 byte. SHA-256 `23993a266cdb7df7f812365812914bbcfdc5998e52b3396c1464380efae5a8ce`.
- **APK nghiên cứu** `../pc-apk`, 388.777.889 byte. SHA-256 `5b75c95d268703c3a8e51cb1fdc2b1ea00c6c33c30eb0f947f10a76c8608d959`. Zipformer VI INT8 chỉ có trong bản debug thử nghiệm. Vosk VI/EN và Piper VI/EN vẫn là mặc định. Dùng tài khoản cục bộ giả lập cho nghiên cứu. [Hướng dẫn build](../README.md#build-android-trên-windows)
- **Bản bàn giao trên AVD.** Cài sạch và chạy ở chế độ máy bay, xác nhận checksum của APK đã cài. AAC lượt đầu 185,8 ms, p95 68,1 ms qua 100 lượt mô phỏng sau đó. Clip đầu 441,8 ms, p95 sau đó 8,6 ms. Viewport 412 CSS px không tràn ngang ở 200%. API loopback trả 403 khi thiếu cookie. Dịch vụ TalkBack kết nối thành công trên AVD. [Ảnh AVD](evidence/eve-36-aac-avd.png) · [Ma trận kiểm thử](Draft.md#83-kiểm-thử-và-giới-hạn)
- **So sánh giọng nói.** Bản nghiên cứu chạy cùng tám WAV tiếng Việt tổng hợp. WER/CER là 50,0%/49,4% với Vosk và 16,7%/9,9% với Zipformer. Zipformer vẫn nhận nhầm các câu ngắn, gồm “Đau”, “Không muốn” và “Đi vệ sinh”. [Kịch bản](../scripts/check_android_offline.mjs)
- **Smart AAC và Smart Card.** Trigram và Smart AAC đạt Top-1 60,3%, Top-3 78,2%. Ứng viên thêm ngữ cảnh lịch giả lập giảm Top-1 còn 52,6%, nên giữ xếp hạng hiện tại. Smart Card thử 48 ảnh biến thể từ 12 ảnh nguồn, đúng 8/12 ca trong phạm vi và từ chối 36/36 ca ngoài phạm vi. [Phương pháp và giới hạn](Draft.md#83-kiểm-thử-và-giới-hạn)
- **Đồng bộ và hồi quy.** Đồng bộ hội thoại kiểm tra lại chủ tài khoản trước khi gọi Supabase. Năm migration chạy trên PostgreSQL cục bộ. Đã kiểm tra xóa thống kê riêng với xóa văn bản, WAV và sở thích, chặn mốc xóa tương lai và giữ yêu cầu chờ khi đổi tài khoản. 58 bài Python, 2 bài Edge, TypeScript và Vite đều đạt. [Kiểm thử RLS](../scripts/check_supabase_rls.mjs)

**Chờ nghiệm thu.** Android ARM64 RAM 4 GB, nâng cấp thực tế, micro, TalkBack toàn luồng, RAM đỉnh, CPU và pin. Supabase demo/production cần chạy ba thiết bị với dữ liệu giả lập, đo mất mạng dài ngày, độ lệch đồng hồ và xóa đồng thời. Custom Vision, mở rộng Smart AAC và Knowledge Engine nằm trong đề xuất 3.7. [Checklist và roadmap](Draft.md#91-nghiệm-thu-version-36)

# EVE — Version 3.7

**08/12/2026** · Custom AI & Knowledge Intelligence · Advanced MVP / Pre-Beta.

- **APK bàn giao.** `../pc-apk`, Version 3.7 (`versionCode 6`), 362.365.210 byte, ABI `arm64-v8a` và `x86_64`. SHA‑256 `bc984bbe5e9c9adf86be60f364b5956984537243e247127c10285f99149c92c2`.
- **Nâng cấp và giao diện trên AVD.** Đã cài đè 3.6 → 3.7 ở chế độ máy bay, đối chiếu SHA‑256 của APK đã cài và đọc lại hồ sơ, thẻ, lịch, quyền lưu và lượt AAC giả lập. Kho tri thức trả lời được trên thiết bị. Mic và STT giả lập xác nhận bỏ bản ghi không gửi lượt hội thoại và chỉnh câu chỉ gửi văn bản đã xác nhận. [Ảnh AVD](evidence/eve-37-voice-avd.png) · [Kịch bản nâng cấp](../scripts/check_android_upgrade.mjs)
- **Knowledge Engine.** 30 mục đã duyệt nội bộ thuộc 10 chủ đề, đóng gói trong APK và backend. Truy xuất câu hỏi mẫu Việt–Anh và TF‑IDF giới hạn cho một số câu kiến thức. Câu trả lời có ID, ý định và nguồn; câu vượt phạm vi trả về Offline Companion. Benchmark giữ riêng đúng 11/23 câu trong phạm vi và từ chối 12/12 câu ngoài phạm vi. [Kho tri thức](../model/knowledge.json) · [Phép đo](../scripts/benchmark_knowledge.py)
- **Xác nhận lời nói.** Bản chép lời từ mic có thể nghe, sửa hoặc bỏ trước khi gửi. Khi sửa, lượt hội thoại nhận văn bản đã xác nhận. Vosk vẫn mặc định và EVE giữ nguyên đối sánh bằng kết quả STT trong luyện nói. Kịch bản QA hỗ trợ WAV của người lớn đã đồng ý và báo riêng nhóm câu thiết yếu. [Phép đo Android](../scripts/check_android_offline.mjs)
- **Smoke test trên APK bàn giao.** Kích hoạt clip 12/12 lần chạm AAC; Vosk hoạt động ở cả hai ngôn ngữ với WAV Piper tổng hợp. Trùng khớp nhóm câu thiết yếu 0/4 tiếng Việt và 0/1 tiếng Anh. [Chi tiết phép đo](Draft.md#83-kiểm-thử-và-giới-hạn)
- **Custom Vision.** Huấn luyện đầu softmax 16 lớp trên embedding MobileNet V2, từ 64 ảnh minh họa gốc tách theo nguồn. Đã export và kiểm tra trọng số TF.js Float32. Trên test giữ riêng, đầu EVE đúng 5/16 và từ chối 6/8; MobileNet hiện tại đúng 2/16 và từ chối 7/8. Giữ MobileNet hiện tại cho Smart Card. [Model Card](../ai/vision/MODEL_CARD.md) · [Dataset Card](../ai/vision/DATASET_CARD.md)
- **Smart AAC nghiên cứu.** Ngữ cảnh 1–3 thẻ học trên train, chọn trọng số trên validation rồi so trên 159 tiền tố test. Xếp hạng 3.6 đạt Top‑1/3 44,0%/88,1%; ứng viên đạt 42,8%/88,7%. Giữ xếp hạng mặc định. [Kịch bản](../scripts/benchmark_aac_interpolation.py)
- **Hồi quy.** 61 bài Python, hai bài Edge, TypeScript và Vite đều đạt. PostgreSQL cục bộ áp dụng năm migration, kiểm tra RLS và cơ chế xóa thống kê, hội thoại, WAV và sở thích. [Kiểm thử RLS](../scripts/check_supabase_rls.mjs)

**Chờ nghiệm thu.** ARM64 RAM 4 GB, micro và giọng thật, TalkBack toàn luồng, CPU/pin/RAM đỉnh, chất lượng Vision trên ảnh chụp độc lập và đồng bộ ba thiết bị qua Supabase demo. [Checklist 3.7](Draft.md#91-nghiệm-thu-version-37)

# EVE — Version 3.8

**08/12/2026** · Parent Intelligence & Personalized Learning · Advanced MVP / Pre-Beta.

- **APK bàn giao.** `../pc-apk`, `versionName 3.8`, `versionCode 7`, 362.507.770 byte, ABI `arm64-v8a` và `x86_64`. SHA-256 `5a1086763ec1d1b4910f664dd578b7476f62ec38365e36e4d9f05323ef1a1edb`.
- **Kế hoạch học.** Gợi ý theo tuần từ mục tiêu, lịch ôn và lượt đã cho phép lưu. Bản nháp có thể sửa riêng. Phụ huynh dùng PIN để duyệt hoặc ngừng áp dụng. Trẻ vẫn có thể dùng toàn bộ bảng AAC.
- **Lịch và tình huống.** Lịch trực quan hỗ trợ tối đa tám bước và dùng lại ảnh thẻ. Bốn tình huống Việt–Anh có thể sao chép, chỉnh sửa và duyệt.
- **Tiến độ.** Thêm so sánh hai khoảng bảy ngày và CSV ngoại tuyến trong Góc phụ huynh. Android cho chọn nơi lưu. Báo cáo thể hiện hoạt động trong ứng dụng.
- **Giọng nói và tri thức.** Thêm nút nói lại, sửa và chuyển sang AAC. Giữ 30 mục tri thức, mở rộng lên 182 câu mẫu. Bộ hồi quy đã biết tăng từ 11/23 lên 15/23 câu đúng, vẫn bỏ qua 12/12 câu ngoài phạm vi. Còn tám ca trong phạm vi chưa tìm đúng. [Benchmark](../scripts/benchmark_knowledge.py)
- **Kiểm thử.** 64 bài Python, hai bài Edge, TypeScript và Vite đều đạt. Cả năm migration và RLS đạt trên PostgreSQL cục bộ. [Đặc tả và ma trận](Draft.md#83-kiểm-thử-và-giới-hạn)
- **Android 3.8 trên AVD.** Cài đè từ 3.7 ở chế độ máy bay và đối chiếu SHA-256 của APK. Hồ sơ, thẻ, lịch, quyền lưu và lượt AAC giả lập được giữ lại. Đã kiểm tra các luồng kế hoạch, lịch, thư viện, chuyển AAC và tệp CSV đã ghi vào Downloads. [Ảnh AVD](evidence/eve-38-parent-avd.png)

**Chờ nghiệm thu.** Cài sạch ARM64 RAM 4 GB, micro và TalkBack toàn luồng, RAM đỉnh/CPU/pin và đồng bộ ba thiết bị với Supabase demo. [Checklist 3.8](Draft.md#91-nghiệm-thu-version-38)

## Kiểm thử bổ sung 3.8

- **Knowledge Engine.** Trên bộ 36 câu viết mới, truy xuất đúng 1/24 trong phạm vi, bỏ qua 23 câu trong phạm vi và 12/12 ngoài phạm vi. Bộ hồi quy 3.7 giữ mốc 15/23 và 12/12. [Kịch bản](../scripts/benchmark_knowledge.py)
- **Truy xuất ngữ nghĩa PC.** Thử Qwen3-0.6B Q4_K_M với llama.cpp cục bộ, chốt ngưỡng trên bộ hồi quy cũ. Trên bộ câu viết mới, ứng viên đạt 1/24 trong phạm vi và bỏ qua 12/12 ngoài phạm vi. Knowledge Engine 3.8 tiếp tục dùng bộ truy xuất đã bàn giao. [Phương pháp và số liệu](Draft.md#thử-truy-xuất-ngữ-nghĩa)
- **Smart AAC.** Ghép đủ 12 câu Việt–Anh ở cả ba cách chọn trên APK 3.8. Danh sách tất cả cần 42 lượt chạm và 32 lượt cuộn, lọc chủ đề cần 70 và 22, lọc kèm gợi ý cần 55 và 16. [Phương pháp và bảng số liệu](Draft.md#thao-tác-aac-và-ảnh-chụp)
- **Vision.** Trên sáu ảnh thuộc nhóm táo, chuối và bánh mì, MobileNet gán đúng 2/6, đầu phân lớp nghiên cứu đúng 0/6. Cả hai bỏ qua 3/3 mẫu ngoài phạm vi. Ảnh có ghi nguồn, giấy phép và SHA-256. [Danh mục ảnh](../ai/vision/photos_manifest.json) · [Kết quả](../ai/vision/photos_metrics.json)

**Hạng mục còn mở.** Cần tập huấn luyện ảnh chụp tách nguồn khỏi tập kiểm tra, WAV từ người lớn đã đồng ý, thiết bị ARM64 RAM 4 GB để kiểm tra micro và TalkBack, cùng dự án Supabase demo để đo đồng bộ ba thiết bị. [Checklist](Draft.md#91-nghiệm-thu-version-38)

# EVE — Version 3.9

**09/12/2026** · Cloud & Controlled Pilot · Pre-Beta.

- **APK.** `../pc-apk`, `versionName 3.9`, `versionCode 8`, 362.516.432 byte, ABI `arm64-v8a` và `x86_64`. SHA-256 `9ae0835a54ab6806ce81d3775b0fc5446f65e90aa975708d24b48420cc6ca26d`.
- **Realtime.** Web phụ huynh nhận tín hiệu phiên bản theo tài khoản pilot, sau đó nạp thẻ, lịch và thống kê qua PostgREST có RLS. Khi WebSocket mất kết nối, Web tự tải định kỳ. Thao tác lưu trên Web đối chiếu phiên bản đã đọc để phát hiện ghi đè. [Web phụ huynh](../frontend/src/CloudParent.tsx)
- **Storage.** Ảnh pilot chuyển sang bucket riêng tư theo SHA-256. Web dùng URL ký 180 giây và Android giữ JPEG đã xác minh trong SQLite. Thẻ inline của 3.8 vẫn được đọc. Đã thử tải ảnh, gửi lại khi lần ghi hồ sơ lỗi và tải xuống sau khi nối lại qua ba phiên SQLite mô phỏng. [Migration](../supabase/migrations/20261208000000_controlled_pilot.sql) · [Kiểm thử](../backend/test_workspace_photos.py)
- **Nghiệm thu.** 65 bài Python, hai bài Edge, TypeScript và build web đạt. Sáu migration chạy trên PostgreSQL cục bộ. RLS chặn tài khoản khác đọc ảnh hoặc tín hiệu, chặn phiên ẩn danh đọc ảnh và chặn tải ảnh mới sau khi thu hồi pilot. [Kiểm thử RLS](../scripts/check_supabase_rls.mjs)
- **Android.** Đã đối chiếu SHA-256 của APK cài đè 3.8 → 3.9 trên AVD x86_64 trong chế độ máy bay. Hồ sơ, thẻ riêng, lịch, quyền lưu và lượt AAC giả lập đều còn đủ. Kho tri thức chạy ngoại tuyến. [Kịch bản nâng cấp](../scripts/check_android_upgrade.mjs)
- **Pilot.** Quản trị bật từng tài khoản demo và có quy trình chạy bằng hồ sơ giả lập. Đã cung cấp smoke test trên dự án Supabase demo với ba phiên của cùng chủ tài khoản và một tài khoản kiểm tra quyền. Chờ dự án demo để chạy Realtime và Storage thật. ARM64 RAM 4 GB, TalkBack và đồng bộ hai máy Android cùng Web vẫn chờ nghiệm thu. [Quy trình và bảng nghiệm thu](Draft.md#92-nghiệm-thu-và-vận-hành-pilot-39)

# EVE — Version 4.0

**09/12/2026** · Ecosystem · Pre-Beta.

- **APK.** `../pc-apk`, `versionName 4.0`, `versionCode 9`, 362.665.989 byte, ABI `arm64-v8a` và `x86_64`. SHA-256 `a61e42b6a2346774aebe00824536523c19926a19a27c859f825738fb57f14a84`.
- **Đa hồ sơ.** Giữ SQLite 3.9 cho hồ sơ chính. Hồ sơ bổ sung có SQLite riêng cho thẻ, lịch, kế hoạch, hội thoại, ôn tập, thống kê, quyền lưu và mốc xóa. Góc phụ huynh có luồng tạo, chuyển, đổi tên và xác nhận xóa hồ sơ. Backend kiểm tra cookie, chủ sở hữu và PIN theo thao tác. [Phân vùng hồ sơ](../backend/profiles.py) · [Kiểm thử API](../backend/test_profiles.py)
- **Supabase và chuyên gia.** Migration thứ bảy thêm bảng theo hồ sơ, RPC cấp và thu hồi quyền, thống kê tổng hợp và đề xuất chờ duyệt. Cổng chuyên gia dùng tài khoản riêng. Đề xuất đã chấp thuận xuất hiện cạnh trình soạn tương ứng trong ứng dụng để phụ huynh dùng khi tạo bản nháp. PostgreSQL cục bộ xác nhận phạm vi từng hồ sơ, mốc xóa, thu hồi quyền, từ chối truy cập bảng ảnh, hội thoại và tín hiệu pilot của chủ hồ sơ. [Migration](../supabase/migrations/20261209000000_ecosystem.sql) · [Kiểm thử RLS](../scripts/check_supabase_rls.mjs)
- **PWA.** Thêm `/?mode=pwa`. Chrome đã tải lại bảng AAC ở chế độ ngoại tuyến, ghép được thẻ và đọc được tệp giọng từ cache. Bộ nhớ đệm thử chứa 63 tài nguyên tĩnh. API phiên và dữ liệu hồ sơ luôn đi qua kết nối riêng. [Kịch bản PWA](../scripts/check_pwa_offline.mjs)
- **Hồi quy.** 67 bài Python, hai bài Edge, TypeScript và Vite đều đạt. Bảy migration và các bài phân quyền chuyên gia, ảnh và mốc xóa đạt trên PostgreSQL cục bộ.
- **Android.** Đã cài đè 3.9 → 4.0 trên AVD x86_64 ở chế độ máy bay và đối chiếu SHA-256 của APK cài đặt. Hồ sơ chính còn thẻ, lịch, lựa chọn lưu và lượt AAC. Kiểm thử tạo, đổi tên, chuyển và xóa hồ sơ giả lập thứ hai đạt. Hồ sơ cũ được khóa lại khi chuyển, dữ liệu thẻ ảnh, lịch và hội thoại được cô lập. [Kịch bản QA](../scripts/check_android_upgrade.mjs)
- **Chờ nghiệm thu.** Android ARM64 RAM 4 GB, micro thật, TalkBack toàn luồng, đăng nhập chuyên gia và quyền ảnh qua Supabase thật, Realtime và đồng bộ hai Android cùng Web. APK trong workspace dùng cấu hình offline. [Checklist 4.0](Draft.md#96-eve-ecosystem-40)

# EVE — Version 4.0.1

**09/12/2026** · Hybrid AI & Standalone Fix · Pre-Beta.

- **APK bàn giao.** `../pc-apk`, 362.648.917 byte, `versionCode 10`, ABI `arm64-v8a` và `x86_64`, chữ ký debug v2 đã xác minh. SHA-256 `d03cc3f846eb58e8faa69e93b1670ef76ce87715c8084bc079fa181ccac4e59c`. Cấu hình Supabase trong build offline để trống. Kiểm tra gói không thấy file `.env` hoặc mẫu khóa bí mật tương ứng.
- **Khởi động.** APK mở thẳng SQLite và backend loopback. LAN mở riêng qua ADB trên bản debug. Tài khoản local vẫn đăng ký và đăng nhập trên APK độc lập khi có cấu hình cloud. Góc phụ huynh hiện dữ liệu SQLite trước khi đồng bộ. [Android](../android/app/src/main/java/vn/eve/language/MainActivity.kt) · [Ma trận](Draft.md#97-eve-401--ổn-định-và-nghiệm-thu)
- **Demo Hybrid.** Thêm gateway chỉ cho tài khoản người lớn đã cấp quyền và các câu hỏi mẫu. Màn hệ thống xác minh PIN, hiện trạng thái từng dịch vụ và nguồn phản hồi. Chế độ tự động và ưu tiên trực tuyến trả lời ngoại tuyến khi gateway không khả dụng. [Thiết lập](../README.md#demo-ai-trực-tuyến-qua-supabase) · [Gateway](../supabase/functions/adult-ai-demo/handler.mjs)
- **Hồi quy.** 70 bài Python, bốn bài kiểm thử Edge, TypeScript, Vite và tám migration/RLS cục bộ đạt. PWA chạy lại trên Chrome mô phỏng mất mạng. Đã kiểm tra đăng ký và đăng nhập local khi bản build có cấu hình Supabase. Kiểm tra API từ chối JWT hoặc quyền demo sai, hết quota, dữ liệu ngoài mẫu và lỗi upstream đã mô phỏng.
- **AVD.** Đã kiểm tra nâng cấp 4.0 → 4.0.1 trong chế độ máy bay với backend LAN và Qwen trên laptop đã dừng. Giữ hồ sơ, thẻ, lịch, quyền lưu và lượt AAC. Bản APK cuối đã đối chiếu SHA-256 trên AVD và đã thử khởi động, tạo hồ sơ và hội thoại ngoại tuyến trong một người dùng Android sạch. Bản thử trước lần điều chỉnh tải Góc phụ huynh đạt p95 AAC 41,8 ms sau lượt đầu và p95 clip 4,6 ms. MobileNet suy luận ảnh quả chuối. Vosk chạy trên WAV do Piper tạo, với WER 54,2% VI và 8,3% EN. [Kịch bản Android](../scripts/check_android_offline.mjs)
- **Chờ nghiệm thu.** Gateway trên dự án Supabase demo, secret của nhà cung cấp AI trên Edge, Android ARM64 thật, micro, TalkBack, RAM đỉnh, CPU, pin và đồng bộ máy thật. Bản 3.9 dự phòng đã được xóa khi thu gọn thư mục xuất APK, hiện thư mục chỉ có `EVE.apk`.
- **Triển khai Cloud · 09/12/2026.** CLI đã liên kết dự án Eve, áp dụng tám migration, triển khai `adult-ai-demo` và cấp quyền tài khoản demo giảng viên. Ba bảng demo đã bật RLS, REST từ chối `anon` và `authenticated`, còn RPC hạn mức chỉ dành cho `service_role`. Endpoint HTTPS trả HTTP 200, `status=ok`, `provider=gemini` với câu mẫu tiếng Việt. [Cách phát hành](../README.md#demo-ai-trực-tuyến-qua-supabase)
- **Sửa PIN phụ huynh Supabase.** API trả token mở Góc phụ huynh dưới dạng chuỗi. Bài hồi quy dùng token này gọi thành công API `parent/system`.
- **Nghiệm thu trên AVD x86_64.** Backend nhúng và SQLite hoạt động với cổng EVE LAN và Qwen trên laptop đã dừng. Cùng một phiên Android nhận `gemini` ở chế độ trực tuyến, sau đó nhận `offline` ở chế độ Tự động và Ngoại tuyến khi Android không còn mạng mặc định. Máy ARM64 thật khi laptop tắt còn chờ nghiệm thu trước khi thay APK phát hành.
- **Cấu hình nhiều nhà cung cấp · 09/12/2026.** Quản trị viên chọn API key, ID model, tên nhà cung cấp và URL HTTPS qua Edge Secrets. Giữ đường OpenAI Responses và bổ sung Chat Completions tương thích. Kiểm thử mô phỏng xác nhận đổi model qua cấu hình, hiển thị đúng nguồn và trả lời cục bộ khi lỗi.
- **APK kiểm thử Cloud.** Đầu ra Gradle chứa Project URL, Publishable Key và bản sửa PIN. Chữ ký APK v2 đã xác minh. Quét APK và các gói Python nhúng không phát hiện tệp môi trường, mẫu khóa riêng hoặc JWT đặc quyền. SHA-256 `6e1875b6d9d0905d2ca2e0b811073291164d67855bb0ad494d86c40ebdb094a3`. `../pc-apk` vẫn là bản offline có SHA-256 ghi ở trên.
- **Script build APK.** Luôn build frontend và Android từ mã nguồn hiện tại. Bản offline mặc định xuất `../pc-apk`. Đã xác minh `-StageOnly` xuất APK Cloud với tên `EVE.apk` trong đầu ra kiểm thử. Phát hành qua `-PublishVerifiedSha256` kiểm tra mã SHA-256 trước khi thay file. Lần gọi demo thật gần nhất trả HTTP 503 dù kiểm tra kết nối báo đã cấu hình, nên bản Cloud vẫn ở đầu ra kiểm thử.

# EVE — Version 5.0

**09/12/2026** · Hybrid AI & Cloud Sync · Đang nghiệm thu phát hành.

- Android `versionName 5.0`, `versionCode 11`. Có lưu phiên mã hóa bằng Android Keystore và khôi phục hồ sơ đã bật đồng bộ khi đăng nhập cùng tài khoản Supabase.
- Migration thứ chín `20261210000000_v5_sync.sql` đã áp dụng trên Eve. Thêm ghi snapshot có kiểm tra revision, `eve_vocab_reviews` theo tài khoản/hồ sơ và trigger mốc xóa chống gửi lại dữ liệu cũ. [Migration](../supabase/migrations/20261210000000_v5_sync.sql)
- Kế hoạch tuần có mục **Gợi ý tập giao tiếp**, dùng câu mẫu tĩnh, PIN phụ huynh và nguồn trực tuyến hoặc ngoại tuyến rõ ràng. Gateway bổ sung retry có giới hạn và log upstream đã lọc. Edge Logs của đợt 5.0 ghi Gemini 503 và timeout. Auth và dữ liệu vẫn hoạt động độc lập. Các lượt 503 lịch sử thiếu mã upstream để phân loại từng lượt.
- Bản Hybrid kiểm thử ở `android/app/build/outputs/eve/EVE.apk`. Bản phát hành `../pc-apk` vẫn là 4.0.1 offline, chờ nghiệm thu trên điện thoại thật trước khi thay. [Quy trình phát hành](../README.md#demo-ai-trực-tuyến-qua-supabase)
- **Kết quả đồng bộ thật.** Hai SQLite độc lập xác nhận A → Supabase → B với thẻ và review, rồi B → A với thay đổi thẻ. Đạt mô phỏng mất kết nối, phục hồi hàng đợi, phát hiện sửa đồng thời và chọn bản giữ, cách ly hai tài khoản qua RLS và khôi phục vào cơ sở mới. Đây là thử nghiệm backend, chưa phải kiểm thử đồng bộ giữa hai Android.
- **AI và phiên Android.** APK trên AVD nhận gợi ý chờ đến lượt từ Gemini thật. AAC và gợi ý ngoại tuyến hoạt động khi Android không còn mạng. Phiên còn sau khi dừng và mở lại ứng dụng. Hai lượt gợi ý chọn đồ vật sau khi nối mạng lại chưa nhận phản hồi trực tuyến từ Gemini.
- **Cài lại Android.** Gỡ APK, cài lại trên AVD sạch dữ liệu app, đăng nhập và khôi phục thẻ cùng review. Đổi sang tài khoản QA khác trả 0 thẻ riêng. Đăng nhập lại tài khoản trước tải đúng bản thẻ đã sửa. Phép thử song song giữa hai Android còn mở vì WebView không khởi động trên user Android thứ hai của AVD.

## EVE 5.0 · Gemini routing và Free tier

- Gemini Models API trả về chính xác `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemma-4-26b-a4b-it`, `gemma-4-31b-it` và `gemini-4-hydrogen` cho key của Eve. Gateway dùng API native và ghi log ID yêu cầu, ID từ `modelVersion`, HTTP, thời gian, số lượt thử và trạng thái dự phòng.
- Migration 10 (`20261210010000_ai_routing_quota.sql`), Migration 11 (`20261210020000_add_flash_lite_31_fallback.sql`) và Migration 12 (`20261210030000_optional_secondary_model_limits.sql`) đã áp dụng trên dự án Eve cùng bản deploy mới nhất của `adult-ai-demo`. Gateway hỗ trợ 6 Secrets (`AI_API_KEY`, `EVE_AI_PROVIDER`, `EVE_AI_MODEL`, `EVE_AI_FALLBACK_MODEL`, tùy chọn `EVE_AI_SECONDARY_FALLBACK_MODEL` và `EVE_AI_ADVANCED_MODEL`), giới hạn tối đa **3 lượt upstream/yêu cầu**, không gắn `thinkingConfig` cho Gemma và giữ `gemma-4-31b-it` ở trạng thái tắt vì timeout > 15,5 giây khi thử thật. Biến tùy chọn thiếu/sai không ảnh hưởng cặp Flash Lite. Migration đồng bộ số 9 tiếp tục phục vụ dữ liệu. [Chi tiết routing](Draft.md#99-gemini-routing-và-free-tier)
- Đính chính định hướng **VoiceBot cho trẻ 3+**: kiểm tra lịch sử Git (`6deb16b` → `d9a36c3`) phát hiện bản 4.0 đã thêm ô nhập văn bản (`.v2-chat-composer`) và bong bóng hội thoại (`.v2-chat-feed`) vào [VoiceChat.tsx](../frontend/src/VoiceChat.tsx). Đã khôi phục thiết kế **ưu tiên giọng nói** nguyên bản của Version 3.0: trẻ chỉ chạm nút lớn **Bắt đầu nói** / **Gửi câu nói**, nhận phản hồi qua TTS ngay sau Vosk STT, có nút **Dùng thẻ AAC** và phát lại lời tự động khi chưa nghe rõ; loại bỏ hoàn toàn ô nhập chữ/bong bóng chat khỏi màn hình trẻ (`ChatHistory.tsx` sau PIN giữ nguyên bản chữ cho phụ huynh; `voice-companion` khóa HTTP 410 để tuân thủ điều khoản Gemini Free tier & quyền riêng tư trẻ em). Cập nhật tương ứng kịch bản QA trong [check_android_upgrade.mjs](../scripts/check_android_upgrade.mjs).
- Đã xác minh trực tiếp bằng API key hiện tại: `gemini-3.5-flash-lite` trả HTTP 200 (**849 ms**), `gemini-3.1-flash-lite` trả HTTP 200 (**1.951 ms**), `gemma-4-26b-a4b-it` trả HTTP 200 (**11.111 ms**, tiếng Việt đạt), `gemma-4-31b-it` timeout (> **15.538 ms**, không kích hoạt), `gemini-4-hydrogen` trả upstream 503 (**2.630 ms**). Khuyến nghị đặt **ID chữ thường nối gạch ngang** trên Supabase Secrets (`EVE_AI_MODEL=gemini-3.5-flash-lite`, `EVE_AI_FALLBACK_MODEL=gemini-3.1-flash-lite`, tùy chọn `EVE_AI_SECONDARY_FALLBACK_MODEL=gemma-4-26b-a4b-it`, `EVE_AI_ADVANCED_MODEL=gemini-4-hydrogen`).
- Giao diện [SystemStatus.tsx](../frontend/src/SystemStatus.tsx) chuẩn hóa nhãn minh bạch: `AI trực tuyến — Gemini 3.5 Flash Lite`, `AI trực tuyến — Gemini 3.1 Flash Lite`, `AI trực tuyến — Gemma 4 26B`, `AI trực tuyến — Gemini 4 Hydrogen`, `AI ngoại tuyến`, và `Cloud AI tạm thời không khả dụng`.
- Bộ kiểm thử tự động: kiểm tra tĩnh `VoiceChat.tsx`, TypeScript (`tsc --noEmit`), Vite build, **8/8** bài Edge Function, **12 migration** trên PGlite (RLS, phân tách tài khoản, lease 20s, RPM/TPM/RPD, Sync v5), và **51/51** bài Python backend đều đạt (gồm ca trẻ 3+ câu ngắn/chưa rõ và cô lập khi Cloud AI lỗi 503). (Emulator AVD đã dọn ở Mức 1; nghiệm thu điện thoại thật chạy trên bản bàn giao.)
- **APK Hybrid 5.0 (mốc trước khi nâng cấp 5.1).** SHA-256 `55F8F24032FEA3F5B06C965EB62D4AC5CED3C43CA06EDFFC9417D1C8E0E36D98`.

# EVE — Version 5.1

**09/12/2026** · Child-Safe Hybrid VoiceBot · Sẵn sàng nghiệm thu trên điện thoại thật.

- **Child Safety Engine hai phía.** Thêm [child_safety.py](../model/child_safety.py) và nâng cấp Edge Function [voice-companion](../supabase/functions/voice-companion/handler.mjs) cùng Migration #13 [20261210040000_voice_companion_quota.sql](../supabase/migrations/20261210040000_voice_companion_quota.sql) (6 lượt/phút, 60 lượt/ngày UTC theo tài khoản). Đầu vào của trẻ được kiểm duyệt trước khi rời thiết bị (chặn nguy hiểm như lửa/dao/điện, đau/chẩn đoán y tế, PII, prompt injection và chủ đề ngoài độ tuổi); đầu ra Cloud AI được kiểm duyệt độ dài, ngôn ngữ và độ an toàn trước khi chuyển sang Piper TTS; lỗi 503/timeout/mạng hoặc phản hồi không đạt chuẩn tự động quay về Offline AI.
- **VoiceBot 3+ & Cấu hình phụ huynh.** Giữ nguyên giao diện ưu tiên giọng nói của [VoiceChat.tsx](../frontend/src/VoiceChat.tsx) (không khung nhập chữ, không bong bóng chat, giữ Vosk STT, Piper TTS, Offline AI và nút **Dùng thẻ AAC**). Bổ sung cấu hình theo độ tuổi (`3-5`, `6-8`, `9-12`, `13-17`), chế độ AI, độ dài câu, 6 chủ đề giáo dục, giới hạn phút/ngày và 6 bảo vệ bắt buộc không thể tắt trong [ChatHistory.tsx](../frontend/src/ChatHistory.tsx), lưu trong SQLite ([chat_store.py](../backend/chat_store.py)) và đồng bộ cấu hình không nhạy cảm qua [workspace_sync.py](../backend/workspace_sync.py) (không tự đồng bộ bản ghi âm).
- **Tuân thủ điều khoản (lưu ý đồ án).** Triển khai `voice-companion` dùng chung Gemini API trong phạm vi đồ án học thuật phi thương mại theo yêu cầu kiểm thử; trước khi phát hành thực tế/thương mại cho trẻ < 18 tuổi cần chuyển backend Cloud sang model open-weight tự lưu trữ hoặc nhà cung cấp có điều khoản phù hợp với trẻ em.
- **Kiểm thử EVE 5.1.** Kiểm tra tĩnh `VoiceChat.tsx`, TypeScript, Vite build, **9/9** bài Edge Function, **13 migration** trên PGlite (RLS + `eve_voice_companion_access` + Sync v5 + quota), và **52/52** bài Python backend đều đạt (gồm `test_eve51_child_safe_hybrid_voicebot_config_moderation_and_fallback`). *(Emulator AVD đã dọn ở Mức 1; nghiệm thu cuối trên điện thoại thật chạy trên bản bàn giao dưới đây.)*
- **APK Hybrid 5.1 (mốc trước 5.1.1).** `versionCode 12`, SHA-256 `E5E0DB344DDBCB780050ED0648376928F98A86570D1119D4BF57BB72E0F70C8E`.

# EVE — Version 5.1.1

**10/12/2026** · GroqCloud Child-Safe Hybrid Gateway (Fail-Closed) & Stabilization · Release Candidate.

- **Chuyển nhà cung cấp Cloud trẻ em sang GroqCloud & Fail-Closed.** Thêm adapter [groq_adapter.mjs](../supabase/functions/voice-companion/groq_adapter.mjs) cho endpoint chính thức `https://api.groq.com/openai/v1/chat/completions`, chỉ đọc 4 Secrets `EVE_CHILD_*` (chính Qwen / dự phòng `openai/gpt-oss-20b`), giới hạn 1 lượt gọi Cloud trong deadline 2.200 ms, `max_completion_tokens <= 120`, tước `<think>`/`reasoning` trước khi trả về Piper TTS và **khóa cứng Gemini khỏi `voice-companion`**. Mặc định `EVE_CHILD_ENABLED=false` (fail-closed) vì điều khoản GroqCloud (`groq.com/privacy-policy`) nêu nền tảng không hướng đến trẻ em dưới 18 tuổi và ZDR tổ chức chưa được xác minh.
- **Consent server-side & Quota Groq.** Áp dụng Migration #14 [20261210050000_child_consent_and_groq_quota.sql](../supabase/migrations/20261210050000_child_consent_and_groq_quota.sql) thêm `eve_child_consents`, RPC `eve_set_child_consent` / `eve_verify_child_consent` theo `owner_id + profile_id`, bảng `eve_child_model_limits` / `eve_child_ai_attempts` (trần tổ chức 20 RPM / 6.000 TPM / 500 RPD, chỉ cho phép model `qwen/*` hoặc `openai/gpt-oss-*`), và mở rộng `eve_chat_turns.provider` cho `'groq'`.
- **Child Safety Engine & Vòng đời VoiceBot 3+.** Chuẩn hóa tiếng Việt không dấu trong [child_safety.py](../model/child_safety.py) và Gateway để bắt câu nguy hiểm/cầu cứu/PII/prompt injection cả khi Vosk thiếu dấu; bổ sung các câu phản hồi cầu cứu an toàn cục bộ (đau, sợ, bị đánh, chơi với lửa, ngừng nói). [VoiceChat.tsx](../frontend/src/VoiceChat.tsx) thêm khoảng đệm im lặng 280 ms sau khi dừng Piper TTS trước lúc mở micro và chặn phản hồi trễ khi đổi phiên. [ChatHistory.tsx](../frontend/src/ChatHistory.tsx) thêm nút **Thu hồi quyền Cloud AI** và hiển thị 6 trạng thái Cloud AI minh bạch.
- **Kiểm thử EVE 5.1.1.** Kiểm tra tĩnh `VoiceChat.tsx`, TypeScript, Vite build, **10/10** bài Edge Function, **14 migration** trên PGlite (gồm `eve_set_child_consent`, `eve_verify_child_consent` và `eve_child_ai_reserve`), và **56/56** bài Python backend đều đạt (gồm [test_child_safety.py](../backend/test_child_safety.py) với 45+ ca tiếng Việt có dấu/không dấu và 12+ tình huống cầu cứu).
- **APK Hybrid 5.1.1 (mốc trước 5.1.2 · bản sao lưu `android/app/build/outputs/eve/EVE-5.1.1-vc13-backup.apk`).** [pc-apk/EVE.apk](../pc-apk/EVE.apk), `vn.eve.language`, `versionCode 13`, `versionName 5.1.1`, `minSdk 31`, **362.530.887 byte**, SHA-256 `37131CBF902FDE600EDBCB96091D31928CF25FB75CD8922C422FEAAB02A5C1C1`.

# EVE — Version 5.1.2

**10/12/2026** · Android APK Installation Compatibility Hotfix (minSdk 24 + v1/v2/v3 Signing) · Release Candidate.

- **Sửa lỗi không thể phân tích cú pháp gói APK khi cài trên thiết bị Android.** Kiểm tra cấu trúc `EVE.apk` bản `5.1.1` (`versionCode 13`) cho thấy file ZIP hợp lệ (`testzip=None`, 0 entry ZIP64, `zipalign` exit 0, không phải file LFS/AAB/split APK), nhưng cấu hình [android/app/build.gradle](../android/app/build.gradle) đang đặt `minSdk 31` (Android 12+) và chỉ ký APK Signature Scheme v2 (`v1=false, v3=false`), khiến thiết bị chạy Android 7.0–11 bị từ chối bằng `INSTALL_FAILED_OLDER_SDK` (Android Package Installer hiển thị lỗi phân tích cú pháp) và một số trình cài đặt OEM kén v1/v3 từ chối gói.
- **Thay đổi đóng gói tương thích ngược.** Hạ `minSdk 31` xuống `minSdk 24` (Android 7.0+, đã đối chiếu tương thích API của `MainActivity.kt`, `OfflineAccountStore.kt`, `network_security.xml`, `vosk-android:0.3.47`, `sherpa-onnx.aar` và Chaquopy 17.2.0 + Python 3.12), bật `enableV1Signing = true`, `enableV2Signing = true`, `enableV3Signing = true` trong `signingConfigs.debug` với cùng keystore `Android Debug` (`9756ef9e...`) để giữ nguyên khả năng nâng cấp bảo toàn dữ liệu từ 4.0/5.0/5.1/5.1.1, đồng thời tăng `versionCode` lên `14` và `versionName` lên `5.1.2`.
- **APK Hybrid 5.1.2 (mốc trước 5.1.3 · bản sao lưu `android/app/build/outputs/eve/EVE-5.1.2-vc14-backup.apk`).** `vn.eve.language`, `versionCode 14`, `versionName 5.1.2`, `minSdk 24`, v1+v2+v3 Debug, **360.512.379 byte**, SHA-256 `3B00E0B830B8D99FB753EE9B515ACC3D72E8A78CB075A8A6C55FA368F4D0FA0B`.

# EVE — Version 5.1.3

**10/12/2026** · Universal Mobile Compatibility (OPPO Reno14 F 5G / Android 15+ Page Fix, Launcher Icon, PWA Safe-Area) · Release Candidate.

- **Khắc phục triệt để tương thích OPPO Reno14 F 5G (ColorOS 15 / Android 15+) & trình cài đặt đa hãng.** Kiểm tra ELF header xác nhận `lib/arm64-v8a/libvosk.so` căn lề `4096` byte trong khi 14 `.so` khác căn `16384`/`65536` và thiếu `android:icon` trong [AndroidManifest.xml](../android/app/src/main/AndroidManifest.xml). Đã thêm icon `@mipmap/ic_launcher` (`xhdpi` + `xxxhdpi`), bật `useLegacyPackaging = true` (`extractNativeLibs="true"`) trong [android/app/build.gradle](../android/app/build.gradle) để giải nén `.so` chuẩn trên các máy page 16 KB/Android 15+ đồng thời nén thư viện native giúp giảm ~73,6 MB dung lượng APK (giảm rủi ro hỏng file khi truyền qua điện thoại). Tăng `versionCode 15`, `versionName 5.1.3`, giữ `minSdk 24` và chữ ký v1+v2+v3 (`Android Debug` `9756ef9e...`).
- **Tối ưu Web App / PWA cho Safari iPhone, Chrome Android & màn hình tai thỏ.** Cập nhật [index.html](../frontend/index.html) (`viewport-fit=cover`, `./` relative paths, `apple-mobile-web-app-capable`, `apple-touch-icon`), [vite.config.ts](../frontend/vite.config.ts) (`base: "./"`), [eve.webmanifest](../frontend/public/eve.webmanifest) (`any` + `maskable` icon), [device.css](../frontend/src/device.css) (`100dvh` + `env(safe-area-inset-*)`) và thêm workflow [.github/workflows/deploy-pwa.yml](../.github/workflows/deploy-pwa.yml). Giữ nguyên VoiceBot 3+ không ô nhập chữ và không cache bí mật.
- **Kiểm tra 5 Secrets Groq & Harden `voice-companion` (`version 8`).** Xác nhận 5/5 Secrets `EVE_CHILD_*` đã có mặt (`EVE_CHILD_ENABLED="true"`), đồng thời phát hiện `EVE_CHILD_MODEL` khớp `"qwen3.8-27b"` (thiếu tiền tố `qwen/` so với `qwen/qwen3.8-27b`). Đã sửa [handler.mjs](../supabase/functions/voice-companion/handler.mjs) kiểm tra chặt chẽ `EVE_CHILD_ENABLED === "true"`, cấu hình `verify_jwt = false` trong [config.toml](../supabase/config.toml) và deploy `voice-companion` `version 8` (live probe HTTP `401`, **10/10** Edge Function tests `PASS`).
- **Tài liệu đa nền tảng & kiểm thử nghiệm thu.** Bổ sung [RELEASE_TEST_REPORT.md](RELEASE_TEST_REPORT.md), [GROQ_INTEGRATION_REPORT.md](GROQ_INTEGRATION_REPORT.md), [CHILD_AI_SAFETY.md](CHILD_AI_SAFETY.md), [MOBILE_COMPATIBILITY.md](MOBILE_COMPATIBILITY.md), [PLATFORM_ARCHITECTURE.md](PLATFORM_ARCHITECTURE.md), [PWA_DEPLOYMENT.md](PWA_DEPLOYMENT.md), [IOS_BUILD_GUIDE.md](IOS_BUILD_GUIDE.md) và [LECTURER_GUIDE.md](LECTURER_GUIDE.md).
- **Kiểm thử APK bàn giao `5.1.3` (mốc trước `5.1.4` · bản sao lưu `android/app/build/outputs/eve/EVE-5.1.3-vc15-backup.apk`).** **288.913.320 byte**, SHA-256 `00E76835B274836E50D68A3C083C5E60D2073B0E82C80D5D40BCEEF94D821B8B`, `apksigner` v1+v2+v3 hợp lệ, `zipalign` `0`, `aapt2` PASS, `secret_scan_hits: []`. AVD trên ổ `C:` bị `BLOCKED` do chỉ còn `1,34 GB` trống (`hasSufficientDiskSpace`).

# EVE — Version 5.1.4

**10/12/2026** · Unified Account Architecture, Gemini Restoration, Client Compatibility & Emulator Verification · Release Candidate.

- **Thống nhất hệ thống tài khoản & loại bỏ Lecturer Demo Mode (Migration #15).** Tạo và đẩy [20261210060000_unified_account_access.sql](../supabase/migrations/20261210060000_unified_account_access.sql) lên Supabase `Eve` để tự động cấp quyền cho mọi tài khoản xác thực hợp lệ mà không cần allowlist thủ công hay vai trò giảng viên riêng, đồng thời bảo toàn RLS, quota, Consent Ledger và khả năng thu hồi quyền (`enabled=false`). Cập nhật `voice-companion` trả `mode: "standard"` và giữ nguyên [pc-apk/EVE.apk](../pc-apk/EVE.apk) (`5.1.4`, `versionCode 16`) không cần build lại.
- **Khôi phục Gemini & tạm ngừng GroqCloud.** Tạo adapter [gemini_adapter.mjs](../supabase/functions/voice-companion/gemini_adapter.mjs) cho `voice-companion` (`EVE_AI_PROVIDER=gemini`, chính `gemini-3.5-flash-lite` → dự phòng `gemini-3.1-flash-lite` ở lượt kế tiếp qua circuit breaker, `timeoutMs=5000`, client timeout `6s` trong [chat_store.py](../backend/chat_store.py), lọc phần suy luận `thought`, giữ nguyên kiểm duyệt đầu vào/đầu ra hai phía và Consent Ledger). Bảo lưu nguyên vẹn [groq_adapter.mjs](../supabase/functions/voice-companion/groq_adapter.mjs) và 5 Secrets `EVE_CHILD_*` ở trạng thái chưa kích hoạt; [VoiceChat.tsx](../frontend/src/VoiceChat.tsx) hiển thị đúng nhãn `AI trực tuyến — Gemini ...` / `AI ngoại tuyến`.
- **Kiểm thử Gemini Live API, PGlite 15 migrations & hồi quy toàn hệ thống.** Gọi trực tiếp `generativelanguage.googleapis.com/v1beta` bằng API Key thật với câu mẫu tiếng Việt an toàn: `gemini-3.5-flash-lite` đạt `HTTP 200` (`1.516,4 ms` & `1.175,1 ms`, `safetyValid=true`) và `gemini-3.1-flash-lite` đạt `HTTP 200` (`1.119,3 ms` & `10.880,3 ms`, `safetyValid=true`). PGlite đạt **15/15 migration** (xác nhận tài khoản mới không cần allowlist thủ công), Edge Functions đạt **11/11** (`node --test`, live probe HTTP `401`), Python unittest đạt **56/56** (`31,276s`), `tsc --noEmit` & Vite build (`1.31s`) đạt.
- **Kiểm thử cài đặt thực tế trên Android Emulator `Medium_Phone_API_37.0` (`D:\eve-avd`).** Khắc phục giới hạn dung lượng ổ `C:` bằng bản sao AVD trên `D:` (`35,95 GB` trống): [pc-apk/EVE.apk](../pc-apk/EVE.apk) (`vn.eve.language`, `5.1.4`, `versionCode 16`, `minSdk 24`, `targetSdk 35`, **288.913.394 byte**, SHA-256 `0BD5E441548AE5EA3AA032CA218F0D0325CE2F897E572774F09172920620188F`) cài mới `adb install` (`Success`), nâng cấp `adb install -r` (`Success`), cold start `am start -W` **`3979 ms`**, `pidof=3588` sau 15 giây, không có crash trong `logcat`. *(Ghi chú: Emulator dùng `x86_64` `PAGE_SIZE=4096`; nghiệm thu trên OPPO Reno14 F 5G thật, bật GitHub Pages HTTPS và phê duyệt Release Keystore còn mở. Xem [GEMINI_INTEGRATION_REPORT.md](GEMINI_INTEGRATION_REPORT.md), [GROQ_INTEGRATION_REPORT.md](GROQ_INTEGRATION_REPORT.md), [RELEASE_TEST_REPORT.md](RELEASE_TEST_REPORT.md).)*

# EVE — Version 4.1

**10/12/2026** · **EVE 4.1 — User Experience & Adaptive Learning** (`versionCode 17`, `versionName 4.1`).

- **Sửa lỗi P0 Android, Micro, Photo Picker & Phiên phụ huynh (BUG-001..BUG-004, BUG-014).**
  - Triển khai [NativeAudioRecorder.kt](../android/app/src/main/java/vn/eve/language/NativeAudioRecorder.kt) (16 kHz mono 16-bit PCM → WAV base64, quản lý Audio Focus, xử lý mã lỗi) và cầu nối `@JavascriptInterface` `EveAndroidAudio` xác thực bằng token phiên ngẫu nhiên chỉ cấp cho origin `127.0.0.1` trong [MainActivity.kt](../android/app/src/main/java/vn/eve/language/MainActivity.kt); hợp nhất `hasMicrophoneSupport()` trong [deviceAudio.ts](../frontend/src/deviceAudio.ts) kèm nút mở Cài đặt Android khi bị từ chối quyền vĩnh viễn.
  - Tách sự kiện dừng audio (`eve-audio-stop`) khỏi vòng đời nền (`eve-app-background`/`eve-app-resume`) và trạng thái bộ chọn ảnh (`eve-picker-state`); hỗ trợ Photo Picker API 33+ / SAF và chụp ảnh qua [EveCaptureProvider.kt](../android/app/src/main/java/vn/eve/language/EveCaptureProvider.kt) mà không yêu cầu quyền đọc bộ nhớ rộng.
  - Chính sách tự khóa PIN cấu hình được (`1 / 5 / 10 / 15` phút, mặc định 5 phút), đổi PIN (`parent/change-pin`), xác thực lại PIN khi xóa hồ sơ trẻ ([profiles.py](../backend/profiles.py), [ProfileManager.tsx](../frontend/src/ProfileManager.tsx)) và bảo toàn bản nháp `CardEditor` + vị trí tab theo `profileId`.
- **Tái thiết kế UI/UX & Accessibility (BUG-005, BUG-006, BUG-008, BUG-010, BUG-017).**
  - Thu gọn Góc phụ huynh từ 10 tab ngang về **3 tab chính** (`Tiến độ của trẻ`, `Kế hoạch học tập`, `Cài đặt`) với Bottom Nav (`< 840px`) / Navigation Rail (`>= 840px`) trong [DeviceParent.tsx](../frontend/src/DeviceParent.tsx), không xóa tính năng cũ; chuyển `SystemStatus` vào mục thu gọn **Chẩn đoán kỹ thuật**; nâng cấp **Xuất báo cáo CSV** thành nút rõ ràng kèm thẻ KPI và biểu đồ cột 7 ngày.
  - Hỗ trợ **5 mức tốc độ đọc** (`0.5×`, `0.75×`, `1.0×`, `1.25×`, `1.5×`, migration `0.8 → 0.75`) với `preservesPitch = true` và nghe thử trực tiếp.
  - Nâng cấp [device.css](../frontend/src/device.css) với Design Tokens WCAG AA, vùng chạm `>= 48px` (phụ huynh) / `>= 64px` (trẻ), `prefers-reduced-motion`, safe-area và khả năng phóng to chữ 200%.
- **Hệ sinh thái Học tập Thích ứng & Tạo học liệu EVE 4.1 (Đa hồ sơ, SQLite an toàn nâng cấp).**
  - **Chủ đề động:** [topics.py](../backend/topics.py) & [TopicManager.tsx](../frontend/src/TopicManager.tsx) (CRUD, sắp xếp, ẩn/hiện, nhân bản, lưu trữ an toàn tự chuyển thẻ).
  - **Lịch & Kế hoạch tuần hợp nhất:** [planner_v41.py](../backend/planner_v41.py) & [UnifiedPlanner.tsx](../frontend/src/UnifiedPlanner.tsx) (dải chọn 7 ngày mobile 1 ngày, cảnh báo trùng giờ, sao chép ngày, 3 mẫu tuần, duyệt & khôi phục phiên bản).
  - **Knowledge Graph & Lộ trình thích ứng:** [knowledge_graph.py](../backend/knowledge_graph.py) & [LearningPathView.tsx](../frontend/src/LearningPathView.tsx) (gợi ý cá nhân hóa khác biệt theo hồ sơ kèm bằng chứng giải thích và nút phụ huynh xác nhận đã nắm/ôn lại).
  - **Bài học hôm nay (10 dạng microlearning):** [lessons.py](../backend/lessons.py) & [DailyLessons.tsx](../frontend/src/DailyLessons.tsx) (tạm dừng/tiếp tục không trùng lặp, tùy chọn bỏ qua bước nói cho trẻ chưa sẵn sàng).
  - **Studio Tình huống v4.1:** [scenarios_v41.py](../backend/scenarios_v41.py) & [ScenarioStudioV41.tsx](../frontend/src/ScenarioStudioV41.tsx) (`22+` mẫu Việt–Anh ngoại tuyến, đồ thị rẽ nhánh tới **100 lượt**, kiểm định lỗi đồ thị & chạy thử).
  - **AI Content Studio (D1–D4):** [content_studio.py](../backend/content_studio.py), [ContentStudio.tsx](../frontend/src/ContentStudio.tsx) & Edge Function [supabase/functions/content-studio/](../supabase/functions/content-studio/) (nhãn nguồn trung thực `cloud_ai` vs `offline_starter_template`, kiểm định D3 & xuất bản nguyên tử D4 có checkpoint `ai_content_jobs`).
- **Kiểm thử & APK bàn giao EVE 4.1.**
  - **90/90 bài kiểm thử tự động PASS:** Python Backend **63/63** (`38.898s`, gồm [test_eve_41.py](../backend/test_eve_41.py)), Model/Safety **20/20** (`0.022s`), Supabase Edge Functions **7/7** (`132.25ms`), `tsc --noEmit` & Vite build (`843ms`) PASS.
  - **APK độc lập:** [pc-apk/EVE-4.1.apk](../pc-apk/EVE-4.1.apk) (`vn.eve.language`, `versionCode 17`, `versionName 4.1`, `minSdk 24`, `targetSdk 35`, **289.055.680 byte**, SHA-256 `31DDB56159998E2C3A4C29936A3A3D8FDC5BEC92E4C96B638EB43D948B414935`, `apksigner` v1+v2+v3 trùng canonical cert `9756ef9e...`, `zipalign -c 4` PASS, `secret_leaks: []`). Giữ nguyên [pc-apk/EVE.apk](../pc-apk/EVE.apk) không thay đổi.
  - **Blockers ghi nhận trung thực:** Nghiệm thu trên điện thoại Android thật (`adb devices` trống) và deploy live `supabase/functions/content-studio` (thiếu `supabase` CLI) được đánh dấu `BLOCKED`. Xem [EVE-4.1-Full-Audit.md](audits/EVE-4.1-Full-Audit.md), [EVE-4.1-Test-Matrix.md](testing/EVE-4.1-Test-Matrix.md), [EVE-4.1-Android-Acceptance.md](testing/EVE-4.1-Android-Acceptance.md) và [EVE-4.1-Known-Issues.md](EVE-4.1-Known-Issues.md).

# EVE — Version 4.2

**10/12/2026** · **EVE 4.2 — Intelligent AAC & Context-Aware Communication** (`versionCode 18`, `versionName 4.2`).

- **Gỡ giới hạn 5 thẻ & Kiến trúc AAC Không giới hạn (Pipeline A / Pipeline B độc lập).**
  - Triển khai [`backend/core_vocabulary.py`](../backend/core_vocabulary.py) & [`frontend/src/coreVocabulary.ts`](../frontend/src/coreVocabulary.ts) (~72 thẻ Core Vocabulary song ngữ Việt–Anh, 0 trùng ID với 50 thẻ mặc định + 11 cụm **Giao tiếp thiết yếu 1 chạm** luôn hoạt động ngoại tuyến và không làm mất câu đang ghép).
  - Loại bỏ hoàn toàn giới hạn 5 thẻ trên giao diện [`frontend/src/AacComposer.tsx`](../frontend/src/AacComposer.tsx), backend [`backend/workspace.py`](../backend/workspace.py) (`AAC_MAX_TECHNICAL_CARDS = 2000`), và phân đoạn phát âm thanh tuần tự câu dài (`320` ký tự TTS trong [`speech.ts`](../frontend/src/speech.ts), lô `12` clip WAV trong [`deviceAudio.ts`](../frontend/src/deviceAudio.ts)).
  - Hỗ trợ 3 chế độ AAC (**Tự do / Thông minh / Hướng dẫn**), khung biên tập câu không giới hạn (dấu câu, xuống dòng, lặp từ, di chuyển trái/phải, xóa từng thẻ, Undo/Redo, thu gọn/mở rộng hỗ trợ TalkBack), thanh gợi ý cố định chiều cao kèm hủy phản hồi trễ bằng `revisionRef`.
- **Linguistic Knowledge Graph & Động cơ Intelligent AAC 6 tầng (`POST /api/v2/aac/analyze`).**
  - Mở rộng bổ sung (không mất dữ liệu) [`backend/knowledge_graph.py`](../backend/knowledge_graph.py) với `kg_ling_nodes`, `kg_ling_edges` (đủ 11 loại quan hệ ngôn ngữ Việt–Anh) và `kg_approved_patterns`.
  - Xây dựng [`backend/intelligent_aac.py`](../backend/intelligent_aac.py) & tích hợp vào [`backend/smart_aac.py`](../backend/smart_aac.py): phân đoạn câu dài O(1), ngữ pháp Việt/Anh độc lập, tương thích ngữ nghĩa & đa nghĩa (*đánh răng* vs *đánh đàn*), ý định ngữ dụng, ngữ cảnh hồ sơ/giờ/lịch, **Tầng 5 Cổng An toàn Toàn câu** (qua đủ 8 ca biên bắt buộc, không kiểm duyệt câu gốc của trẻ) và Tầng 6 cá nhân hóa có kiểm soát theo công tắc riêng tư.
  - Cài đặt cấu hình phụ huynh qua `POST /api/v2/parent/aac-settings` (cột `device_profile.aac_settings`, giữ nguyên 4 khóa cũ `state["settings"]`, nằm gọn trong tab **Cài đặt** của [`DeviceParent.tsx`](../frontend/src/DeviceParent.tsx)); phát hiện và sửa lỗi khớp enum `guidedSupportLevel` (`gentle` / `standard` / `detailed`).
  - Nâng cấp **AI Content Studio D1–D4** ([`content_studio.py`](../backend/content_studio.py), [`ContentStudio.tsx`](../frontend/src/ContentStudio.tsx)) sinh cấu trúc ngôn ngữ + bảng tóm tắt `parentSummary` tiếng Việt đời thường + xuất bản nguyên tử vào Linguistic KG; cập nhật [`DailyLessons.tsx`](../frontend/src/DailyLessons.tsx) chấp nhận nhiều chuỗi đúng ngữ nghĩa và có nút thoát 1 chạm sang AAC Tự do.
- **Hardening Bảo mật Android & Supabase Edge.**
  - Củng cố [`MainActivity.kt`](../android/app/src/main/java/vn/eve/language/MainActivity.kt) (xoay vòng token bridge 6h, so sánh constant-time, kiểm tra origin `127.0.0.1`, dừng mic khi điều hướng).
  - Củng cố [`supabase/functions/content-studio/handler.mjs`](../supabase/functions/content-studio/handler.mjs) & [`index.test.mjs`](../supabase/functions/content-studio/index.test.mjs) đạt **9/9** bài kiểm thử bảo mật/JWT/quota 429/timeout 504/schema 502.
- **Benchmark 522 câu, Kiểm thử 105/105 & APK bàn giao EVE 4.2.**
  - **105/105 bài kiểm thử tự động PASS:** Python Backend **72/72** (`46.938s`, gồm 9 bài mới EVE 4.2 trong [`test_eve_42.py`](../backend/test_eve_42.py)), Model/Safety **20/20** (`0.013s`), Supabase Edge Functions **13/13** (`134.37ms`), `tsc --noEmit` & Vite build (`630ms`) PASS.
  - **Benchmark tổng hợp 522 câu (5 baselines, 0 dữ liệu trẻ thật):** [`benchmark_aac_v42.py`](../backend/benchmark_aac_v42.py) — Full EVE 4.2 đạt Top-1 **`48.03%`** (vs `25.20%` V4.1), Top-3 **`69.29%`**, MRR **`0.5656`**, Tương thích ngữ nghĩa **`100.00%`**, Gợi ý không an toàn **`0.00%`** (vs `34.29%` V4.1), Từ chối sai **`0.00%`**, p95 **`16.705 ms`**, stress 1.000 thẻ p95 **`6.596 ms`**, RAM Δ **`0.072 MB`**.
  - **APK độc lập:** [`pc-apk/EVE-4.2.apk`](../pc-apk/EVE-4.2.apk) (`vn.eve.language`, `versionCode 18`, `versionName 4.2`, `minSdk 24`, `targetSdk 35`, **289.115.074 byte**, SHA-256 `7216067322A5C8168C0E0A070C666FE8E39454EA91DEDB42780C08593FEE56BC`, `apksigner` v2+v3 trùng canonical cert `9756ef9e...`, `zipalign -c 4` PASS, `app.imy` 34 `.pyc` không rò test/benchmark, `SECRET_LEAKS: []`). Bảo toàn bất biến cả `pc-apk/EVE.apk` và `pc-apk/EVE-4.1.apk`.
  - **Blockers ghi nhận trung thực:** `BLK-01` (chưa có thiết bị Android vật lý kết nối `adb devices`) và `BLK-02` (chưa cài `supabase` CLI để deploy live `content-studio`) được báo cáo minh bạch là `BLOCKED`. Xem [EVE-4.2-Full-Audit.md](audits/EVE-4.2-Full-Audit.md), [EVE-4.2-AAC-Benchmark.md](testing/EVE-4.2-AAC-Benchmark.md), [EVE-4.2-Test-Matrix.md](testing/EVE-4.2-Test-Matrix.md), [EVE-4.2-Android-Acceptance.md](testing/EVE-4.2-Android-Acceptance.md) và [EVE-4.2-Known-Issues.md](EVE-4.2-Known-Issues.md).

# EVE — Version 4.2.1

Ngày triển khai 10/12/2026. **EVE 4.2.1 — Usability, Audio Accessibility & Functional Refinement** (`versionCode 19`, `versionName 4.2.1`) tập trung khắc phục triệt để các phản hồi sử dụng trên điện thoại thật, đảm bảo trẻ chưa biết đọc vẫn tự thao tác qua hình ảnh và giọng nói cục bộ, chuẩn hóa Micro Android và quyền riêng tư giọng nói, và sửa chính xác nghiệp vụ thống kê & lộ trình thích ứng.

- **Top Bar gọn & Audio Accessibility Manager 6 cấp ưu tiên.**
  - Chuyển nút Đăng nhập / Đăng xuất trên thanh đầu sang dạng **icon-only** (`LogIn`/`LogOut`) kèm hộp thoại xác nhận đăng xuất (giữ nguyên câu AAC đang ghép khi bấm Hủy); chuẩn hóa nút đổi ngôn ngữ **`VIE`** / **`EN`** có biểu tượng `<Check/>` phi màu sắc và tự phát âm thanh thông báo ([`DeviceApp.tsx`](../frontend/src/DeviceApp.tsx)).
  - Triển khai [`audioAccessibility.ts`](../frontend/src/audioAccessibility.ts) (`EveAudioAccessibilityManager`) chỉ phát clip ngoại tuyến và Piper TTS cục bộ (0 Cloud TTS), có 6 cấp ưu tiên (`ESSENTIAL > AAC_SENTENCE > LEARNING > CONVERSATION > NAVIGATION > BUTTON`), tự khóa khi Micro hoạt động, dừng ngay khi đổi hồ sơ và lưu cấu hình `audioFeedback` độc lập cho từng hồ sơ trẻ ([`workspace.py`](../backend/workspace.py)).
- **Thẻ AAC thống nhất, Tab `"Tất cả"` & 166 thẻ từ vựng song ngữ duy nhất.**
  - Xây dựng [`AacCard.tsx`](../frontend/src/AacCard.tsx) + thư viện biểu tượng vector riêng [`aacSymbols.tsx`](../frontend/src/aacSymbols.tsx) (loại bỏ hoàn toàn `<Sparkles/>` làm hình minh họa thẻ) áp dụng đồng bộ cho toàn bộ bảng thẻ, gợi ý, bài học và tình huống.
  - Bổ sung tab **`Tất cả`** / **`All`** trong [`AacComposer.tsx`](../frontend/src/AacComposer.tsx) khử trùng lặp Default + Core không dấu câu + Personal + AI-published, loại thẻ ẩn/dấu câu và hiển thị đúng tổng số thực.
  - Mở rộng [`core_vocabulary.py`](../backend/core_vocabulary.py) & [`coreVocabulary.ts`](../frontend/src/coreVocabulary.ts) lên **116 thẻ Core không dấu câu** + 5 dấu câu; kết hợp 50 thẻ mặc định `content.json` đạt **166 thẻ từ vựng AAC song ngữ duy nhất** (vượt chuẩn ≥ 150, 0 trùng lặp, 100% khớp ID BE/FE) + 11 cụm Thiết yếu = **182 mục**.
- **Sửa P0 Micro Android & Kiểm toán Quyền riêng tư Giọng nói.**
  - Khắc phục 4 lỗi giao thức cầu nối giữa [`MainActivity.kt`](../android/app/src/main/java/vn/eve/language/MainActivity.kt), [`NativeAudioRecorder.kt`](../android/app/src/main/java/vn/eve/language/NativeAudioRecorder.kt) và [`deviceAudio.ts`](../frontend/src/deviceAudio.ts) (`getMicStatus`, `eve-native-mic-permission`, `startRecording(token, maxMs)`, và cập nhật quyền tươi ở `onResume()` sau khi quay lại từ Cài đặt Android), chuẩn hóa 12 mã lỗi rõ ràng cho [`VoiceChat.tsx`](../frontend/src/VoiceChat.tsx), [`ChildActivities.tsx`](../frontend/src/ChildActivities.tsx), và [`DailyLessons.tsx`](../frontend/src/DailyLessons.tsx).
  - Xác minh bằng kiểm thử tự động: 0 byte âm thanh giọng nói gốc của trẻ được gửi sang AI provider / Cloud STT / Cloud TTS; khi `save_history = 0`, SQLite lưu 0 bản ghi hội thoại và 0 audio ([EVE-Voice-Data-Flow-Audit.md](audits/EVE-Voice-Data-Flow-Audit.md), [EVE-Voice-Privacy-Test.md](testing/EVE-Voice-Privacy-Test.md)).
- **Lịch hôm nay hỗ trợ Audio, Dashboard 1d/7d/30d chính xác & Lộ trình thích ứng.**
  - [`ChildActivities.tsx`](../frontend/src/ChildActivities.tsx#L1): chạm ảnh/tiêu đề hoạt động đọc tên + ghi chú mà không tự đánh dấu xong; tách rõ nút Nghe / Xem bước / Đánh dấu xong; từng bước trong lịch nhiều bước có nút phát lại riêng.
  - [`adaptive_learning.py`](../backend/adaptive_learning.py), [`workspace.py`](../backend/workspace.py) & [`DeviceParent.tsx`](../frontend/src/DeviceParent.tsx): bỏ KPI `"Thẻ đã ẩn"` khỏi Dashboard Tiến độ; trả đủ dữ liệu 30 ngày (`days30`, `cardUsage30`, `lessonsByDay30`, `summaryToday/7/30`, `activeDays30`) để bộ lọc Hôm nay / 7 ngày / 30 ngày, biểu đồ, top thẻ, nhận xét và xuất CSV khớp chính xác qua cả mốc giao thừa năm.
  - [`knowledge_graph.py`](../backend/knowledge_graph.py), [`lessons.py`](../backend/lessons.py) & [`LearningPathView.tsx`](../frontend/src/LearningPathView.tsx): lưu baseline snapshot `kg_path_snapshots`, tôn trọng đánh giá phụ huynh (`parent_confirmed` / `practicing` / `needs_review`), tính diff rõ ràng (`changed`/`unchanged`/`insufficient_data`), đồng bộ tức thì sang `DailyLessons` và tuyệt đối không reset bài học đã hoàn thành.
  - Bổ sung [`UiHelpers.tsx`](../frontend/src/UiHelpers.tsx) (`AccordionSection` có `ChevronDown`/`ChevronUp` + `aria-expanded` và `HorizontalScrollStrip` có nút `ChevronLeft`/`ChevronRight` tương tác thật), giữ đúng 3 tab chính ở Góc phụ huynh và xác nhận 0 placeholder dang dở.
- **Kiểm thử 111/111 PASS & APK bàn giao EVE 4.2.1.**
  - **111/111 kiểm thử tự động PASS:** Backend **78/78** (`72.006s`, gồm 6/6 bài mới EVE 4.2.1 trong [`test_eve_421.py`](../backend/test_eve_421.py)), Model **20/20** (`0.025s`), Edge Functions **13/13** (`content-studio` 9/9 + `voice-companion` 4/4), Frontend `tsc --noEmit` & Vite build (`993ms`) PASS.
  - **APK phát hành:** [`android/app/build/outputs/eve/EVE-4.2.1.apk`](../android/app/build/outputs/eve/EVE-4.2.1.apk) (`vn.eve.language`, `versionCode 19`, `versionName 4.2.1`, **289.144.056 byte** / `275.75 MB`, SHA-256 `3be1e7882109159b087c7f2bbca4d868375c3e42fbcce0e805930539a2b26fe9`, `apksigner` v2+v3 trùng chứng chỉ canonical `9756ef9e...`, `zipalign -c 4` OK, `app.imy` 34 tệp không rò test/benchmark, `SECRETS: []`, 744 tệp model giọng nói).
  - **Blockers ghi nhận trung thực:** `BLK-01` (`adb devices` trống) và `BLK-02` (chưa cài `supabase` CLI). Xem [EVE-4.2.1-Test-Matrix.md](testing/EVE-4.2.1-Test-Matrix.md) và [EVE-Known-Issues.md](EVE-Known-Issues.md).

# EVE — Version 4.2.2

Ngày triển khai 10/12/2026. **EVE 4.2.2 — Audio Reliability, AI Connectivity & Learning Integrity** (`versionCode 20`, `versionName 4.2.2`) khắc phục triệt để các lỗi thực địa về âm thanh chạm lần đầu, kết nối Cloud AI với trọn bộ 7 Secrets thực tế trên Supabase, chất lượng câu trả lời & sinh nội dung ngoại tuyến, lưu bền vững tiến độ học, tách riêng `Từ vựng` & `Mẫu câu`, và thu gọn hệ thống về đúng 2 vai trò Trẻ em & Phụ huynh.

- **Độ tin cậy Audio Runtime & Phủ âm thanh màn Trẻ em (Milestones A & B).**
  - [`OfflineSpeech.kt`](../android/app/src/main/java/vn/eve/language/OfflineSpeech.kt) & [`MainActivity.kt`](../android/app/src/main/java/vn/eve/language/MainActivity.kt): tách độc lập `sttLock` và `ttsLock`; bổ sung `prewarm("vi")` chạy nền ngay khi khởi động app (tải trước Piper VI + 1 âm tiết làm nóng + pre-cache hợp tác 6 tab trẻ, 2 sub-tab `Từ vựng`/`Mẫu câu` và 11 cụm Thiết yếu vào `wavCache` LRU 120 mục); mở endpoint `GET /api/v2/speech/status` ([`mobile_entry.py`](../android/app/src/main/python/mobile_entry.py), [`server.py`](../backend/server.py)).
  - [`speech.ts`](../frontend/src/speech.ts), [`deviceAudio.ts`](../frontend/src/deviceAudio.ts) & [`audioAccessibility.ts`](../frontend/src/audioAccessibility.ts): bổ sung `ttsBlobCache` LRU 80 mục, máy trạng thái tường minh `AudioEngineState`, 8 mức ưu tiên, bảo lưu lượt chạm chờ (pending tap) khi engine đang `INITIALIZING`, ranh giới hủy âm theo hồ sơ và ring buffer đo độ trễ `T0–T7` không chứa PII.
  - [`VoiceChat.tsx`](../frontend/src/VoiceChat.tsx) & [`ChildActivities.tsx`](../frontend/src/ChildActivities.tsx): bổ sung nút **Nghe lại** (`Replay`), **Dừng** (`Stop`), công tắc **Tự đọc phản hồi** và badge nguồn câu trả lời.
- **Kết nối Cloud AI, Tương thích 7 Secrets Supabase & Đăng nhập Cloud trực tiếp (Milestones C, C+ & E).**
  - [`supabase/functions/_shared/ai-config.mjs`](../supabase/functions/_shared/ai-config.mjs): module cấu hình và định tuyến dùng chung cho `content-studio`, `voice-companion` và `adult-ai-demo`, đọc đầy đủ 7 Secrets thực tế (`AI_API_KEY`, `EVE_AI_PROVIDER`, `EVE_AI_MODEL`, `EVE_AI_BASE_URL`, `EVE_AI_FALLBACK_MODEL`, `EVE_AI_SECONDARY_FALLBACK_MODEL`, `EVE_AI_ADVANCED_MODEL`), chuẩn hóa HTTPS-only, khử trùng lặp fallback chain, **không retry** lỗi `400/401/403/422`, và cung cấp `summarizeAiHealth()` 0 rò rỉ khóa bí mật.
  - Dò HTTP trực tiếp tới `https://dkxnhbzbyrthrlczbgii.supabase.co/functions/v1/` xác nhận chính xác nguyên nhân mất kết nối Content Studio: `content-studio` đang trả **`HTTP 404 NOT_FOUND`** (chưa deploy), còn `voice-companion` và `adult-ai-demo` trả `401`.
  - [`workspace.py`](../backend/workspace.py) (`GET /api/v2/parent/ai-health`), [`content_studio.py`](../backend/content_studio.py) & [`ContentStudio.tsx`](../frontend/src/ContentStudio.tsx): xóa sạch thông báo ngõ cụt `"vào Cài đặt → Tài khoản"`, bổ sung thanh **Cloud AI Health**, nút **Kiểm tra kết nối Cloud AI** và biểu mẫu **Đăng nhập Cloud trực tiếp** gọi `POST /api/v2/parent/connect`.
- **Tri thức sản phẩm cục bộ & Fallback trung tính (Milestone D).**
  - [`offline_companion.py`](../model/offline_companion.py), [`companion.py`](../model/companion.py) & [`test_offline_companion.py`](../model/test_offline_companion.py): bổ sung `product_knowledge_reply` trả lời chuẩn xác các câu hỏi về tên và tính năng ứng dụng (**EVE — Cùng con cất lời**, `provider = "product_knowledge"`), và thay nhánh gợi ý ngẫu nhiên lạc đề bằng **Neutral Unknown Fallback**; giữ Safeguard ở tầng ưu tiên cao nhất (**22/22** Model tests PASS).
- **Lưu bền vững tiến độ học & Tách riêng `Từ vựng` / `Mẫu câu` (Milestones F & G).**
  - [`adaptive_learning.py`](../backend/adaptive_learning.py) & [`workspace.py`](../backend/workspace.py): thêm bảng SQLite `learning_sessions` (idempotent qua khởi động lại; giữ tạm RAM `_ephemeral_learning_sessions` và 0 bản ghi SQLite khi `history = false`; dọn sạch khi xóa lịch sử) và bảng `sentence_patterns` (10 mẫu câu song ngữ tích hợp + mẫu câu từ Content Studio), cùng API `GET/POST /api/v2/learning/session` và `GET /api/v2/learning/sentence-patterns`.
  - [`VocabularyReview.tsx`](../frontend/src/VocabularyReview.tsx): tách rõ 2 sub-tab **`Từ vựng`** và **`Mẫu câu`** (ghép thẻ từ tương tác, chấp nhận biến thể tự nhiên, nút Nghe lại/Dừng qua `audioManager`, tiến độ độc lập).
- **Sinh nội dung ngoại tuyến 15 chủ đề chuẩn & Kiểm duyệt ngữ nghĩa (Milestone H).**
  - [`offline_topic_catalog.py`](../backend/offline_topic_catalog.py) & [`content_studio.py`](../backend/content_studio.py): biên soạn **15 chủ đề cụ thể (204 từ vựng song ngữ chuẩn)** gồm `animals` (20 con vật thật), `fruits` (16), `vegetables` (14), `drinks` (12), `family` (14), `vehicles` (14), `professions` (12), `school` (14), `household` (14), `emotions` (12), `body` (14), `daily_activities` (14), `colors` (12), `weather` (10), `clothing` (12); báo thiếu trung thực không nhồi từ lạc đề; từ chối trung thực (`provider = "unsupported_offline"`) kèm `suggestedTopics`; chặn mọi thẻ ghép máy rác trong `_d3_validate_draft`.
- **Gỡ bỏ hoàn toàn Chế độ Chuyên gia (Milestone I).**
  - Xóa `frontend/src/SpecialistPortal.tsx` và `frontend/src/SpecialistSharing.tsx`; cập nhật `main.tsx` (trang thông báo gỡ bỏ cho `/?specialist=1`), `CloudParent.tsx`, `DeviceParent.tsx`, `ProfileManager.tsx`, `deviceApi.ts`, `profiles.py`, `server.py` (`/api/v2/parent/proposals` trả **HTTP 410 Gone**); thêm migration tiến tới [`supabase/migrations/20261210070000_remove_specialist_mode.sql`](../supabase/migrations/20261210070000_remove_specialist_mode.sql) thu hồi quyền Specialist mà không xóa bảng lịch sử.
- **Kiểm thử 136/136 PASS & APK bàn giao EVE 4.2.2.**
  - **136/136 kiểm thử tự động PASS:** Backend **92/92** (`110.910s`, gồm 14/14 mới của [`test_eve_422.py`](../backend/test_eve_422.py)), Model & Safety **22/22** (`0.025s`), Supabase Edge Functions **22/22** (`4.379s`: `content-studio` 11, `voice-companion` 4, `adult-ai-demo` 6, `scenario-branch` 1); Frontend `npx tsc --noEmit` & Vite build (`1.35s`, 2757 modules, 0 chunk `SpecialistPortal`) PASS.
  - **APK phát hành (Mobile):** [`android/app/build/outputs/eve/EVE-4.2.2.apk`](../android/app/build/outputs/eve/EVE-4.2.2.apk) (`vn.eve.language`, `versionCode 20`, `versionName 4.2.2`, **290.098.295 byte** / `276.66 MB`, SHA-256 `E2A962935DDB14D8EB2977884D8DBDC234158B5C7067099E127BF8F7C3E2F1DF`, `apksigner` v2+v3 trùng chứng chỉ canonical `9756ef9e...`, `zipalign -c 4` exit `0`, `app.imy` 35 entries có `backend/offline_topic_catalog.pyc` và 0 test/benchmark, `Has SpecialistPortal in web: False`, `Secret hits in APK: []`, 744 tệp speech models Vosk + Piper VI/EN). Bảo toàn bất biến `EVE.apk` (`vc16`), `EVE-4.1.apk` (`vc17`), `EVE-4.2.apk` (`vc18`), `EVE-4.2.1.apk` (`vc19`) trong `android/app/build/outputs/eve/`.
  - **Blockers ghi nhận trung thực:** `BLK-01` (`adb devices -l` trống — chờ kiểm thử thực địa trên điện thoại Android) và `BLK-02` (máy build chưa cài `supabase` CLI / thiếu `SUPABASE_ACCESS_TOKEN` để deploy `content-studio` đang 404 và migration lên remote). Xem [EVE-Final-Test-Matrix.md](testing/EVE-Final-Test-Matrix.md) và [EVE-Known-Issues.md](EVE-Known-Issues.md).

## EVE 5.2.0 — đang nghiệm thu, 11-12-2026

Android versionCode 21, tăng từ 20 trong Gradle. Giữ application ID vn.eve.language. Đăng ký trên Android báo lỗi khi thiếu cấu hình Supabase. Màn hình từ vựng và mẫu câu tái sử dụng luồng Vosk, phản hồi kết quả so khớp transcript. Bỏ thao tác sinh học liệu ngoại tuyến và xuất báo cáo CSV. Sửa nhãn khách, tiêu đề EVE và nút quay lại. Content Studio dùng phiên hiện có. Bổ sung kiểm thử ngữ nghĩa tiếng Việt, sửa nhận nhầm từ xưng hô và theo sai chủ đề sau câu đố.

Đã triển khai riêng Edge Function content-studio. Giữ nguyên migration remote và Secrets. Có 53 bản tài liệu lịch sử trong Draft.md. Nâng cấp giữ được dữ liệu tổng hợp trên AVD 4 KB. Vosk Android 0.3.75 xử lý lỗi căn chỉnh ELF của bản trước. Bản nghiệm thu [EVE.apk](../dist-apk/EVE.apk) có 294.200.870 byte, SHA-256 `A5B20805EE45C4888D9F56C2CD81B3FB3743D4752CA4F3CE54198957D1F8207C`. Backend 94/94, model 23/23, Edge Function 22/22. Đã sửa gia hạn token của cầu nối micro và xác minh ghi/dừng với đầu vào im lặng ở cả hai bài luyện, hai ngôn ngữ trên AVD. Điện thoại thật và khôi phục Cloud vẫn chờ nghiệm thu.

### Checkpoint tiếp quản — 2026-12-12 17:57 +07:00

- Mở rộng bản dịch VIE/EN cho quản lý thẻ, lịch, chủ đề, hồ sơ trẻ và kế hoạch học; nội dung hiển thị ưu tiên trường ngôn ngữ đang chọn.
- Kiểm tra bổ sung: mobile bridge/offline companion 14/14; frontend production build và TypeScript type-check đạt. APK chưa build lại sau thay đổi này và kiểm thử thiết bị, Cloud restore, Online AI đầu cuối, giọng nói thực vẫn chưa đạt nghiệm thu.
- Giữ nguyên các migration, Secrets, deployment và artifact APK hiện tại; xem checkpoint chi tiết cùng trạng thái/blocker tại cuối `docs/Draft.md`

### Checkpoint tiếp tục EVE 5.2.0

- Voice Companion được giới hạn Gemini; Python client từ chối provider khác Gemini. Tăng timeout client lên 15 giây và mặc định Edge Function lên 10 giây. Android `versionCode` tăng lên 22, giữ `versionName 5.2.0` và application ID `vn.eve.language`.
- **PASS:** Backend 95/95, Model 23/23, Edge Functions 22/22, frontend build + TypeScript, PGlite 16 migration với kiểm tra RLS/isolation cục bộ. Test Edge dùng mock; Live API chưa được chứng minh.
- APK versionCode 22 build thành công ở `android/app/build/outputs/offline/EVE.apk` (290,812,994 byte; SHA-256 `975D854416BBC3A173A29DAECACE7F1AD1068FA6F167FE7FFACEEAA676332915`). Manifest, ZIP CRC, signature v2/v3 và ZIP alignment 16 KB đạt; ABI arm64-v8a/x86_64. **FAIL phát hành:** chứng thư ký không khớp APK versionCode 21 và Supabase URL/publishable key chưa được cấu hình; đây chỉ là build offline, không dùng cài đè và không chép vào `dist-apk/EVE.apk`.
- `dist-apk/EVE.apk` được bảo toàn ở versionCode 21, SHA-256 `A5B20805EE45C4888D9F56C2CD81B3FB3743D4752CA4F3CE54198957D1F8207C`.
- Không có Supabase CLI hoặc biến cấu hình Cloud trong môi trường build; không deploy migration/function, không đổi Secrets và không ghi dữ liệu remote. Trạng thái remote chưa tái xác minh. Migration `20261210070000_remove_specialist_mode.sql` có xóa grant nên cần review trước mọi lần deploy.
- **NOT TESTED:** Live Auth/email confirmation, Cloud restore, production RLS, Live Gemini, Parent AI live và mobile runtime (ADB/emulator không khả dụng). Không tuyên bố bản phát hành đã được nghiệm thu.

### Checkpoint Mobile Hybrid Recovery — 2026-12-12

- Publishable key của project `dkxnhbzbyrthrlczbgii` được Auth settings endpoint chấp nhận (HTTP 200); cấu hình lưu trong `frontend/.env.local` (Git ignored), không in giá trị ra log. Pipeline truyền cấu hình nhất quán tới Vite, Android BuildConfig và Python runtime, dừng nếu thiếu/sai Cloud config; Offline vẫn là target riêng với `-Offline`.
- Build script ghim Android user home theo keystore dự án và yêu cầu signer SHA-256 tương thích versionCode 21, manifest/ABI, ZIP alignment 16 KB và ELF PT_LOAD 16 KB trước khi bàn giao.
- Mobile Hybrid Release Candidate tại `android/app/build/outputs/mobile-apk/EVE.apk`: versionName 5.2.0, versionCode 22, package `vn.eve.language`, minSdk 24, targetSdk 35, ABI arm64-v8a/x86_64; 290,813,149 bytes; SHA-256 `FBE69C180E8C12C845647AC6237FE93BA2F17EE42B6E582D6F797381B5303AA8`. Full signer SHA-256 `9756ef9e59fb0ff51260e2c82159c8d2aa5ebbb4c7481582beca5028d7375ab1`; ZIP alignment và cả 30 native ELF PT_LOAD segments đạt 16 KB. Cấu hình Cloud có mặt trong web bundle/DEX; quét APK không phát hiện service-role JWT, Supabase Secret, Gemini hoặc Groq key.
- APK versionCode 21 đã ghi hash trước đây nhưng không còn tại `dist-apk/EVE.apk` trong worktree này; không so sánh file hoặc cài nâng cấp trực tiếp được. Cloud Sync/RLS/Auth production, AI live và thiết bị thật chưa test.
- Migration 16 xóa Specialist grants, revoke quyền trên ba bảng và năm RPC; remote state/backup chưa xác minh, tuyệt đối chưa deploy. Không thấy Supabase CLI trong project-local/user npm paths; PATH Process/User/System không có entry tương ứng. Không thay Secrets, deploy hoặc ghi dữ liệu remote. File-by-file test inventory baseline 5.1.4 còn mở; các test kết quả đã báo cáo trước đó được giữ nguyên.
