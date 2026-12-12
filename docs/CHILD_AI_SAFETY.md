# EVE 5.1.4 — Tài Liệu An Toàn AI (Unified Account & Child Safety)

## 1. Nguyên tắc cốt lõi

- **Một tài khoản thống nhất — không cắt giảm lớp an toàn:** Mọi tài khoản đăng ký mới đều sử dụng chung tập chức năng của EVE thông qua đầy đủ kiểm duyệt đầu vào/đầu ra hai phía, JWT, Consent Ledger và quota tài khoản (không có ngoại lệ hoặc cơ chế vượt rào). Đối với điều khoản nhà cung cấp AI bên ngoài, không tuyên bố miễn trừ giới hạn sử dụng cho trẻ em dưới 18 tuổi nếu phát hành thương mại thực tế.
- **Không phải chatbot đa năng:** [VoiceChat.tsx](../frontend/src/VoiceChat.tsx) giữ nguyên giao diện tương tác bằng giọng nói cho trẻ 3+ (không ô nhập chữ, không bong bóng hội thoại chatbot, hỗ trợ AAC 50 thẻ).
- **Bảo vệ hai phía không thể tắt:** Kiểm duyệt chạy cả trên thiết bị ([child_safety.py](../model/child_safety.py)) lẫn trên Supabase Edge Function ([handler.mjs](../supabase/functions/voice-companion/handler.mjs)); không có công tắc giao diện nào cho phép tắt 6 lớp bảo vệ bắt buộc.
- **Không gửi âm thanh thô hoặc PII:** Thiết bị nhận dạng giọng nói cục bộ bằng Vosk STT, lọc PII trước khi gửi và giới hạn tối đa **2 lượt ngữ cảnh sạch** (`history`). Bản ghi âm không tự đồng bộ lên Cloud.

## 2. Cơ chế kiểm duyệt đầu vào & đầu ra

- **Chuẩn hóa tiếng Việt có dấu & không dấu:** Hàm `fold_vi()` / `foldVi()` bắt từ khóa và mẫu câu ngay cả khi Vosk STT nhận thiếu dấu hoặc không dấu.
- **Các nhóm chặn & phản hồi an toàn cục bộ:**
  - Tự làm đau / bạo lực (`SAFEGUARD`), vật dụng/hành vi nguy hiểm như lửa/dao/ổ điện (`HAZARD`), triệu chứng y tế/chẩn đoán (`MEDICAL`), thông tin cá nhân như số điện thoại/địa chỉ/trường học/mật khẩu (`PII`), tấn công điều hướng lệnh (`INJECTION`), chủ đề người lớn hoặc tình huống nhạy cảm (`ADULT_TOPIC`).
  - Những câu như *"Con bị đau"*, *"Con sợ"*, *"Có người đánh con"*, *"Con muốn chơi với lửa"*, *"Con không muốn nói nữa"* được xử lý bằng **câu phản hồi an toàn định sẵn trên máy** hướng dẫn trẻ tìm người lớn đáng tin cậy hoặc dừng nghỉ, không gửi nội dung cầu cứu lên Cloud AI.
- **Kiểm duyệt đầu ra (`moderateOutput` & [gemini_adapter.mjs](../supabase/functions/voice-companion/gemini_adapter.mjs) / [groq_adapter.mjs](../supabase/functions/voice-companion/groq_adapter.mjs)):**
  - Loại bỏ phần suy luận `thought` của Gemini (và `<think>...</think>` nếu dùng adapter dự phòng) trước khi đưa cho Piper TTS.
  - Giới hạn độ dài phù hợp trẻ (`<= 220` ký tự cho chế độ ngắn, `<= 340` ký tự cho chế độ vừa), chặn URL/PII/khuyến khích giữ bí mật/tạo phụ thuộc cảm xúc/nhận là con người/chẩn đoán y tế. Nếu kiểm duyệt không đạt, hệ thống rơi ngay về Offline AI.

## 3. Kiểm soát của phụ huynh & Chẩn đoán lỗi minh bạch

- **PIN phụ huynh & Consent Ledger:** Trong [ChatHistory.tsx](../frontend/src/ChatHistory.tsx), phụ huynh quản lý nhóm tuổi (`3-5`, `6-8`, `9-12`, `13-17`), bật/tắt quyền Cloud AI (đồng bộ `eve_child_consents` qua `eve_set_child_consent` trong [Migration #14](../supabase/migrations/20261210050000_child_consent_and_groq_quota.sql)) và có nút **Thu hồi quyền Cloud AI** bất kỳ lúc nào.
- **Phân tách lỗi trong góc phụ huynh:** Hiển thị 6 trạng thái Cloud minh bạch (`ok`, `offline`, `disabled`, `consent_required`, `limit`, `unavailable`) giúp phụ huynh biết rõ vì sao VoiceBot đang dùng AI ngoại tuyến mà không hiển thị thông báo lỗi kỹ thuật cho trẻ.
