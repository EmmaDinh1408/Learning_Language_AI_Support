# EVE 4.2.1 — UI/UX & Accessibility Refinement Audit

**Ngày kiểm toán:** 2026-12-10  
**Phiên bản:** EVE 4.2.1 — Usability, Audio Accessibility & Functional Refinement  
**Mục tiêu:** Đảm bảo trẻ chưa biết đọc vẫn tự sử dụng được qua hình ảnh + giọng nói, giao diện nhất quán trên điện thoại thật, không còn placeholder dang dở và phụ huynh thao tác dễ dàng không cần kiến thức IT.

---

## 1. Kiểm toán theo từng màn hình (Screen-by-Screen Audit)

| Màn hình / Thành phần | Vấn đề trước EVE 4.2.1 | Cải tiến đã triển khai trong EVE 4.2.1 | Tệp nguồn | Trạng thái |
|---|---|---|---|---|
| **Top Bar trẻ em** | Nút `"Đăng nhập"` / `"Đăng xuất"` dạng chữ dài chiếm chỗ; nút đổi ngôn ngữ `"Tiếng Việt"` / `"English"` cồng kềnh, thiếu dấu hiệu phi màu sắc. | Chuyển sang nút **icon-only** (`LogIn` / `LogOut`, chạm tối thiểu `48px`, `aria-label` rõ ràng) kèm **hộp thoại xác nhận đăng xuất** giữ nguyên câu AAC đang ghép nếu Hủy; nút đổi ngôn ngữ gọn **`VIE`** / **`EN`** có biểu tượng `<Check/>` phi màu sắc và tự đọc xác nhận bằng ngôn ngữ mới. | `frontend/src/DeviceApp.tsx`, `frontend/src/device.css` | **IMPLEMENTED / PASS (Build & Static)** |
| **Hệ thống âm thanh hỗ trợ đọc** | Nhiều nút/mục trẻ chạm không phát giọng; chưa có hàng đợi ưu tiên khi trẻ bấm nhanh. | Triển khai `EveAudioAccessibilityManager` tập trung: **6 mức ưu tiên** (`ESSENTIAL > AAC_SENTENCE > LEARNING > CONVERSATION > NAVIGATION > BUTTON`), chỉ dùng clip ngoại tuyến + Piper TTS cục bộ (0 Cloud TTS), tự dừng khi mở micro hoặc đổi hồ sơ, tuân theo cấu hình `audioFeedback` riêng từng hồ sơ trẻ. | `frontend/src/audioAccessibility.ts`, `frontend/src/deviceAudio.ts`, `backend/workspace.py` | **PASS (Unit + Build)** |
| **Thẻ AAC thống nhất** | Thẻ Default dùng ảnh `.jpg`, còn thẻ Core dùng biểu tượng chung chung (`Sparkles`), khác kích thước và bố cục. | Xây dựng component `<AacCard>` dùng chung cho **Default, Core, Topic, Personal, AI-published, Suggestions, Lessons và Scenarios** kết hợp thư viện vector minh họa riêng `aacSymbols.tsx` (loại bỏ hoàn toàn `<Sparkles/>` dùng làm hình thẻ); hỗ trợ ảnh tự chụp/upload với fallback an toàn. | `frontend/src/AacCard.tsx`, `frontend/src/aacSymbols.tsx`, `frontend/src/AacComposer.tsx` | **PASS (Build & Static)** |
| **Mục `"Tất cả"` trong AAC** | Chưa có chế độ xem toàn bộ thẻ tổng hợp; trẻ/phụ huynh phải nhảy qua nhiều tab. | Thêm tab **`Tất cả`** / **`All`** tổng hợp Deduplicated (Default + Core không dấu câu + Personal + AI đã xuất bản), loại bỏ thẻ ẩn/dấu câu, hiện **tổng số thẻ thực** (`166` mặc định + thẻ cá nhân), đọc nhãn khi chuyển tab và giữ vị trí cuộn khi đổi qua lại. | `frontend/src/AacComposer.tsx` | **PASS (Unit + Build)** |
| **Lịch hôm nay & Lịch nhiều bước** | Chạm cả khối hoạt động dễ vô tình đánh dấu hoàn thành; thiếu đọc âm thanh cho trẻ chưa biết đọc. | Chạm vào ảnh/tiêu đề hoạt động sẽ **đọc tên hoạt động + ghi chú** mà **không** đổi trạng thái hoàn thành; tách rõ 3 nút: **Nghe**, **Xem từng bước** (nếu có nhiều bước) và **Xong / Hoàn tác**. Màn hình từng bước có nút nghe lại âm thanh cho mỗi bước. | `frontend/src/ChildActivities.tsx` | **IMPLEMENTED / PASS (Build)** |
| **Luyện nói & Bài học hằng ngày & Trò chuyện** | Lỗi micro không đồng bộ quyền từ Android; thiếu phản hồi khi quay lại từ Cài đặt Android. | Đồng bộ trạng thái quyền micro thời gian thực, hiển thị thông báo thân thiện theo 12 trạng thái lỗi rõ ràng, giữ luồng nghe mẫu / nhập chữ / chuyển AAC hoạt động kể cả khi không có micro. | `frontend/src/VoiceChat.tsx`, `frontend/src/ChildActivities.tsx`, `frontend/src/DailyLessons.tsx` | **IMPLEMENTED / BLOCKED (On-device Mic `BLK-01`)** |
| **Góc phụ huynh — Điều hướng & Tiến độ** | Dashboard tiến độ còn hiển thị KPI `"Thẻ đã ẩn"` không đúng ngữ cảnh; lọc 7 ngày vs 30 ngày ra số liệu giống hệt nhau. | Giữ nghiêm ngặt **3 tab chính** (**Tiến độ**, **Kế hoạch & Học liệu**, **Cài đặt**). Loại bỏ KPI `"Thẻ đã ẩn"` khỏi Dashboard tiến độ (giữ nguyên bộ lọc thẻ ẩn tại mục Quản lý thẻ). Sửa toàn bộ biểu đồ, bảng ngày, top thẻ, nhận xét và xuất CSV phân biệt chính xác **Hôm nay (1 ngày) / 7 ngày / 30 ngày**. | `frontend/src/DeviceParent.tsx`, `backend/workspace.py`, `backend/adaptive_learning.py` | **PASS (40-day Regression)** |
| **Góc phụ huynh — Lộ trình thích ứng** | Bấm `"Cập nhật lộ trình"` không cho biết hệ thống đã thay đổi gì, dễ gây cảm giác nút không chạy. | Hiển thị trạng thái rõ ràng (`Đã cập nhật` / `Không thay đổi` / `Chưa đủ dữ liệu`) kèm tóm tắt tiếng Việt dễ hiểu (kỹ năng vừa xác nhận, điểm yếu mới ưu tiên, mục đã chuyển sang bài học hôm nay). | `frontend/src/LearningPathView.tsx`, `backend/knowledge_graph.py`, `backend/lessons.py` | **PASS (3-Profile Regression)** |
| **Accordion & Dải cuộn ngang** | Dùng `<details>` thô chưa đồng nhất biểu tượng; các dải tab/nhóm ngang thiếu tín hiệu cuộn trên màn hình nhỏ. | Thay thế bằng `<AccordionSection>` có `ChevronDown`/`ChevronUp` + `aria-expanded` + `aria-controls`; bổ sung `<HorizontalScrollStrip>` có nút `ChevronLeft`/`ChevronRight` tương tác thật và tự ẩn/hiện theo vị trí cuộn. | `frontend/src/UiHelpers.tsx`, `frontend/src/AacComposer.tsx`, `frontend/src/ChildActivities.tsx`, `frontend/src/DeviceParent.tsx`, `frontend/src/device.css` | **PASS (Build & Static)** |

