# EVE 4.2.2 — Persistent Learning State & Vocabulary/Sentence Patterns Audit (Milestones F & G)

**Phiên bản:** EVE 4.2.2 (`versionCode 20`, `versionName 4.2.2`)  
**Ngày kiểm toán:** 2026-12-10  
**Trạng thái:** **IMPLEMENTED / PASS (92/92 Backend Tests + Frontend Type-check/Build PASS)**

---

## 1. Vấn đề đã khắc phục

1. **Mất tiến độ ôn tập khi chuyển tab / tải lại / khởi động lại app (Milestone F):** Trước EVE 4.2.2, vị trí thẻ đang luyện và danh sách thẻ đã hoàn thành trong màn Luyện nói chủ yếu giữ trong React state nên chuyển tab hoặc mở lại ứng dụng là bị reset về đầu.
2. **Trộn lẫn luyện Từ vựng đơn và ghép Mẫu câu (Milestone G):** Trẻ cần hai không gian tách biệt rõ ràng, mỗi phần có tiến độ độc lập, âm thanh riêng và hỗ trợ nhiều biến thể câu tự nhiên.

---

## 2. Thiết kế lưu trữ bền vững & ranh giới quyền riêng tư

### 2.1 Cơ sở dữ liệu SQLite (`backend/adaptive_learning.py`)
- **`learning_sessions`:** Lưu phiên học hoạt động theo khóa duy nhất `(account_id, profile_id, locale, day, session_type)` với `session_type ∈ {"vocabulary", "sentence_patterns"}`, gồm `current_index`, `completed_ids_json`, `total_items`, `status`, `updated_at`.
- **`sentence_patterns`:** Lưu 10 mẫu câu song ngữ cốt lõi tích hợp sẵn (`BUILTIN_SENTENCE_PATTERNS`) cùng các mẫu câu do phụ huynh duyệt xuất bản từ Content Studio (`save_sentence_patterns`).
- **Hợp nhất kế hoạch (`plan()`):** Tự động gắn tiến độ phiên hoạt động vào kế hoạch ôn trong ngày để khôi phục đúng thẻ đang học dở sau khi chuyển tab, tải lại trang hoặc khởi động lại tiến trình.

### 2.2 Ranh giới quyền riêng tư khi `history = false` (`backend/workspace.py`)
- Khi phụ huynh **bật** lưu lịch sử (`history = true`): `POST /api/v2/learning/session` ghi idempotent vào bảng SQLite `learning_sessions`.
- Khi phụ huynh **tắt** lưu lịch sử (`history = false`): dữ liệu phiên chỉ nằm trong RAM tạm `self._ephemeral_learning_sessions` (giữ trạng thái trong phiên hiện tại nhưng **0 hàng** ghi xuống SQLite).
- Khi phụ huynh bấm **Xóa lịch sử** (`POST /api/v2/parent/erase`): xóa sạch đồng thời `device_card_reviews`, `learning_sessions` trong SQLite **và** `self._ephemeral_learning_sessions` trong RAM (đã kiểm chứng bằng `test_review_intervals_are_localized_idempotent_and_cleared_with_history` PASS).

---

## 3. Tách riêng `Từ vựng` và `Mẫu câu` (`frontend/src/VocabularyReview.tsx`)

| Sub-tab | Thành phần | Chức năng chính | Lưu trạng thái |
|---|---|---|---|
| **`Từ vựng`** | `VocabularyReview` | Luyện từng từ đơn (nghe mẫu, thu âm/đối sánh, `Ôn lại` / `Con nhớ rồi`), khôi phục đúng vị trí thẻ đang học | `session_type = "vocabulary"` + `sessionStorage` ghi nhớ sub-tab |
| **`Mẫu câu`** | `SentencePatternsPractice` | Ghép mẫu câu bằng các thẻ từ tương tác, chấp nhận nhiều biến thể câu tự nhiên, có nút **Nghe mẫu**, **Nghe lại**, **Dừng** và phản hồi giọng nói qua `audioManager.speak(...)` | `session_type = "sentence_patterns"` độc lập hoàn toàn với `Từ vựng` |

---

## 4. Bằng chứng kiểm thử tự động

- `backend/test_eve_422.py`:
  - Khôi phục phiên `vocabulary` & `sentence_patterns` qua chu kỳ đóng/mở lại `Database` & `DeviceWorkspace` (mô phỏng khởi động lại ứng dụng) — **PASS**.
  - Đảm bảo `COUNT(*) = 0` trong `learning_sessions` khi `history = false` — **PASS**.
  - Kiểm chứng 10 mẫu câu song ngữ tích hợp + mẫu câu xuất bản mới từ Content Studio — **PASS**.
- `backend/test_workspace.py`:
  - `test_review_intervals_are_localized_idempotent_and_cleared_with_history` — **PASS**.
