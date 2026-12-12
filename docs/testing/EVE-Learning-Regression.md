# EVE 4.2.2 — Learning Persistence, Vocabulary & Sentence Patterns Regression Report

**Phiên bản:** EVE 4.2.2 (`versionCode 20`, `versionName 4.2.2`)  
**Ngày kiểm thử:** 2026-12-10  
**Trạng thái:** **PASS (92/92 Backend Tests + 22/22 Model Tests + Frontend Build PASS)**

---

## 1. Ma trận kiểm thử hồi quy luồng học tập

| Mã ca | Mô tả luồng kiểm thử | Tệp kiểm thử | Kết quả |
|---|---|---|---|
| **LRN-01** | Lưu & khôi phục phiên `vocabulary` qua khởi động lại (`Database` + `DeviceWorkspace` mở mới trên cùng file SQLite) | `backend/test_eve_422.py` | **PASS** |
| **LRN-02** | Lưu & khôi phục phiên `sentence_patterns` độc lập hoàn toàn với `vocabulary` | `backend/test_eve_422.py` | **PASS** |
| **LRN-03** | Ranh giới quyền riêng tư: khi `history = false`, lưu tạm RAM trong phiên hiện tại nhưng **`COUNT(*) = 0`** trong bảng SQLite `learning_sessions` | `backend/test_eve_422.py` | **PASS** |
| **LRN-04** | Xóa lịch sử (`POST /api/v2/parent/erase`) xóa sạch đồng thời `device_card_reviews`, `learning_sessions` (SQLite) và `_ephemeral_learning_sessions` (RAM) | `backend/test_workspace.py` | **PASS** |
| **LRN-05** | 10 mẫu câu song ngữ tích hợp (`BUILTIN_SENTENCE_PATTERNS`) + mẫu câu xuất bản mới từ Content Studio hiển thị qua `GET /api/v2/learning/sentence-patterns` | `backend/test_eve_422.py` | **PASS** |
| **LRN-06** | Học thích ứng & 10 dạng Bài học hôm nay (`DailyLessons`) tiếp tục hoạt động, resume idempotent và tôn trọng quyền ghi đè của phụ huynh | `backend/test_eve_41.py`, `backend/test_eve_421.py` | **PASS** |
| **LRN-07** | Dashboard 1 ngày / 7 ngày / 30 ngày (40+ ngày vắt năm 12/2025–01/2026) không hồi quy và không chứa KPI `"Thẻ đã ẩn"` | `backend/test_eve_421.py` | **PASS** |
| **LRN-08** | Intelligent AAC 6 tầng + 166 thẻ từ vựng song ngữ + 11 cụm Thiết yếu + không giới hạn độ dài câu (stress 1.000 thẻ) không hồi quy | `backend/test_eve_42.py`, `backend/test_eve_421.py` | **PASS** |
| **LRN-09** | Giao diện tách 2 sub-tab **`Từ vựng`** và **`Mẫu câu`** ghi nhớ trong `sessionStorage`, chấp nhận biến thể câu tự nhiên, nút Nghe lại/Dừng qua `audioManager` | `frontend/src/VocabularyReview.tsx` (`tsc --noEmit` + Vite build) | **PASS** |
| **LRN-10** | Xác nhận thực địa chuyển tab, khóa màn hình, tắt hẳn app và mở lại trên điện thoại Android thật | Physical Android | **BLOCKED (`BLK-01`)** |

---

## 2. Kết luận hồi quy

- **0** lỗi hồi quy trên toàn bộ 92 ca Backend Python (bao gồm EVE 4.1, EVE 4.2, EVE 4.2.1 và 14 ca mới EVE 4.2.2).
- Quá trình nâng cấp schema SQLite (`learning_sessions`, `sentence_patterns`) là **tiến tới không mất dữ liệu** (`CREATE TABLE IF NOT EXISTS`), giữ nguyên toàn bộ hồ sơ, thẻ ảnh, lịch và lịch sử từ EVE 4.1 / 4.2 / 4.2.1.
