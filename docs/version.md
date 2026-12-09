# EVE — Version 1

Ngày đối chiếu 29/11/2026. Mốc này dựa trên các tệp trong thư mục làm việc hiện tại, kể cả thay đổi chưa commit. Tài liệu đối chiếu là `EVE_Bao_cao_BTL_Hoan_chinh.docx`. Mã FR, UC và NFR bên dưới theo bản Word. Chương 7 của báo cáo ghi nhận kết quả prototype trình duyệt và để ngỏ nghiệm thu Android trên APK.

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
7. **Bản cài Android.** Gradle build thành công APK debug có cả ARM64 và x86_64. Chữ ký APK được kiểm tra bằng `apksigner`. File APK là 1.999.891.494 byte. Các tệp mà app giải nén để dùng ngoại tuyến chiếm 1.889.817.085 byte, tương ứng tổng khoảng 3,89 GB cho APK và bộ tài nguyên, trước khi tính cache trên thiết bị. [APK thử nghiệm](../dist-apk/EVE-debug.apk)
8. **Kiểm tra model Android.** Qwen2.5 1.5B chạy trực tiếp trên máy ảo API 34 ở chế độ máy bay, có 6/7 ca văn bản khớp dấu hiệu từ khóa và mất 4,3–14,9 giây mỗi lượt trong nhóm này. Ca ghi nhớ lưu câu “Con thích khủng long” rồi hỏi lại ở phiên mới cho kết quả đúng sở thích. Ca giải thích mưa trả lời sai trọng tâm, và ca xin nước tiếng Anh còn hứa hành động thực tế. Những lỗi này cần được tính vào đánh giá thủ công.
9. **Nghiệm thu APK cuối ở chế độ máy bay.** Cài sạch trên AVD Android API 34 x86_64 và mở 50 thẻ AAC. Vosk nhận đúng mẫu audio tự tạo “I like trains”. Piper trong APK tạo WAV có mẫu âm thanh cho cả tiếng Việt và Anh. Qwen trên thiết bị trả lời đúng màu diều trong câu hỏi nối tiếp. Đo sau lượt đó được 1.953.052 KiB vùng cài và 3.382.296 KiB dữ liệu riêng, gồm cache model. Tổng khoảng **5,46 GB**, dưới mốc 30 GB. Micro thật và hiệu năng trên điện thoại ARM64 vẫn cần đo trên thiết bị vật lý.

## Bàn giao Version 3

- **APK để chấm và thử ngoại tuyến.** Dùng [EVE-debug.apk](../dist-apk/EVE-debug.apk) để cài bản đã ký debug. Đây là file cần giữ để cài trực tiếp trên điện thoại hoặc gửi cho người chấm.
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
| APK bàn giao trong `dist-apk` | 2,00 GB |
| Tệp trung gian còn lại trong `android/app/build` | 0,61 GB |

Nếu chỉ cần APK đã build và tiếp tục chạy web, có thể dọn riêng AVD, Android Emulator và ảnh hệ điều hành để thu hồi khoảng **18,6 GB**. Giữ SDK build và model Android nếu còn cần tạo APK mới. Giữ `backend/models/eve-benchmark` nếu còn chạy hội thoại Qwen trên PC bằng llama.cpp.


# EVE — Version 3.1


