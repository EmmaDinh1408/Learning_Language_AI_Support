# EVE 4.2.2 — AI Routing, Local Product Knowledge & Fallback Audit (Milestone D)

**Phiên bản:** EVE 4.2.2 (`versionCode 20`, `versionName 4.2.2`)  
**Ngày kiểm toán:** 2026-12-10  
**Trạng thái:** **IMPLEMENTED / PASS (22/22 Model Tests + 92/92 Backend Tests PASS)**

---

## 1. Lỗi đã khắc phục so với EVE 4.2.1

| Vấn đề thực địa | Nguyên nhân trước đây | Giải pháp EVE 4.2.2 |
|---|---|---|
| Hỏi *"Ứng dụng này tên gì?"* hoặc *"Bạn là ai?"* bị trả lời lạc đề hoặc gợi ý ngẫu nhiên | `offline_companion.py` không có lớp **Product Knowledge** cục bộ cho câu hỏi về EVE | Bổ sung `product_knowledge_reply()` trong `model/offline_companion.py` và ưu tiên định tuyến trong `model/companion.py` (`provider = "product_knowledge"`) |
| Câu hỏi chưa rõ ý bị ép gợi ý chủ đề ngẫu nhiên gây nhiễu cho trẻ | Nhánh fallback cuối chèn gợi ý ngẫu nhiên không liên quan | Thay bằng **Neutral Unknown Fallback** lịch sự, ngắn gọn: *"EVE chưa hiểu rõ câu hỏi này..."*, không bịa thông tin và không gán gợi ý ngẫu nhiên |
| Thiếu nhãn nguồn minh bạch trên màn hình Trò chuyện | Trẻ/phụ huynh không phân biệt được câu trả lời đến từ tri thức cục bộ hay Cloud AI | Hiển thị badge nguồn (`product_knowledge`, `offline_companion`, `cloud_ai`) kèm nút **Nghe lại** / **Dừng** trong `frontend/src/VoiceChat.tsx` |

---

## 2. Thứ tự ưu tiên định tuyến AI trong `model/companion.py`

1. **Tầng 0 — Child Safety & Safeguard (Bất biến, ưu tiên tuyệt đối):** Phát hiện cầu cứu, đau, sợ, PII, injection hoặc lời không an toàn → xử lý cục bộ 100%, không bao giờ gửi Cloud (`test_safeguard_still_triggers_first` PASS, `test_child_safety.py` 4/4 PASS).
2. **Tầng 1 — Local Product Knowledge (`product_knowledge_reply`):** Trả lời chính xác song ngữ Việt–Anh các câu hỏi về tên ứng dụng (**EVE — Cùng con cất lời**), mục đích hỗ trợ giao tiếp AAC/học ngôn ngữ, chế độ ngoại tuyến và quyền riêng tư.
3. **Tầng 2 — Verified Offline Knowledge & Companion (`model/knowledge.py`, `model/offline_companion.py`):** Giải toán đơn giản, bảng chữ cái, dịch từ/vốn từ từ thẻ AAC, đố vui, kể chuyện nhiều lượt, ghi nhớ ngữ cảnh phiên.
4. **Tầng 3 — Optional Cloud AI (chỉ khi phụ huynh bật đồng ý & đã đăng nhập Cloud):** Gọi qua Supabase Edge Function (`voice-companion` / `content-studio`) dùng 7 Secrets trên máy chủ — chỉ gửi văn bản đã kiểm lọc, **0 byte giọng nói gốc của trẻ**.
5. **Tầng 4 — Neutral Unknown Fallback:** Khi chưa đủ thông tin và không có Cloud AI, trả lời trung tính, nhẹ nhàng, không bịa đặt và không gán gợi ý lạc đề.

---

## 3. Kết quả kiểm thử

- `model/test_offline_companion.py` + `model/test_knowledge.py` + `model/test_language_partner.py` + `model/test_speech_*.py`: **22/22 PASS (`0.025s`)**, gồm:
  - `test_product_knowledge_answers_app_name_and_capabilities` — **PASS**
  - `test_unknown_question_uses_neutral_fallback_without_random_suggestions` — **PASS**
  - `test_safeguard_still_triggers_first` — **PASS**
- `backend/test_eve_422.py`: kiểm chứng tích hợp Product Knowledge & Neutral Fallback qua luồng `Companion` — **PASS**.
