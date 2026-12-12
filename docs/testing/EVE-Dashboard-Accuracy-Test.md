# EVE 4.2.1 — Progress Dashboard Accuracy Test Report

**Ngày kiểm thử:** 2026-12-10  
**Phiên bản:** EVE 4.2.1  
**Bộ kiểm thử tự động:** `backend/test_eve_421.py::Eve421DashboardAccuracyTests::test_dashboard_1d_7d_30d_boundaries_across_year_rollover_and_profile_isolation`  
**Kết quả:** **PASS** (100% khẳng định đạt)

---

## 1. Dữ liệu tổng hợp kiểm thử (40+ ngày vắt qua năm 12/2025 → 01/2026)

Ngày tham chiếu (`day`): **`2026-01-20`**.  
Các mốc ranh giới cửa sổ thời gian:
- **Hôm nay (1 ngày):** `2026-01-20`
- **7 ngày gần nhất:** `2026-01-14` .. `2026-01-20`
- **30 ngày gần nhất:** `2025-12-22` .. `2026-01-20` (vắt qua mốc giao thừa 31/12/2025 → 01/01/2026)
- **Ngoài cửa sổ 30 ngày:** `2025-12-21` và `2025-12-12` (30+ ngày trước — phải bị loại hoàn toàn)

Dữ liệu sự kiện tổng hợp được nạp cho **Hồ sơ A** (và giữ trống hoàn toàn cho **Hồ sơ B** để kiểm tra cô lập đa hồ sơ):

| Mốc ngày | Khoảng cách | Sự kiện nạp vào SQLite | Dự kiến thuộc 1d | Dự kiến thuộc 7d | Dự kiến thuộc 30d |
|---|---|---|---:|---:|---:|
| `2026-01-20` | Hôm nay (0d) | 2 AAC (`water`), 1 Practice (`water`), 1 Lesson | 2 AAC / 1 Prac / 1 Les | Có | Có |
| `2026-01-14` | Biên 7 ngày (-6d) | 3 AAC (`eat`) | Không | Có | Có |
| `2026-01-13` | Ngoài 7 ngày, trong 30d (-7d) | 4 AAC (`play`), 1 Scenario, 1 Lesson | Không | Không | Có |
| `2025-12-22` | Biên 30 ngày vắt năm (-29d) | 5 AAC (`happy`) | Không | Không | Có |
| `2025-12-21` | Ngoài 30 ngày (-30d) | 6 AAC (`sleep`) | Không | Không | **KHÔNG** |
| `2025-12-12` | Ngoài 30 ngày (-39d) | 7 AAC (`sleep`) | Không | Không | **KHÔNG** |
| **Tổng kỳ vọng** | | | **2 AAC, 1 Prac, 0 Scen, 1 Les** | **5 AAC, 1 Prac, 0 Scen, 1 Les** | **14 AAC, 1 Prac, 1 Scen, 2 Les** |

---

## 2. Ma trận kiểm thử độ chính xác Dashboard (`DATA-001` – `DATA-008`)

| Mã TC | Kịch bản kiểm thử | Kết quả thực tế | Trạng thái |
|---|---|---|---|
| **DATA-001** | Kiểm tra ranh giới **Hôm nay (1 ngày)** (`summaryToday`) | `aac=2`, `practice=1`, `scenario=0`, `lessons=1` — khớp chính xác | **PASS** |
| **DATA-002** | Kiểm tra ranh giới **7 ngày** (`summary7`, `days`) gồm đúng biên `-6d` (`2026-01-14`) và loại `-7d` (`2026-01-13`) | `len(days)=7`, `aac=5`, `practice=1`, `scenario=0`, `lessons=1` — khớp chính xác | **PASS** |
| **DATA-003** | Kiểm tra ranh giới **30 ngày** (`summary30`, `days30`, `activeDays30`) vắt qua giao thừa 2025→2026, gồm đúng biên `-29d` (`2025-12-22`) và loại `-30d` (`2025-12-21`) | `len(days30)=30`, `aac=14` (`!= 5`), `practice=1`, `scenario=1`, `lessons=2`, `activeDays30=4` — khác hẳn 7 ngày và khớp chính xác | **PASS** |
| **DATA-004** | Kiểm tra thống kê **Top thẻ dùng nhiều (`cardUsage30`)** theo đúng cửa sổ 30 ngày | `happy` (biên `-29d`) = `5`, `play` (`-7d`) = `4`, `eat` (`-6d`) = `3`, `water` (`0d`) = `2`; thẻ `sleep` (`-30d`/`-39d`) **không xuất hiện** trong `cardUsage30` | **PASS** |
| **DATA-005** | Loại bỏ KPI `"Thẻ đã ẩn"` khỏi màn hình Dashboard Tiến độ | Kiểm tra tĩnh `DeviceParent.tsx#ProgressDashboard`: 0 KPI/thẻ đếm `"Thẻ đã ẩn"`; tính năng lọc/khôi phục thẻ ẩn giữ nguyên tại mục **Quản lý thẻ** | **PASS** |
| **DATA-006** | Cô lập số liệu giữa nhiều hồ sơ trẻ (Hồ sơ A có 14 AAC vs Hồ sơ B mới tạo) | Hồ sơ B nhận `summary30.aac == 0`, không rò rỉ dữ liệu từ Hồ sơ A | **PASS** |
| **DATA-007** | Tắt công tắc **Lưu lịch sử** (`history: false`) | Sự kiện AAC mới gửi sau khi tắt trả `{"recorded": false}`; không tự ý xóa dữ liệu cũ đã lưu trước đó (`summary30.aac` giữ nguyên `14`) | **PASS** |
| **DATA-008** | Xóa lịch sử có xác nhận PIN (`POST /api/v2/parent/erase`, `scope: "history"`) + đồng bộ CSV/biểu đồ | Sau khi xóa: `summary30.aac == 0`, `summary7.aac == 0`, `cardUsage30 == {}`; xuất CSV trong `DeviceParent.tsx` dùng đúng chuỗi `days30`/`days` tương ứng bộ lọc `today`/`week`/`month` | **PASS** |
