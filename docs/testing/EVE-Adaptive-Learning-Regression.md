# EVE 4.2.1 — Adaptive Learning Path Regression Report

**Ngày kiểm thử:** 2026-12-10  
**Phiên bản:** EVE 4.2.1  
**Bộ kiểm thử tự động:** `backend/test_eve_421.py::Eve421AdaptiveLearningRegressionTests::test_three_synthetic_profiles_mastery_recalc_daily_lessons_sync_and_no_reset`  
**Kết quả:** **PASS** (100% khẳng định đạt trên cả 3 hồ sơ tổng hợp)

---

## 1. Thiết kế 3 hồ sơ tổng hợp kiểm thử (Zero Real Child Data)

| Hồ sơ | Đặc điểm dữ liệu nạp | Mục tiêu kiểm chứng |
|---|---|---|
| **Profile A (Bé An — Đã có tiến độ bài học)** | Đã hoàn thành 1 bài học hôm nay (`POST /api/v2/lessons/progress` → `completed = true`); phụ huynh xác nhận thành thạo chủ đề `need` (`parent_confirmed`), sau đó đánh dấu `food` cần ôn lại (`needs_review`). | Xác minh `recalculate` trả `status == "changed"`, cập nhật đúng `recommended_next_topics` và `DailyLessons`, đồng thời **không reset** bài học đã hoàn thành. |
| **Profile B (Bé Bình — Ít dữ liệu)** | Hồ sơ mới tạo, chưa có sự kiện tương tác hay đánh giá phụ huynh. | Xác minh khi bấm `"Cập nhật lộ trình"`, hệ thống trả rõ ràng `status == "insufficient_data"` kèm thông báo tiếng Việt thân thiện, không tạo thay đổi giả. |
| **Profile C (Bé Chi — Trạng thái ổn định)** | Đã có dữ liệu baseline và không phát sinh tương tác/chỉnh sửa mới giữa 2 lần bấm cập nhật liên tiếp. | Xác minh lần bấm lại không có thay đổi trả `status == "unchanged"` (ổn định, idempotent). |

---

## 2. Ma trận kết quả kiểm thử hồi quy (`ADAPT-001` – `ADAPT-008`)

| Mã TC | Kịch bản kiểm thử | Kết quả thực tế | Trạng thái |
|---|---|---|---|
| **ADAPT-001** | Lưu baseline snapshot (`kg_path_snapshots`) tự động khi mở Lộ trình hoặc trước khi phụ huynh chỉnh sửa | `ensure_baseline_snapshot()` ghi nhận trạng thái trước khi sửa; lần cập nhật đầu tiên sau khi phụ huynh xác nhận trả đúng diff | **PASS** |
| **ADAPT-002** | Phụ huynh đánh dấu chủ đề `need` là **Đã thành thạo (`parent_confirmed`)** → bấm **Cập nhật lộ trình** | Node `need` đổi trạng thái thành `mastered` với `overrideSource = "parent_confirmed"`; `recalculate` trả `status = "changed"`, loại `need` khỏi danh sách cần tập trung và đưa kỹ năng kế tiếp lên ưu tiên | **PASS** |
| **ADAPT-003** | Phụ huynh đánh dấu chủ đề `food` là **Cần ôn lại (`needs_review`)** → bấm **Cập nhật lộ trình** | Node `food` được đẩy lên đầu danh sách gợi ý luyện tập (`recommended_next_topics`) và `diff.weakAreasAdded` phản ánh chính xác | **PASS** |
| **ADAPT-004** | Đồng bộ tức thì sang màn hình **Bài học hằng ngày (`GET /api/v2/lessons`)** | Danh sách bài học tự động (`_build_auto_lessons` trong `backend/lessons.py`) phản ánh ngay chủ đề ưu tiên mới sau khi lộ trình đổi | **PASS** |
| **ADAPT-005** | **Không bao giờ reset tiến độ đã hoàn thành** khi cập nhật lộ trình | Bài học Profile A đã hoàn thành trước khi bấm `"Cập nhật lộ trình"` vẫn giữ nguyên `completed = true` sau mọi lần cập nhật | **PASS** |
| **ADAPT-006** | Tính ổn định (Idempotency) khi bấm `"Cập nhật lộ trình"` 2 lần liên tiếp mà không có dữ liệu mới | Lần thứ 2 trả `status = "unchanged"`, giữ nguyên danh sách gợi ý và điểm thành thạo | **PASS** |
| **ADAPT-007** | Xử lý hồ sơ chưa có dữ liệu (`Profile B`) | Trả `status = "insufficient_data"` với giải thích tiếng Việt rõ ràng thay vì im lặng hoặc lỗi 500 | **PASS** |
| **ADAPT-008** | Cô lập dữ liệu Lộ trình thích ứng giữa 3 hồ sơ A, B, C | Override và snapshot của Profile A không ảnh hưởng tới Profile B hoặc Profile C | **PASS** |