Mục này ghi lại trạng thái lịch sử. [Cấu hình và chức năng bản 3.8](#eve--version-38)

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

- **APK.** `dist-apk/EVE-debug.apk`, 362.348.518 byte. SHA-256 `b25b5c5e261795e3cf46b16f2b0f2215212f56cb189bfc56f63ecc0da58effdf`.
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

- **APK bàn giao** `dist-apk/EVE-debug.apk`, `versionName 3.6`, `versionCode 5`, `arm64-v8a` và `x86_64`. Dung lượng 362.348.510 byte. SHA-256 `23993a266cdb7df7f812365812914bbcfdc5998e52b3396c1464380efae5a8ce`.
- **APK nghiên cứu** `dist-apk/EVE-zipformer-trial-debug.apk`, 388.777.889 byte. SHA-256 `5b75c95d268703c3a8e51cb1fdc2b1ea00c6c33c30eb0f947f10a76c8608d959`. Zipformer VI INT8 chỉ có trong bản debug thử nghiệm. Vosk VI/EN và Piper VI/EN vẫn là mặc định. Dùng tài khoản cục bộ giả lập cho nghiên cứu. [Hướng dẫn build](../README.md#build-android-trên-windows)
- **Bản bàn giao trên AVD.** Cài sạch và chạy ở chế độ máy bay, xác nhận checksum của APK đã cài. AAC lượt đầu 185,8 ms, p95 68,1 ms qua 100 lượt mô phỏng sau đó. Clip đầu 441,8 ms, p95 sau đó 8,6 ms. Viewport 412 CSS px không tràn ngang ở 200%. API loopback trả 403 khi thiếu cookie. Dịch vụ TalkBack kết nối thành công trên AVD. [Ảnh AVD](evidence/eve-36-aac-avd.png) · [Ma trận kiểm thử](Draft.md#83-kiểm-thử-và-giới-hạn)
- **So sánh giọng nói.** Bản nghiên cứu chạy cùng tám WAV tiếng Việt tổng hợp. WER/CER là 50,0%/49,4% với Vosk và 16,7%/9,9% với Zipformer. Zipformer vẫn nhận nhầm các câu ngắn, gồm “Đau”, “Không muốn” và “Đi vệ sinh”. [Kịch bản](../scripts/check_android_offline.mjs)
- **Smart AAC và Smart Card.** Trigram và Smart AAC đạt Top-1 60,3%, Top-3 78,2%. Ứng viên thêm ngữ cảnh lịch giả lập giảm Top-1 còn 52,6%, nên giữ xếp hạng hiện tại. Smart Card thử 48 ảnh biến thể từ 12 ảnh nguồn, đúng 8/12 ca trong phạm vi và từ chối 36/36 ca ngoài phạm vi. [Phương pháp và giới hạn](Draft.md#83-kiểm-thử-và-giới-hạn)
- **Đồng bộ và hồi quy.** Đồng bộ hội thoại kiểm tra lại chủ tài khoản trước khi gọi Supabase. Năm migration chạy trên PostgreSQL cục bộ. Đã kiểm tra xóa thống kê riêng với xóa văn bản, WAV và sở thích, chặn mốc xóa tương lai và giữ yêu cầu chờ khi đổi tài khoản. 58 bài Python, 2 bài Edge, TypeScript và Vite đều đạt. [Kiểm thử RLS](../scripts/check_supabase_rls.mjs)

**Chờ nghiệm thu.** Android ARM64 RAM 4 GB, nâng cấp thực tế, micro, TalkBack toàn luồng, RAM đỉnh, CPU và pin. Supabase demo/production cần chạy ba thiết bị với dữ liệu giả lập, đo mất mạng dài ngày, độ lệch đồng hồ và xóa đồng thời. Custom Vision, mở rộng Smart AAC và Knowledge Engine nằm trong đề xuất 3.7. [Checklist và roadmap](Draft.md#91-nghiệm-thu-version-36)

# EVE — Version 3.7

**08/12/2026** · Custom AI & Knowledge Intelligence · Advanced MVP / Pre-Beta.

- **APK bàn giao.** `dist-apk/EVE-debug.apk`, Version 3.7 (`versionCode 6`), 362.365.210 byte, ABI `arm64-v8a` và `x86_64`. SHA‑256 `bc984bbe5e9c9adf86be60f364b5956984537243e247127c10285f99149c92c2`.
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

- **APK bàn giao.** `dist-apk/EVE-debug.apk`, `versionName 3.8`, `versionCode 7`, 362.507.770 byte, ABI `arm64-v8a` và `x86_64`. SHA-256 `5a1086763ec1d1b4910f664dd578b7476f62ec38365e36e4d9f05323ef1a1edb`.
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

- **APK.** `dist-apk/EVE-debug.apk`, `versionName 3.9`, `versionCode 8`, 362.516.432 byte, ABI `arm64-v8a` và `x86_64`. SHA-256 `9ae0835a54ab6806ce81d3775b0fc5446f65e90aa975708d24b48420cc6ca26d`.
- **Realtime.** Web phụ huynh nhận tín hiệu phiên bản theo tài khoản pilot, sau đó nạp thẻ, lịch và thống kê qua PostgREST có RLS. Khi WebSocket mất kết nối, Web tự tải định kỳ. Thao tác lưu trên Web đối chiếu phiên bản đã đọc để phát hiện ghi đè. [Web phụ huynh](../frontend/src/CloudParent.tsx)
- **Storage.** Ảnh pilot chuyển sang bucket riêng tư theo SHA-256. Web dùng URL ký 180 giây và Android giữ JPEG đã xác minh trong SQLite. Thẻ inline của 3.8 vẫn được đọc. Đã thử tải ảnh, gửi lại khi lần ghi hồ sơ lỗi và tải xuống sau khi nối lại qua ba phiên SQLite mô phỏng. [Migration](../supabase/migrations/20261208000000_controlled_pilot.sql) · [Kiểm thử](../backend/test_workspace_photos.py)
- **Nghiệm thu.** 65 bài Python, hai bài Edge, TypeScript và build web đạt. Sáu migration chạy trên PostgreSQL cục bộ. RLS chặn tài khoản khác đọc ảnh hoặc tín hiệu, chặn phiên ẩn danh đọc ảnh và chặn tải ảnh mới sau khi thu hồi pilot. [Kiểm thử RLS](../scripts/check_supabase_rls.mjs)
- **Android.** Đã đối chiếu SHA-256 của APK cài đè 3.8 → 3.9 trên AVD x86_64 trong chế độ máy bay. Hồ sơ, thẻ riêng, lịch, quyền lưu và lượt AAC giả lập đều còn đủ. Kho tri thức chạy ngoại tuyến. [Kịch bản nâng cấp](../scripts/check_android_upgrade.mjs)
- **Pilot.** Quản trị bật từng tài khoản demo và có quy trình chạy bằng hồ sơ giả lập. Đã cung cấp smoke test trên dự án Supabase demo với ba phiên của cùng chủ tài khoản và một tài khoản kiểm tra quyền. Chờ dự án demo để chạy Realtime và Storage thật. ARM64 RAM 4 GB, TalkBack và đồng bộ hai máy Android cùng Web vẫn chờ nghiệm thu. [Quy trình và bảng nghiệm thu](Draft.md#92-nghiệm-thu-và-vận-hành-pilot-39)

# EVE — Version 4.0

**09/12/2026** · Ecosystem · Pre-Beta.

- **APK.** `dist-apk/EVE-debug.apk`, `versionName 4.0`, `versionCode 9`, 362.665.989 byte, ABI `arm64-v8a` và `x86_64`. SHA-256 `a61e42b6a2346774aebe00824536523c19926a19a27c859f825738fb57f14a84`.
- **Đa hồ sơ.** Giữ SQLite 3.9 cho hồ sơ chính. Hồ sơ bổ sung có SQLite riêng cho thẻ, lịch, kế hoạch, hội thoại, ôn tập, thống kê, quyền lưu và mốc xóa. Góc phụ huynh có luồng tạo, chuyển, đổi tên và xác nhận xóa hồ sơ. Backend kiểm tra cookie, chủ sở hữu và PIN theo thao tác. [Phân vùng hồ sơ](../backend/profiles.py) · [Kiểm thử API](../backend/test_profiles.py)
- **Supabase và chuyên gia.** Migration thứ bảy thêm bảng theo hồ sơ, RPC cấp và thu hồi quyền, thống kê tổng hợp và đề xuất chờ duyệt. Cổng chuyên gia dùng tài khoản riêng. Đề xuất đã chấp thuận xuất hiện cạnh trình soạn tương ứng trong ứng dụng để phụ huynh dùng khi tạo bản nháp. PostgreSQL cục bộ xác nhận phạm vi từng hồ sơ, mốc xóa, thu hồi quyền, từ chối truy cập bảng ảnh, hội thoại và tín hiệu pilot của chủ hồ sơ. [Migration](../supabase/migrations/20261209000000_ecosystem.sql) · [Kiểm thử RLS](../scripts/check_supabase_rls.mjs)
- **PWA.** Thêm `/?mode=pwa`. Chrome đã tải lại bảng AAC ở chế độ ngoại tuyến, ghép được thẻ và đọc được tệp giọng từ cache. Bộ nhớ đệm thử chứa 63 tài nguyên tĩnh. API phiên và dữ liệu hồ sơ luôn đi qua kết nối riêng. [Kịch bản PWA](../scripts/check_pwa_offline.mjs)
- **Bản 3.9 để bàn giao.** Đã giữ `dist-apk/EVE-3.9-stable.apk` với SHA-256 `9ae0835a54ab6806ce81d3775b0fc5446f65e90aa975708d24b48420cc6ca26d`.
- **Hồi quy.** 67 bài Python, hai bài Edge, TypeScript và Vite đều đạt. Bảy migration và các bài phân quyền chuyên gia, ảnh và mốc xóa đạt trên PostgreSQL cục bộ.
- **Android.** Đã cài đè 3.9 → 4.0 trên AVD x86_64 ở chế độ máy bay và đối chiếu SHA-256 của APK cài đặt. Hồ sơ chính còn thẻ, lịch, lựa chọn lưu và lượt AAC. Kiểm thử tạo, đổi tên, chuyển và xóa hồ sơ giả lập thứ hai đạt. Hồ sơ cũ được khóa lại khi chuyển, dữ liệu thẻ ảnh, lịch và hội thoại được cô lập. [Kịch bản QA](../scripts/check_android_upgrade.mjs)
- **Chờ nghiệm thu.** Android ARM64 RAM 4 GB, micro thật, TalkBack toàn luồng, đăng nhập chuyên gia và quyền ảnh qua Supabase thật, Realtime và đồng bộ hai Android cùng Web. APK trong workspace dùng cấu hình offline. [Checklist 4.0](Draft.md#96-eve-ecosystem-40)
