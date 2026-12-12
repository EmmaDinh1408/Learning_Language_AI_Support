# EVE 4.2 — Kiến trúc Intelligent AAC & Giao tiếp Theo Ngữ cảnh

**Phiên bản:** `EVE 4.2 — Intelligent AAC & Context-Aware Communication` (`versionCode 18`, `versionName 4.2`)  
**Phạm vi:** AAC thông minh chạy hoàn toàn ngoại tuyến trên thiết bị (SQLite + Python Chaquopy + React/TypeScript), đa hồ sơ, song ngữ Việt–Anh độc lập.

---

## 1. Triết lý sản phẩm & Nguyên tắc bất biến

1. **Tôn trọng tuyệt đối quyền tự chủ giao tiếp của trẻ (Child Agency):** Trẻ ghép bao nhiêu thẻ cũng được, lặp từ tùy ý, dùng dấu câu và xuống dòng theo ý muốn. Hệ thống **không bao giờ** chặn, xóa, kiểm duyệt hay phán xét câu gốc của trẻ.
2. **Tách biệt hoàn toàn Pipeline A và Pipeline B:**
   - **Pipeline A (Core AAC — Bất khả xâm phạm):** Chạm thẻ, thêm/chèn/di chuyển/xóa thẻ, hoàn tác/làm lại (`Undo`/`Redo`), câu giao tiếp thiết yếu 1 chạm (`Essential Communication`), đọc nguyên văn bằng giọng đóng gói/Piper phân đoạn, lưu lịch sử SQLite khi phụ huynh bật.
   - **Pipeline B (Intelligent AAC — Lớp hỗ trợ tùy chọn):** Phân tích ngữ pháp, ngữ nghĩa, đa nghĩa, ngữ dụng, ngữ cảnh và cá nhân hóa trong [`backend/intelligent_aac.py`](../backend/intelligent_aac.py). Nếu Pipeline B lỗi (lỗi SQLite, timeout, hỏng dữ liệu), API trả `"degraded": true` với dự phòng an toàn và **Pipeline A tiếp tục chạy bình thường 100%**.
3. **Không giới hạn độ dài câu nhân tạo:** Bỏ hoàn toàn giới hạn 5 thẻ cũ trên UI, backend (`AAC_MAX_TECHNICAL_CARDS = 2000` để bảo vệ bộ nhớ, không chặn câu 500–1.000 thẻ) và âm thanh.

---

## 2. Ba chế độ AAC & Hai thành phần nền tảng

| Chế độ | Mô tả | Hành vi gợi ý | Tệp triển khai |
|---|---|---|---|
| **Tự do (`free`)** | Chỉ bảng thẻ, không gợi ý, tối giản kích thích thị giác | Trả `[]` (0 gợi ý, 0 cụm câu) | [`AacComposer.tsx`](../frontend/src/AacComposer.tsx), [`intelligent_aac.py`](../backend/intelligent_aac.py) |
| **Thông minh (`smart`, mặc định)** | Hàng gợi ý cố định chiều cao (không nhảy layout), tối đa 3 thẻ + cụm câu xem trước | Chạy đầy đủ 6 tầng + lớp an toàn | [`AacComposer.tsx`](../frontend/src/AacComposer.tsx), [`intelligent_aac.py`](../backend/intelligent_aac.py) |
| **Hướng dẫn (`guided`)** | Khung gợi mở nhẹ theo từng bước (`gentle` / `standard` / `detailed`) + nút thoát 1 chạm sang **AAC Tự do** | Gợi ý theo cấu trúc ngữ dụng & mức hỗ trợ | [`AacComposer.tsx`](../frontend/src/AacComposer.tsx), [`DailyLessons.tsx`](../frontend/src/DailyLessons.tsx) |

- **Từ vựng cốt lõi (Core Vocabulary):** ~72 thẻ cốt lõi song ngữ Việt–Anh trong [`backend/core_vocabulary.py`](../backend/core_vocabulary.py) & [`frontend/src/coreVocabulary.ts`](../frontend/src/coreVocabulary.ts), không trùng ID với 50 thẻ mặc định V4.1.
- **Giao tiếp thiết yếu (Essential Communication):** 11 cụm câu 1 chạm cố định ở đầu bảng AAC (*Giúp con*, *Đau*, *Dừng lại*, *Đi vệ sinh*, *Con cần nghỉ*, *Không muốn*, *Cần nước*, *Gọi mẹ/ba*, v.v.) — phát giọng ngay lập tức ngoại tuyến và **không bao giờ ghi đè hay xóa câu trẻ đang ghép**.

