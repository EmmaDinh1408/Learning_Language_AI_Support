# EVE 4.2 — Kiểm thử Câu dài & Áp lực tới 1.000 Thẻ (Long-Sentence Stress Test)

**Tệp kiểm thử:** [`backend/test_eve_42.py`](../../backend/test_eve_42.py) (`test_unlimited_sentence_lengths_and_1000_card_stress`) & [`backend/benchmark_aac_v42.py`](../../backend/benchmark_aac_v42.py)  
**Dữ liệu đo:** [`backend/data/aac_benchmark_results_v42.json`](../../backend/data/aac_benchmark_results_v42.json)

---

## 1. Mục tiêu kiểm thử

Xác minh việc gỡ bỏ hoàn toàn giới hạn 5 thẻ cũ của EVE 4.1 ở cả 3 lớp (Frontend Composer, Backend SQLite/API và Audio Playback), đảm bảo:
1. Lưu và đọc lại toàn vẹn 100% câu dài từ `1` đến `1.000` thẻ trong SQLite (`device_events.card_ids`) không cắt cụt hay hỏng JSON.
2. Phân tích Intelligent AAC (`POST /api/v2/aac/analyze`) giữ độ phức tạp **O(1)** theo cửa sổ mệnh đề cuối (`activeWindowSize`), không chậm dần tuyến tính khi câu dài 500–1.000 thẻ.
3. Gợi ý ngữ nghĩa ở cuối câu 1.000 thẻ vẫn chính xác tuyệt đối (ví dụ kết thúc bằng `... Con muốn uống` → luôn gợi ý `water`, `milk` và loại trừ `bread`).
4. Trình phát âm thanh chia lô tuần tự (`12` clip/lô WAV trong [`deviceAudio.ts`](../../frontend/src/deviceAudio.ts), `320` ký tự/đoạn trong [`speech.ts`](../../frontend/src/speech.ts)) và dừng ngay khi bấm Dừng.

---

## 2. Kết quả đo Độ trễ O(1) từ 1 đến 1.000 Thẻ

| Số thẻ trong câu | Độ trễ trung bình (ms) | Độ trễ p95 (ms) | Cửa sổ phân tích (`activeWindowSize`) | Gợi ý Top-3 ở cuối câu | Ngữ nghĩa đúng (`semanticOk`) | Lưu/đọc SQLite toàn vẹn |
|---:|---:|---:|---:|---|---|---|
| **1** | 3.691 | 4.123 | 1 | `want`, `core_not`, `hurt` | `true` | PASS |
| **5** | 3.134 | 3.515 | 3 | `water`, `milk`, `cust_juice` | `true` | PASS |
| **10** | 3.112 | 3.239 | 3 | `water`, `milk`, `cust_juice` | `true` | PASS |
| **20** | 7.642 | 14.763 | 3 | `water`, `milk`, `cust_juice` | `true` | PASS |
| **50** | 8.231 | 11.022 | 3 | `water`, `milk`, `cust_juice` | `true` | PASS |
| **100** | 6.236 | 6.501 | 3 | `water`, `milk`, `cust_juice` | `true` | PASS |
| **200** | 6.262 | 6.375 | 3 | `water`, `milk`, `cust_juice` | `true` | PASS |
| **500** | 3.389 | 4.588 | 3 | `water`, `milk`, `cust_juice` | `true` | PASS |
| **1,000** | **4.449** | **6.596** | **3** | `water`, `milk`, `cust_juice` | **`true`** | **PASS (1.000/1.000 thẻ)** |

---

## 3. Kiểm tra trùng lặp, dấu câu & nhiều đoạn văn

- `test_duplicates_punctuation_paragraphs_and_guest_mode` trong `backend/test_eve_42.py` xác minh câu có thẻ lặp (`more`, `more`), dấu phẩy, chấm than, dấu hỏi và xuống dòng (`punct_newline`) được đếm đúng `paragraphCount = 2`, `clauseCount >= 2`, giữ nguyên thứ tự gốc và trả đúng `revision`.
- **Trạng thái nghiệm thu âm thanh/cuộn thực tế trên thiết bị Android 4 GB RAM:** `BLOCKED` do `BLK-01` (không có máy Android kết nối ADB trong phiên build).
