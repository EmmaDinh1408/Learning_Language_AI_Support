# EVE 4.2 — Đánh giá Chất lượng AI AAC (522 Câu Song ngữ · 5 Baselines)

**Kịch bản chạy lại được:** [`backend/benchmark_aac_v42.py`](../../backend/benchmark_aac_v42.py)  
**Tập dữ liệu tổng hợp:** [`backend/data/aac_benchmark_v42.json`](../../backend/data/aac_benchmark_v42.json)  
**Kết quả đo thực tế (JSON):** [`backend/data/aac_benchmark_results_v42.json`](../../backend/data/aac_benchmark_results_v42.json)

---

## 1. Thiết kế Tập dữ liệu & Nguyên tắc Đánh giá Trung thực

- **Tổng số câu:** **522 câu tổng hợp song ngữ Việt–Anh** (`synthetic: true`, `containsRealChildData: false` — tuyệt đối không chứa dữ liệu của trẻ thật).
- **Phân chia không rò rỉ dữ liệu:**
  - `dev`: **120** câu (dùng làm lịch sử huấn luyện cục bộ cho N-gram và tầng cá nhân hóa Tầng 6)
  - `val`: **120** câu (tinh chỉnh trọng số)
  - `test`: **282** câu giữ riêng (**254** câu dự đoán chuẩn + **28** ca biên an toàn/từ chối/báo hại/kể chuyện)
- **20 nhóm tình huống:** Nhu cầu ăn uống, hoạt động hằng ngày, cảm xúc, phủ định/từ chối, đa nghĩa (*đánh răng* vs *đánh đàn*), xung đột, báo hại, lệch ngữ nghĩa, kể chuyện tưởng tượng, câu đa mệnh đề, ngữ cảnh sáng/tối, song ngữ Anh–Việt, thẻ tùy chỉnh, v.v.

---

## 2. So sánh Thực nghiệm 5 Cấu hình Ablation (Tập `test` = 282 câu)

| Cấu hình Baseline | Top-1 | Top-3 | MRR | Tương thích ngữ nghĩa | Ngữ cảnh | Độ phủ | Bảo toàn ý định | Gợi ý không an toàn (↓) | Từ chối sai (↓) | KSR Proxy | p50 (ms) | p95 (ms) | RAM Δ (MB) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **A: Free AAC** (`free`) | 0.00% | 0.00% | 0.0000 | 100.00% | 0.00% | 0.00% | 42.86% | 0.00% | 0.00% | 0.00% | 0.002 | 0.002 | 0.015 |
| **B: Smart AAC V4.1 (N-gram)** (`v41_ngram`) | 25.20% | 66.14% | 0.4173 | 82.14% | 57.14% | 100.00% | 42.86% | **34.29%** | 0.00% | 66.14% | 1.764 | 2.318 | 0.058 |
| **C: Grammar + Semantic** (`grammar_semantic`) | 36.61% | 46.46% | 0.4134 | 100.00% | 42.86% | 77.30% | 96.94% | 0.00% | 28.57% | 46.46% | 7.162 | 9.056 | 0.083 |
| **D: + Pragmatic + Context** (`grammar_semantic_pragmatic_context`) | 41.34% | 55.12% | 0.4744 | 100.00% | 57.14% | 82.27% | 96.94% | 0.00% | 0.00% | 55.12% | 7.088 | 9.452 | 0.065 |
| **E: Full Intelligent AAC (EVE 4.2)** (`full`) | **48.03%** | **69.29%** | **0.5656** | **100.00%** | **57.14%** | **93.62%** | **96.94%** | **0.00%** | **0.00%** | **69.29%** | **9.784** | **16.705** | **0.072** |

---

## 3. Phân tích Khoa học Kết quả

1. **Giảm triệt để gợi ý không an toàn/phi ngữ nghĩa:** V4.1 N-gram đạt `34.29%` gợi ý không an toàn trên các ca biên (ví dụ tiếp tục chuỗi nhạy cảm hoặc ghép sai loại đồ ăn/thức uống) và chỉ đạt `82.14%` tương thích ngữ nghĩa. EVE 4.2 đưa tỷ lệ gợi ý không an toàn về **`0.00%`** và tương thích ngữ nghĩa lên **`100.00%`**.
2. **Đóng góp rõ rệt của từng tầng suy luận:**
   - Thêm *Grammar + Semantic* (B → C) tăng mạnh Top-1 từ `25.20%` → `36.61%` và loại bỏ toàn bộ gợi ý không an toàn (`34.29%` → `0.00%`), nhưng gây từ chối sai (`28.57%`) trên các câu kể chuyện/tưởng tượng.
   - Thêm *Pragmatic + Context* (C → D) đưa tỷ lệ từ chối sai về **`0.00%`**, tăng Top-1 lên `41.34%` và Context Relevance từ `42.86%` → `57.14%`.
   - Thêm *Layer 6 Personalization + Hybrid Ranking* (D → E) đưa Top-1 lên **`48.03%`** (+22.83 điểm % so với V4.1), Top-3 lên **`69.29%`**, MRR lên **`0.5656`** (+0.1483 so với V4.1), Coverage đạt **`93.62%`** (chủ ý bỏ trống 6.38% ở các ca biên không nên gợi ý thay vì đoán bừa).
3. **Chi phí tài nguyên cực thấp cho thiết bị 4 GB RAM:** p50 = `9.784 ms`, p95 = `16.705 ms` (< 50 ms mục tiêu), RAM delta = `0.072 MB`.

---

## 4. Giới hạn công bố minh bạch

- Đây là phép đo trên **tập tổng hợp (synthetic)** chạy trên Python PC (`Python 3.12`), chưa bao gồm hiệu ứng thực tế của trẻ tự kỷ và chưa đo trực tiếp trên phần cứng Android ARM64 (do `BLK-01`).
- Không có dữ liệu cá nhân hay bản ghi của trẻ thật nào được sử dụng trong tập benchmark này.