---

## 3. Kiến trúc 6 tầng suy luận Intelligent AAC (`POST /api/v2/aac/analyze`)

```mermaid
flowchart TD
    A["Câu AAC hiện tại (1..1,000+ thẻ) + Revision ID"] --> B["Phân đoạn mệnh đề / đoạn văn (O(1) sliding window)"]
    B --> L1["Tầng 1: Ngữ pháp Việt / Anh độc lập (POS, vị trí phủ định/tính từ)"]
    L1 --> L2["Tầng 2: Tương thích ngữ nghĩa & Đa nghĩa (Semantic Compatibility + Polysemy)"]
    L2 --> L3["Tầng 3: Ý định ngữ dụng (Yêu cầu, Phủ định, Cảm xúc, Xung đột, Báo hại, Kể chuyện)"]
    L3 --> L4["Tầng 4: Ngữ cảnh hiện tại (Giờ trong ngày, Lịch hôm nay, Chủ đề, Hồ sơ)"]
    L4 --> L5["Tầng 5: Cổng An toàn Câu ứng viên đầy đủ (Full Candidate Sentence Gate)"]
    L5 --> L6["Tầng 6: Cá nhân hóa cục bộ (chỉ khi phụ huynh bật lịch sử + personalizeFromHistory)"]
    L6 --> OUT["JSON: cardIds (≤3), phrases (previewOnly), clarifications, reformulations, revision"]
```

### Tách biệt ngữ pháp Việt – Anh (19.18)
- **Tiếng Việt:** Hỗ trợ cấu trúc `Chủ ngữ + (không) + Động từ + Tân ngữ`, danh từ đứng trước tính từ (`nước ấm`), lượng từ/bổ ngữ (`thêm nước`), tách nghĩa đa nghĩa như *đánh răng* vs *đánh đàn* vs *đánh bạn*.
- **Tiếng Anh:** Hỗ trợ cấu trúc `Subject + (don't/want to) + Verb + Object`, tính từ trước danh từ (`warm water`), động từ nguyên mẫu sau `want to` / `can`.

### Xử lý câu dài O(1) & Chống phản hồi trễ (19.13 & 19.19)
- `segment_long_sentence` tách đoạn theo `punct_newline` và mệnh đề theo dấu câu/liên từ, chỉ giữ cửa sổ hoạt động cuối cùng (`activeWindowSize ≤ 6` thẻ) để độ trễ phân tích **không tăng tuyến tính** theo tổng số thẻ (đo thực tế: 1 thẻ `3.69 ms`, 1.000 thẻ `4.45 ms`, p95 `6.60 ms`).
- Giao diện [`AacComposer.tsx`](../frontend/src/AacComposer.tsx) gắn `revisionRef` đơn điệu tăng cho mọi yêu cầu `/api/v2/aac/analyze` và tự hủy/bỏ qua mọi phản hồi trễ có `revision < latestRevision`.
- Âm thanh câu dài được phân đoạn tuần tự: [`speech.ts`](../frontend/src/speech.ts) chia văn bản theo mốc `320` ký tự và tôn trọng `cancelSpeech()` ngay lập tức; [`deviceAudio.ts`](../frontend/src/deviceAudio.ts) gom tối đa `12` clip mỗi lô WAV khi đổi tốc độ đọc (`0.5×–1.5×`) để giữ RAM ổn định trên máy 4 GB.

---

## 4. Hợp đồng API & Tương thích ngược V4.1

- `POST /api/v2/aac/analyze`: Hoạt động cho cả phiên đã đăng nhập và chế độ khách (ở chế độ khách chạy đầy đủ Tầng 1–5 ngoại tuyến mà không đọc lịch sử cá nhân).
- `POST /api/v2/aac/suggestions`: Giữ tương thích ngược 100% cho client cũ, ủy quyền sang cùng engine EVE 4.2.
- `POST /api/v2/parent/aac-settings`: Lưu cấu hình Intelligent AAC vào cột mở rộng `device_profile.aac_settings` (`state["aacSettings"]`), giữ nguyên 4 khóa cũ của `state["settings"]` (`columns`, `rate`, `autoRead`, `translations`).
