# EVE 4.2.2 — Offline Content Generation Quality Evaluation (Milestone H)

**Phiên bản:** EVE 4.2.2 (`versionCode 20`, `versionName 4.2.2`)  
**Mô-đun đánh giá:** [`backend/offline_topic_catalog.py`](../../backend/offline_topic_catalog.py) & [`backend/content_studio.py`](../../backend/content_studio.py)  
**Ngày kiểm thử:** 2026-12-10  
**Trạng thái:** **PASS (14/14 bài kiểm thử chuyên biệt trong `backend/test_eve_422.py` + 92/92 toàn bộ Backend PASS)**

---

## 1. Vấn đề nghiêm trọng ở phiên bản trước đã được loại bỏ hoàn toàn

Trước EVE 4.2.2, khi sinh nội dung ngoại tuyến cho chủ đề như **"Động vật (20 thẻ)"**, bộ mẫu cũ sinh ra các thẻ ghép máy vô nghĩa như `"Động vật 1"`, `"Động vật đẹp"`, `"Con muốn Động vật"` hoặc chèn từ không liên quan để đủ số lượng.

Ở **EVE 4.2.2**, cơ chế sinh ngoại tuyến được thiết kế lại hoàn toàn theo 3 nguyên tắc:
1. **15 chủ đề cụ thể được biên soạn chuẩn song ngữ Việt–Anh** (không sinh ghép chuỗi giả).
2. **Trung thực tuyệt đối về số lượng:** Nếu phụ huynh yêu cầu nhiều hơn số từ thực có của chủ đề (ví dụ yêu cầu 20 thẻ cho chủ đề `Cảm xúc` chỉ có 12 từ chuẩn), hệ thống trả đúng 12 từ chuẩn kèm cảnh báo minh bạch — **tuyệt đối không nhồi từ lạc đề**.
3. **Từ chối trung thực với chủ đề chưa hỗ trợ ngoại tuyến:** Trả `status = "failed"`, `provider = "unsupported_offline"`, thông báo *"EVE chưa có đủ dữ liệu ngoại tuyến cho chủ đề này..."* kèm `suggestedTopics` để phụ huynh chọn nhanh hoặc dùng Cloud AI.

---

## 2. Danh mục 15 chủ đề ngoại tuyến đã kiểm chứng (`backend/offline_topic_catalog.py`)

| # | Mã chủ đề | Tên tiếng Việt | Tên tiếng Anh | Số từ chuẩn | Kết quả kiểm thử |
|---:|---|---|---|---:|---|
| 1 | `animals` | Động vật | Animals | **20** | **PASS** (20 con vật thật, 0 từ rác) |
| 2 | `fruits` | Trái cây | Fruits | **16** | **PASS** |
| 3 | `vegetables` | Rau củ | Vegetables | **14** | **PASS** |
| 4 | `drinks` | Đồ uống | Drinks | **12** | **PASS** |
| 5 | `family` | Gia đình | Family | **14** | **PASS** |
| 6 | `vehicles` | Phương tiện giao thông | Vehicles | **14** | **PASS** |
| 7 | `professions` | Nghề nghiệp | Professions | **12** | **PASS** |
| 8 | `school` | Trường học | School | **14** | **PASS** |
| 9 | `household` | Đồ dùng trong nhà | Household Items | **14** | **PASS** |
| 10 | `emotions` | Cảm xúc | Emotions | **12** | **PASS** |
| 11 | `body` | Bộ phận cơ thể | Body Parts | **14** | **PASS** |
| 12 | `daily_activities` | Hoạt động hằng ngày | Daily Activities | **14** | **PASS** |
| 13 | `colors` | Màu sắc | Colors | **12** | **PASS** |
| 14 | `weather` | Thời tiết | Weather | **10** | **PASS** |
| 15 | `clothing` | Quần áo | Clothing | **12** | **PASS** |
| **Tổng** | **15 chủ đề** | | | **204 từ vựng song ngữ chuyên biệt** | **15/15 PASS** |

---

## 3. Bộ lọc kiểm duyệt ngữ nghĩa (Semantic Coherence Guard — `_d3_validate_draft`)

- Tự động phát hiện và từ chối mọi thẻ chứa mẫu ghép máy cấm (`BANNED_GENERIC_TEMPLATE_VI/EN`, ví dụ thẻ kết thúc bằng số đếm vô nghĩa kiểu `"Chủ đề 1"`, `"Topic 2"` hoặc lặp khuôn `"Con muốn <chủ đề>"`).
- Hỗ trợ nhận diện bí danh song ngữ không phân biệt dấu tiếng Việt (ví dụ `"dong vat"`, `"con vat"`, `"Động vật nông trại"`, `"animals"`, `"phuong tien"`, `"trai cay"`).
- Hỗ trợ tạo gói **`sentence_pattern_pack`** và xuất bản nguyên tử `sentencePatterns` vào bảng SQLite `sentence_patterns` để trẻ luyện ngay tại **Luyện nói → Mẫu câu**.

---

## 4. Kết quả chạy kiểm thử thực tế (`backend/test_eve_422.py`)

- `test_offline_animals_20_cards_real_animals_zero_generic_junk` — **PASS**
- `test_offline_all_15_topics_generate_coherent_bilingual_cards` — **PASS**
- `test_offline_partial_count_honesty_never_pads_with_unrelated_words` — **PASS**
- `test_offline_unsupported_topic_refuses_honestly_with_suggestions` — **PASS**
- `test_semantic_validation_rejects_generic_template_cards` — **PASS**
- `test_sentence_pattern_pack_publishes_to_sqlite_sentence_patterns` — **PASS**
