# EVE 4.1 — Báo cáo Kiểm toán & Tái thiết kế UI/UX + Accessibility

- **Phiên bản:** EVE 4.1 — User Experience & Adaptive Learning (`versionCode 17`, `versionName 4.1`)
- **Ngày cập nhật:** 2026-12-10
- **Phạm vi:** Toàn bộ màn hình trẻ (`DeviceApp.tsx`, `DailyLessons.tsx`, `VoiceChat.tsx`, `ChildActivities.tsx`) và Góc phụ huynh (`DeviceParent.tsx`, `UnifiedPlanner.tsx`, `TopicManager.tsx`, `LearningPathView.tsx`, `ContentStudio.tsx`, `ScenarioStudioV41.tsx`, `ProfileManager.tsx`, `device.css`).

---

## 1. Tóm tắt các vấn đề UI/UX trước EVE 4.1 và cách khắc phục

| # | Vấn đề trước EVE 4.1 | Mức độ | Giải pháp đã triển khai trong EVE 4.1 | File liên quan |
|---|---|---|---|---|
| 1 | **10 tab ngang phẳng** trong Góc phụ huynh gây quá tải nhận thức và tràn màn hình di động. | P1 | Tái cấu trúc thành **3 tab chính** (`Tiến độ của trẻ`, `Kế hoạch học tập`, `Cài đặt`) kèm phân mục gọn bên trong. | `frontend/src/DeviceParent.tsx` |
| 2 | Thiếu điều hướng di động chuẩn ngón tay cái. | P1 | **Bottom Navigation Bar** cố định ở màn hình `< 840px` (`safe-area-inset-bottom`) và **Navigation Rail** ở màn hình `>= 840px`. | `frontend/src/DeviceParent.tsx`, `frontend/src/device.css` |
| 3 | **Kế hoạch tuần** xếp chồng 7 form ngày cùng lúc trên điện thoại, dễ nhập/lưu nhầm ngày và tách rời khỏi Lịch hằng ngày. | P1 | Hợp nhất thành **Kế hoạch học tập & Lịch hằng ngày** (`UnifiedPlanner.tsx`): dải chọn 7 ngày (mobile hiển thị 1 ngày rõ ràng), tạo/sửa/xóa hoạt động gắn ngày cụ thể (`date`), cảnh báo trùng giờ, sao chép ngày, 3 mẫu tuần và lịch sử phiên bản duyệt. | `frontend/src/UnifiedPlanner.tsx`, `backend/planner_v41.py` |
| 4 | Nút **Xuất báo cáo CSV** chỉ là liên kết chữ `<a>` khó nhận ra. | P1 | Chuyển thành nút hành động chuẩn (`button.v2-primary`), hỗ trợ xuất theo khoảng ngày và phản hồi trạng thái rõ ràng. | `frontend/src/DeviceParent.tsx` |
| 5 | Hiển thị thuật ngữ kỹ thuật (`SQLite`, `Backend`, `Vosk`, `Piper`, `MobileNet V2`) ngay màn hình phụ huynh. | P1 | Chuẩn hóa ngôn ngữ đời thường cho phụ huynh; chuyển `SystemStatus` vào mục thu gọn **Cài đặt → Chẩn đoán kỹ thuật** (mặc định đóng). | `frontend/src/DeviceParent.tsx` |
| 6 | Thoát chế độ phụ huynh / mất form Thêm thẻ khi đa nhiệm hoặc chọn ảnh. | P0 | Bảo toàn tab, vị trí cuộn và bản nháp `CardEditor` theo `profileId` trong `sessionStorage`, tách dừng audio (`eve-audio-stop`) khỏi khóa PIN, thêm tùy chọn tự khóa `1 / 5 / 10 / 15` phút. | `MainActivity.kt`, `DeviceApp.tsx`, `DeviceParent.tsx` |
| 7 | Tốc độ đọc chỉ có `0.8×` và `1.0×`, tăng/giảm tốc độ gây méo cao độ. | P1 | Hỗ trợ 5 mức chuẩn **`0.5×`, `0.75×`, `1.0×`, `1.25×`, `1.5×`** kèm nghe thử trực tiếp và bật `preservesPitch = true` giữ nguyên cao độ tự nhiên. | `speech.ts`, `deviceAudio.ts`, `DeviceParent.tsx`, `workspace.py` |
| 8 | Dashboard Tiến độ thiếu biểu đồ trực quan và hướng dẫn khi tắt lịch sử. | P2 | Thêm thẻ KPI tóm tắt, biểu đồ cột xu hướng 7 ngày thuần CSS nhẹ, và thẻ CTA hướng dẫn bật lưu lịch sử khi đang tắt. | `frontend/src/DeviceParent.tsx`, `frontend/src/device.css` |
| 9 | Thiếu luồng học hàng ngày thân thiện cho trẻ và màn hình chào lần đầu. | P2 | Thêm màn hình **Bài học hôm nay** (`DailyLessons.tsx`, 10 dạng hoạt động ngắn, khen thưởng nhẹ nhàng, tùy chọn bỏ qua bước nói, tạm dừng/tiếp tục không mất tiến độ) và dải chào lần đầu gọn gàng. | `frontend/src/DailyLessons.tsx`, `frontend/src/DeviceApp.tsx` |

