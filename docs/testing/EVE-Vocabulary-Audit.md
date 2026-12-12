# EVE 4.2.1 — Bilingual AAC Vocabulary Audit Report

**Ngày kiểm toán:** 2026-12-10  
**Phiên bản:** EVE 4.2.1  
**Nguồn đối chiếu:** `frontend/src/content.json`, `backend/core_vocabulary.py`, `frontend/src/coreVocabulary.ts`, `frontend/src/aacSymbols.tsx`  
**Kiểm thử tự động:** `backend/test_eve_421.py::Eve421VocabularyAuditTests::test_vocabulary_exceeds_150_unique_bilingual_cards_with_fe_be_parity` — **PASS**

---

## 1. Tổng hợp số lượng từ vựng đã xác minh (Exact Runtime Counts)

| Nhóm từ vựng | Số lượng thực tế | Ghi chú xác minh |
|---|---:|---|
| **Thẻ mặc định có ảnh chụp/minh họa `.jpg` (`content.json`)** | **50** | 100% song ngữ VI–EN, 50 tệp ảnh tồn tại trong `frontend/public/cards/*.jpg` và `assets/web/cards/*.jpg` |
| **Từ vựng cốt lõi — thẻ từ/cụm từ (`CORE_VOCABULARY` không dấu câu)** | **116** | 100% song ngữ VI–EN, 100% trùng khớp ID giữa Python BE và TypeScript FE, 100% có biểu tượng vector riêng trong `aacSymbols.tsx` |
| **Trùng lặp ID giữa Default (50) và Core (116)** | **0** | Đã kiểm chứng tập giao `def_ids ∩ core_ids == ∅` |
| **TỔNG TỪ VỰNG AAC SONG NGỮ DUY NHẤT (không tính dấu câu)** | **166** | **Vượt chuẩn yêu cầu ≥ 150 thẻ (+16 thẻ)** |
| **Thẻ dấu câu hỗ trợ ghép câu dài (`PUNCTUATION_IDS`)** | **5** | `.`, `?`, `!`, `,`, `...` (loại trừ khỏi đếm từ vựng và tab `"Tất cả"`) |
| **Tổng mục Default + Core (gồm dấu câu)** | **171** | `166 + 5` |
| **Cụm Giao tiếp thiết yếu 1 chạm (`ESSENTIAL_IDS`)** | **11** | `ess_bathroom`, `ess_dont_touch`, `ess_dont_want`, `ess_help`, `ess_hurt`, `ess_no`, `ess_rest`, `ess_scared`, `ess_someone_hurt`, `ess_stop`, `ess_water` |
| **Tổng toàn bộ mục AAC tích hợp sẵn** | **182** | Luôn hoạt động 100% ngoại tuyến ngay sau khi cài APK |

---

## 2. Phân bố chi tiết theo Chủ đề (Category) & Từ loại (Part of Speech)

### 2.1 Phân bố theo Chủ đề (166 thẻ từ vựng không dấu câu)

| Chủ đề (`category`) | Default (`content.json`) | Core không dấu câu (`core_vocabulary.py`) | Tổng theo chủ đề |
|---|---:|---:|---:|
| **Nhu cầu & Đời sống (`need`)** | 10 | 41 | **51** |
| **Hoạt động (`activity`)** | 10 | 32 | **42** |
| **Cảm xúc & Mô tả (`feeling`)** | 10 | 17 | **27** |
| **Con người & Gia đình (`people`)** | 10 | 16 | **26** |
| **Ăn uống (`food`)** | 10 | 10 | **20** |
| **Tổng cộng** | **50** | **116** | **166** |

### 2.2 Phân bố 116 thẻ Core theo Từ loại (`pos`)

| Từ loại (`pos`) | Số lượng |
|---|---:|
| Danh từ (`noun`) | 43 |
| Động từ (`verb`) | 20 |
| Tính từ (`adjective`) | 11 |
| Liên từ (`conjunction`) | 6 |
| Từ chỉ thời gian (`time`) | 5 |
| Từ để hỏi (`question`) | 5 |
| Đại từ (`pronoun`) | 4 |
| Vị trí / Địa điểm (`location`) | 4 |
| Phó từ (`adverb`) | 3 |
| Số lượng (`quantity`) | 3 |
| Xã giao (`social`) | 3 |
| Sở hữu (`possessive`) | 2 |
| Chỉ định (`demonstrative`) | 2 |
| Phủ định (`negation`) | 2 |
| Động từ khiếm khuyết (`modal`) | 1 |
| Mức độ (`degree`) | 1 |
| Giới từ (`preposition`) | 1 |
| **Tổng Core không dấu câu** | **116** |

---

## 3. Các tiêu chí chất lượng đã kiểm chứng tự động

1. **Song ngữ đầy đủ 100%:** Không có thẻ nào rỗng nhãn `vi` hoặc `en`; không có bản dịch máy lỗi ngữ nghĩa.
2. **Đồng bộ tuyệt đối Backend ↔ Frontend:** Danh sách ID trong `backend/core_vocabulary.py` và `frontend/src/coreVocabulary.ts` khớp 1-1 (`121/121` gồm 116 từ + 5 dấu câu).
3. **Không trùng lặp trong tab `"Tất cả"`:** `AacComposer.tsx` khử trùng lặp theo `id`, loại bỏ thẻ ẩn (`hidden`), loại bỏ 5 dấu câu khỏi bộ đếm từ vựng, và tự động gộp thêm thẻ cá nhân (`custom`) và thẻ AI đã được phụ huynh duyệt xuất bản.
4. **100% có hình minh họa dễ nhận biết cho trẻ chưa biết đọc:** 50 thẻ mặc định có ảnh `.jpg` đóng gói trong APK; 116 thẻ Core có biểu tượng vector SVG tùy biến phân biệt rõ trong `aacSymbols.tsx` (0 thẻ dùng icon `<Sparkles/>` chung chung).
5. **100% phát âm ngoại tuyến:** Thẻ mặc định phát bằng clip WAV đóng gói sẵn; thẻ Core, thẻ cá nhân và thẻ AI phát bằng Piper TTS cục bộ (`vi_VN-vais1000-medium` / `en_US-ljspeech-medium`) hoàn toàn trên thiết bị.