---

## 2. Kiểm toán Placeholder & Khung chức năng chưa hoàn thiện (Placeholder Audit A–E)

Đã quét toàn bộ mã nguồn `frontend/src/` và `backend/` đối với các từ khóa `TODO`, `FIXME`, `coming soon`, `sắp ra mắt`, `chưa hoàn thiện`, `placeholder`, `mockup`, `Lorem ipsum`:

| Nhóm phân loại | Kết quả kiểm toán | Hành động |
|---|---|---|
| **A. Tính năng lõi bắt buộc** | 0 stub/placeholder — AAC, Micro/STT, Piper TTS, Lịch hôm nay, Bài học, Tiến độ 1/7/30 ngày, Lộ trình thích ứng đều nối API thực và chạy end-to-end. | Đạt |
| **B. Nút giả / nhãn `"Sắp ra mắt"` / `"Đang phát triển"`** | **0 kết quả** trên toàn bộ `frontend/src/`. | Đạt |
| **C. Thẻ thiếu hình minh họa hoặc dùng icon tạm `<Sparkles/>`** | **0 thẻ AAC** dùng `<Sparkles/>`; 100% 50 thẻ mặc định có ảnh `.jpg` và 100% 116 thẻ Core không dấu câu có minh họa vector riêng trong `aacSymbols.tsx`. | Đạt |
| **D. Accordion `<details>` thô không có trạng thái đóng/mở chuẩn** | Đã chuyển đổi toàn bộ các khu vực mở rộng chính trong `DeviceParent.tsx` sang `<AccordionSection>` chuẩn accessibility. | Đạt |
| **E. Văn bản kỹ thuật khó hiểu với phụ huynh** | Đã chuẩn hóa thông báo lỗi micro, tóm tắt lộ trình thích ứng và bảng xem trước AI Content Studio sang tiếng Việt tự nhiên, không hiển thị JSON/mã lỗi thô cho người dùng cuối. | Đạt |

---

## 3. Hạng mục chờ xác nhận thị giác trên máy thật (`BLK-01`)

Do môi trường hiện tại không có điện thoại Android vật lý kết nối ADB (`BLK-01`), các kiểm tra sau cần xác nhận trực tiếp sau khi cài `EVE-4.2.1.apk`:
- Đo vùng chạm thực tế (`≥ 48dp` nút quản trị, `≥ 64dp` thẻ AAC cho trẻ) trên màn hình `360dp`–`412dp` và chữ phóng to `130%`.
- Kiểm thử tương tác cuộn ngang và TalkBack / giọng đọc trực tiếp trên loa điện thoại.
