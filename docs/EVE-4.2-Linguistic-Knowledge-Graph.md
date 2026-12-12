# EVE 4.2 — Linguistic Knowledge Graph (Mở rộng An toàn cho AAC Thông minh)

**Tệp triển khai chính:** [`backend/knowledge_graph.py`](../backend/knowledge_graph.py), [`backend/content_studio.py`](../backend/content_studio.py), [`backend/intelligent_aac.py`](../backend/intelligent_aac.py)  
**Nguyên tắc nâng cấp:** Hoàn toàn bổ sung (*additive*), không xóa hoặc phá cấu trúc bảng Knowledge Graph học tập EVE 4.1 (`kg_nodes`, `kg_edges`, `kg_mastery`).

---

## 1. Schema SQLite mở rộng (Đa hồ sơ, Migration không mất dữ liệu)

Ba bảng mới được tạo idempotent trong `knowledge_graph.initialize(connection)`:

1. **`kg_ling_nodes`:** Lưu metadata ngôn ngữ của từng thẻ/khái niệm theo `profile_id`:
   - `node_id` (khớp `card:<card_id>` hoặc khái niệm lõi)
   - `pos` (từ loại: `pronoun`, `verb`, `noun`, `adjective`, `negation`, `quantifier`, `connector`, `punctuation`, `interjection`, `location`, `time`, ...)
   - `semantic_type` (`human`, `food`, `drink`, `object`, `feeling`, `activity`, `place`, `body_part`, `animal`, `instrument`, `harm_action`, ...)
   - `semantic_roles` (JSON: `agent`, `patient`, `experiencer`, `recipient`, `location`, `instrument`)
   - `word_senses` (JSON: danh sách nghĩa đa nghĩa theo ngôn ngữ Việt/Anh, ví dụ *đánh* → `hygiene_brush`, `play_music`, `physical_hit`)
   - `contexts` (JSON: ngữ cảnh phù hợp như `meal`, `school`, `bedtime`, `play`, `comfort`, `conflict`)
   - `meaning_vi`, `meaning_en`, `source` (`builtin`, `parent`, `content_studio`), `updated_at`.
2. **`kg_ling_edges`:** Lưu quan hệ có hướng kèm trọng số và phạm vi ngôn ngữ (`locale`: `vi` / `en` / `both`), khóa theo `(profile_id, src_id, dst_id, rel_type, locale)`.
3. **`kg_approved_patterns`:** Lưu các mẫu cụm từ / mẫu câu đã được kiểm duyệt hoặc xuất bản từ Content Studio D4 (`pattern_id`, `profile_id`, `locale`, `slot_signature`, `card_ids_json`, `text`, `intent`, `context_tag`, `weight`, `safety_status`).

---

## 2. Đủ 11 loại quan hệ ngôn ngữ được hỗ trợ

| # | Loại quan hệ (`rel_type`) | Vai trò trong suy luận AAC | Ví dụ |
|---|---|---|---|
| 1 | `HAS_POS` | Xác định từ loại cho Tầng 1 | `drink` → `verb` |
| 2 | `HAS_SEMANTIC_TYPE` | Ràng buộc kiểu thực thể Tầng 2 | `water` → `drink`, `bread` → `food` |
| 3 | `VALID_OBJECT` | Tân ngữ tương thích động từ | `drink` → `water`, `milk`; `eat` → `rice`, `bread` |
| 4 | `INCOMPATIBLE_WITH` | Chặn ghép phi ngữ nghĩa / kém tự nhiên | `drink` ↛ `bread`; `more` ↛ `wife` |
| 5 | `COMMON_NEXT` | Chuyển tiếp tự nhiên theo cụm từ | `I` → `want`, `want` → `drink` / `eat` |
| 6 | `HAS_SENSE` | Phân rã nghĩa đa nghĩa | `core_brush` (`đánh`) → `hygiene`, `music`, `hit` |
| 7 | `SENSE_OBJECT` | Kết nối nghĩa cụ thể tới tân ngữ | `đánh (hygiene)` → `răng`; `đánh (music)` → `đàn` |
| 8 | `BELONGS_TO_TOPIC` | Liên kết thẻ tới chủ đề động | `apple` → `food` |
| 9 | `SUITABLE_FOR_CONTEXT` | Xếp hạng theo ngữ cảnh giờ/lịch | `sleep` → `evening`, `eat` → `meal` |
| 10 | `PRAGMATIC_RESPONSE` | Đề xuất phương án diễn đạt an toàn | `conflict` → `con cần nghỉ`, `giúp con` |
| 11 | `REFORMULATE_TO` | Gợi ý diễn đạt thay thế không áp đặt | `uống + bánh mì` → `ăn + bánh mì` (preview-only) |

---

## 3. Tích hợp với Chủ đề động & AI Content Studio (D1–D4)

- Khi phụ huynh thêm thẻ mới trong **Thẻ của bé** hoặc tạo gói chủ đề mới bằng **AI Content Studio**:
  - **D1–D2:** Sinh cấu trúc gồm `cards` (kèm `pos`, `semanticType`, `semanticRoles`, `wordSenses`, `contexts`), `relations`, `phrases`, `sampleSentences`, `lesson`, `scenario`.
  - **D3 (Kiểm định):** Kiểm tra an toàn, độ dài câu, trùng lặp ID và sinh `validation.parentSummary` bằng **tiếng Việt đời thường** (tuyệt đối không dùng thuật ngữ kỹ thuật như *node*, *edge*, *semantic role*, *vector*, *knowledge graph*).
  - **D4 (Xuất bản nguyên tử):** Gọi `knowledge_graph.sync_linguistic_cards(...)` và `knowledge_graph.upsert_linguistic_pack(...)` trong cùng giao dịch SQLite, ghi rõ số lượng `linguisticEdges` và `linguisticPatterns` đã xuất bản vào bảng `ai_content_jobs`.
- Mọi dữ liệu Linguistic KG đều cô lập tuyệt đối theo `profile_id` (đã xác minh trong [`backend/test_eve_42.py`](../backend/test_eve_42.py)).
