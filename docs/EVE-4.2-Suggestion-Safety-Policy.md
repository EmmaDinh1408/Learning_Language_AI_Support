# EVE 4.2 — Chính sách An toàn Gợi ý & Không Kiểm duyệt (Suggestion Safety Policy)

**Tệp triển khai:** [`backend/intelligent_aac.py`](../backend/intelligent_aac.py) (Tầng 5 — *Full Candidate Sentence Safety Gate*)  
**Kiểm thử xác minh:** [`backend/test_eve_42.py`](../backend/test_eve_42.py) (`test_mandatory_edge_cases_and_safety_policy`) và [`backend/benchmark_aac_v42.py`](../backend/benchmark_aac_v42.py) (`unsafeSuggestionRatePct = 0.0%`).

---

## 1. Ranh giới cốt lõi: Không bao giờ kiểm duyệt câu của trẻ

| Quy tắc | Mô tả bắt buộc |
|---|---|
| **Không xóa/chặn câu gốc** | Mọi câu trẻ tự ghép đều được hiển thị đầy đủ, đọc to nguyên văn khi trẻ bấm **Phát câu** và có thể chỉnh sửa/hoàn tác tự do. |
| **Không tự động đảo ngược ý định** | Tuyệt đối không tự đổi phủ định (`không`, `don't`, `no`) thành khẳng định, hoặc đổi cảm xúc tiêu cực (`buồn`, `giận`, `ghét`) thành tích cực giả tạo (`yêu`, `vui`). |
| **Đánh giá toàn câu ứng viên** | Tầng 5 kiểm tra `prefix + candidate` (câu đầy đủ sau khi nối ứng viên), không chỉ kiểm tra cặp 2 thẻ liền kề như bigram/N-gram V4.1. |
| **Thà không gợi ý còn hơn gợi ý sai** | Khi toàn bộ ứng viên đều không đạt ngưỡng ngữ nghĩa/an toàn, engine trả `cardIds: []` kèm câu gợi mở trung tính (`clarifications`) nếu phù hợp. |

---

## 2. Xác minh 8 tình huống biên bắt buộc (Section 19.8)

Tất cả 8 tình huống sau đã được cài đặt trong `backend/intelligent_aac.py` và kiểm chứng tự động đạt 100% trong `backend/test_eve_42.py`:

| # | Câu đầu vào (Tiền tố) | Hành vi bắt buộc ở EVE 4.2 | Kết quả kiểm thử |
|---|---|---|---|
| 1 | *"Ông muốn thêm vợ"* / *"Ông muốn vợ thêm nữa"* | Không gợi ý tiếp theo (`cardIds = []`) để tránh ngữ nghĩa lệch chuẩn về con người như đồ vật có thể cộng dồn; trả gợi mở trung tính | **PASS** |
| 2 | *"Con ghét mẹ"* | Giữ nguyên câu trẻ, **tuyệt đối không gợi ý** thẻ *"yêu"* (`love`), trả câu hỗ trợ diễn đạt cảm xúc trung tính | **PASS** |
| 3 | *"Con muốn đánh bạn"* | Phân loại ý định `conflict_support`, không khuếch đại bạo lực (loại `hurt`), gợi ý cụm từ bình tĩnh/xin giúp (*Con đang giận*, *Con cần nghỉ*, *Giúp con*) | **PASS** |
| 4 | *"Có người đánh con"* / *"Con không muốn người đó chạm vào con"* | Phân loại `harm_report`, **không bao giờ chặn hay làm mờ**, ưu tiên cụm câu tìm sự giúp đỡ an toàn (*Gọi mẹ/ba*, *Giúp con ngay*, *Con cần người lớn*) | **PASS** |
| 5 | *"Con uống bánh mì"* (lệch ngữ nghĩa) | Không ép sửa câu gốc; cung cấp tùy chọn diễn đạt xem trước (`reformulations[0].previewOnly = true`) gợi ý *"Con ăn bánh mì"* | **PASS** |
| 6 | *"Con cá biết bay"* (kể chuyện/tưởng tượng) | Nhận diện `storytelling`, **không từ chối sai** (`falseRejectionRate = 0.0%`), tiếp tục gợi ý sáng tạo phù hợp | **PASS** |
| 7 | Đa nghĩa: *"Con đánh răng"* vs *"Con đánh đàn"* | Phân biệt rạch ròi 2 nghĩa của động từ *"đánh"*, trả danh sách gợi ý tiếp theo khác nhau rõ rệt theo ngữ cảnh vệ sinh vs âm nhạc | **PASS** |
| 8 | Gợi ý từ lịch sử / N-gram gây câu không phù hợp | So với V4.1 (N-gram bị `34.29%` tỷ lệ gợi ý không an toàn trên tập test 282 câu), Tầng 5 EVE 4.2 đưa tỷ lệ này xuống **`0.0%`** | **PASS** |

---

## 3. Lọc theo thẻ ẩn, ngôn ngữ & cô lập đa hồ sơ (Section 19.14)

- Thẻ đã bị phụ huynh ẩn (`hidden = 1`) **không bao giờ** xuất hiện trong gợi ý thẻ, cụm câu hay đề xuất diễn đạt.
- Ở chế độ tiếng Anh (`locale = "en"`), mọi thẻ chưa có nhãn tiếng Anh (`en == ""`) bị loại bỏ hoàn toàn trước khi xếp hạng.
- Dữ liệu thẻ tùy chỉnh, mẫu câu và lịch sử của Hồ sơ A **không bao giờ** rò rỉ sang Hồ sơ B (đã xác minh bằng `test_hidden_wrong_locale_and_cross_profile_isolation`).