---

## 2. Kiến trúc Thông tin mới (Information Architecture — 3 Tab Phụ huynh)

```text
Góc phụ huynh (PIN Gate + Tự khóa 1/5/10/15 phút + Khóa ngay)
├── 1. Tiến độ của trẻ
│   ├── Thẻ tóm tắt (Hôm nay / 7 ngày) + Biểu đồ xu hướng + Nút Xuất báo cáo CSV
│   ├── Lộ trình học cá nhân hóa (Knowledge Graph + Lý do gợi ý + Đánh dấu đã nắm / Ôn lại)
│   └── Lịch sử trò chuyện & Bộ nhớ sở thích của trẻ (ChatHistory + cấu hình độ tuổi & an toàn)
├── 2. Kế hoạch học tập
│   ├── Lịch & Kế hoạch tuần hợp nhất (UnifiedPlanner: 7-day strip, overlap warning, copy day, templates, publish versions)
│   ├── Thẻ giao tiếp của bé (CardEditor giữ nháp + Photo Picker/Camera + MobileNet gợi ý nhãn)
│   ├── Quản lý Chủ đề động (TopicManager: tạo/sửa/sắp xếp/ẩn/nhân bản/lưu trữ an toàn)
│   ├── Studio Tình huống v4.1 (ScenarioStudioV41: 22+ mẫu Việt-Anh, tới 100 lượt/nhánh, kiểm tra đồ thị, chạy thử)
│   └── AI Content Studio (ContentStudio: D1–D4 tạo chủ đề/20 thẻ/bài học/tình huống/lộ trình, duyệt từng mục)
└── 3. Cài đặt
    ├── Giọng đọc & Hiển thị (Ngôn ngữ VI/EN, 5 tốc độ đọc 0.5×–1.5× + nghe thử, lưới 2/3 cột, đọc khi chạm)
    ├── Hồ sơ của trẻ (ProfileManager: đa hồ sơ, xóa hồ sơ yêu cầu xác nhận PIN)
    ├── Bảo mật & Quyền riêng tư (Tự khóa 1/5/10/15 phút, Đổi PIN, Lưu lịch sử, Đồng bộ đám mây, Xóa dữ liệu)
    ├── Chia sẻ chuyên gia (SpecialistSharing & đề xuất đã duyệt)
    └── Chẩn đoán kỹ thuật (Thu gọn mặc định — SystemStatus)
```

---

## 3. Kiểm toán Khả năng tiếp cận (Accessibility & Responsive)

| Tiêu chí | Yêu cầu mục tiêu | Hiện thực trong `device.css` & TSX | Trạng thái |
|---|---|---|---|
| **Vùng chạm trẻ em** | `>= 64px` (64 dp) | Thẻ AAC, nút micro, nút chọn bài học, nút chuyển lượt giữ kích thước tối thiểu `>= 64px`. | **PASS (CSS/Code)** |
| **Vùng chạm phụ huynh** | `>= 48px` (48 dp) | Các nút điều hướng Bottom Nav, Rail, action buttons, chip chọn ngày đạt `min-height: 48px`. | **PASS (CSS/Code)** |
| **Độ tương phản màu** | WCAG AA `>= 4.5:1` | Hệ thống biến màu `--eve-*` với nền dịu ấm `#f8fafc`/`#ffffff`, chữ chính `#0f172a`, màu nhấn xanh `#0f766e` / `#1d4ed8` đạt chuẩn tương phản cao. | **PASS (CSS/Code)** |
| **Giảm chuyển động** | `prefers-reduced-motion: reduce` | Đã bổ sung media query tắt/rút ngắn transition & animation trên toàn bộ giao diện. | **PASS (CSS/Code)** |
| **Safe-Area / Tai thỏ** | Không che bởi thanh trạng thái / thanh điều hướng | Áp dụng `100dvh` và `env(safe-area-inset-top/bottom/left/right)` cho Header và Bottom Nav. | **PASS (CSS/Code)** |
| **Phóng to chữ 200% & Responsive** | Không vỡ layout, không che nút ở 360px / 412px / 768px / 1280px | Sử dụng `flex-wrap`, lưới linh hoạt, cuộn ngang có kiểm soát ở dải ngày, không khóa cứng chiều cao nút. | **PASS (CSS/Build)** · Cần nghiệm thu thị giác thêm trên điện thoại thật |
| **TalkBack & Screen Reader** | Nhãn `aria-label`, `aria-live`, vai trò `tablist`/`tab`/`status` | Đã gắn `aria-live="polite"`, `role="tablist"`, `aria-current="page"`, nhãn nút rõ nghĩa; kiểm thử TalkBack thực tế trên điện thoại đang **BLOCKED** (chưa có máy thật kết nối). | **PARTIAL / BLOCKED (Device)** |
