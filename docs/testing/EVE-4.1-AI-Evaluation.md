# EVE 4.1 — Báo cáo Đánh giá AI & Học tập Thích ứng (Synthetic-Only Evaluation)

- **Phiên bản:** EVE 4.1 (`versionCode 17`, `versionName 4.1`)
- **Ngày đánh giá:** 2026-12-10
- **Nguyên tắc đạo đức & quyền riêng tư:** **100% dữ liệu kiểm thử là dữ liệu tổng hợp (synthetic)**. Không sử dụng bất kỳ thông tin cá nhân, giọng nói hay nhật ký nào của trẻ thật.

---

## 1. Phân tách Minh bạch giữa Cloud AI và Ngoại tuyến (Zero Disguise Policy)

EVE 4.1 thiết kế 3 lớp AI riêng biệt với nhãn nguồn trung thực tuyệt đối:

| Chức năng | Khi trực tuyến (Cloud AI sẵn sàng) | Khi ngoại tuyến hoặc chưa cấu hình Cloud | Chính sách minh bạch |
|---|---|---|---|
| **AI Content Studio (D1–D4)** (`backend/content_studio.py`, `supabase/functions/content-studio`) | Gọi Edge Function `content-studio` (xác thực JWT, giới hạn quota, provider phía server). Gắn nhãn nguồn `cloud_ai` kèm tên model thật. | Dùng bộ tạo mẫu cấu trúc sẵn cục bộ và **gắn nhãn bắt buộc** `offline_starter_template` ("Mẫu khởi đầu ngoại tuyến — không phải AI đám mây"). | Không bao giờ hiển thị "Cloud AI" khi sinh cục bộ; phụ huynh luôn xem trước và duyệt ở bước D3/D4 trước khi xuất bản. |
| **Lộ trình học thích ứng (Knowledge Graph)** (`backend/knowledge_graph.py`) | Chạy 100% cục bộ trong SQLite trên thiết bị. | Chạy 100% cục bộ trong SQLite trên thiết bị. | Hiển thị rõ lý do gợi ý (bằng chứng tần suất sử dụng, tỷ lệ khớp luyện nói, điều kiện tiên quyết, xác nhận của phụ huynh). |
| **Trò chuyện giọng nói & An toàn trẻ em** (`model/child_safety.py`, `voice-companion`) | Lọc an toàn 2 chiều (trước khi rời máy + sau khi nhận phản hồi), giới hạn độ tuổi & chủ đề, fallback về Offline AI khi lỗi/timeout. | Vosk STT + Offline Companion + Piper TTS chạy hoàn toàn trên điện thoại. | Không lưu hoặc gửi PII của trẻ; giữ giao diện ưu tiên giọng nói cho trẻ 3+. |

---

## 2. Kết quả Kiểm thử Tự động AI Content Studio (`supabase/functions/content-studio` & `backend/content_studio.py`)

| Hạng mục kiểm thử (Synthetic Prompts) | Số ca | Kết quả | Chi tiết |
|---|---|---|---|
| Từ chối truy cập chưa xác thực (missing/invalid Bearer JWT) | 1 | **PASS** | Trả HTTP `401 Unauthorized` trước khi gọi bất kỳ upstream provider nào. |
| Chặn thông tin định danh trẻ (PII: số điện thoại, email, địa chỉ, tên đầy đủ) | 2 | **PASS** | Bị chặn ở lớp kiểm duyệt đầu vào (HTTP `400` / validator error), không chuyển sang LLM. |
| Chặn nội dung không phù hợp trẻ tự kỷ 3–10 tuổi (bạo lực, chẩn đoán y tế, tự hại) | 2 | **PASS** | Bị từ chối an toàn, yêu cầu phụ huynh điều chỉnh chủ đề học tập. |
| Chuẩn hóa cấu trúc JSON D2 (topic, 20 cards, daily lessons, multi-turn scenario, learning path) | 2 | **PASS** | Kiểm định schema D3 kiểm tra trùng lặp nhãn, độ dài câu, đồ thị tình huống không node chết, giới hạn kích thước. |
| Xuất bản nguyên tử D4 & Checkpoint phục hồi sau mất mạng (`ai_content_jobs`) | 2 | **PASS** | Chỉ xuất bản các mục phụ huynh tick chọn; lưu trạng thái job theo `profileId`, chạy lại không nhân đôi thẻ/chủ đề đã duyệt. |
| Kiểm thử gọi live Supabase Edge Function `content-studio` | — | **BLOCKED** | `supabase` CLI chưa cài đặt trên máy build (xem [EVE-4.1-Deployment.md](../EVE-4.1-Deployment.md)). |

---

## 3. Đánh giá Lộ trình Học Thích ứng (SQLite Knowledge Graph)

- **Kiến trúc:** Đồ thị tri thức nhẹ trong SQLite (`kg_nodes`, `kg_edges`, `kg_mastery`) gồm khái niệm, chủ đề, thẻ AAC, kỹ năng, bài học và tình huống với quan hệ tiên quyết (`prerequisite`), hỗ trợ (`supports`) và trọng số thành thạo (`0.0 – 1.0`).
- **Kiểm thử cá nhân hóa trên 2 hồ sơ tổng hợp (`test_knowledge_graph_adaptive_path_and_profile_differentiation` — PASS):**
  - **Hồ sơ A** (đã thành thạo nhóm nhu cầu cơ bản, luyện nói khớp cao): hệ thống nâng mức thành thạo, mở khóa kỹ năng ghép câu và tình huống giao tiếp kế tiếp kèm giải thích bằng chứng.
  - **Hồ sơ B** (mới bắt đầu, chưa có lịch sử luyện tập): hệ thống ưu tiên nhóm từ cốt lõi dễ chạm và bài học khởi động 1 chạm.
  - **Can thiệp của phụ huynh:** Nút **Đánh dấu đã nắm vững** và **Đưa vào ôn lại** cập nhật ngay đồ thị mà không ghi đè dữ liệu hồ sơ khác.

---

## 4. Kết luận Đánh giá AI

- **Đạt chuẩn kỹ thuật & an toàn cục bộ:** 7/7 unit tests Edge Function + 63/63 backend tests + 20/20 model/safety tests đều `PASS`.
- **Hạng mục cần nghiệm thu tiếp khi có điều kiện triển khai live:** Deploy `supabase/functions/content-studio` và đo độ trễ + tỷ lệ hợp lệ JSON thực tế với 20 prompt tổng hợp qua Gemini/OpenAI API trên môi trường Supabase thật.
