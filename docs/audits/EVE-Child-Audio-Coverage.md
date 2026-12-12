# EVE 4.2.2 — Complete Child Audio Coverage Audit (Milestone B)

**Phiên bản:** EVE 4.2.2 (`versionCode 20`, `versionName 4.2.2`)  
**Ngày kiểm toán:** 2026-12-10  
**Trạng thái:** **IMPLEMENTED / PASS (Static & Automated) / BLOCKED (Manual TalkBack & Real-Speaker Test — `BLK-01`)**

---

## 1. Mục tiêu phủ âm thanh cho trẻ chưa biết đọc

Mọi thành phần giao tiếp và điều hướng chính trên màn hình Trẻ em đều có phản hồi giọng nói tiếng Việt / tiếng Anh 100% ngoại tuyến thông qua `EveAudioAccessibilityManager` (`frontend/src/audioAccessibility.ts`), tôn trọng công tắc `audioFeedback` theo từng hồ sơ trẻ và nút **Dừng đọc / Nghe lại** tường minh.

---

## 2. Ma trận phủ âm thanh toàn bộ màn hình Trẻ em

| Khu vực / Thành phần | Tệp triển khai | Hành vi âm thanh EVE 4.2.2 | Nguồn âm thanh | Trạng thái |
|---|---|---|---|---|
| **6 Tab điều hướng chính** (`Bảng giao tiếp`, `Bài học hôm nay`, `Nói chuyện`, `Luyện nói`, `Tình huống`, `Lịch hôm nay`) | `DeviceApp.tsx`, `OfflineSpeech.kt` | Đọc ngay ngay lần chạm đầu tiên; được tiền tạo cache trong `prewarm("vi")` | RAM LRU Cache / Piper cục bộ | **IMPLEMENTED / PASS** |
| **Thanh Giao tiếp thiết yếu (11 cụm)** | `AacComposer.tsx`, `OfflineSpeech.kt` | Ưu tiên cao nhất (`essential`), không làm mất câu AAC đang ghép; tiền tạo cache khi mở app | RAM LRU Cache / Piper cục bộ | **IMPLEMENTED / PASS** |
| **166 thẻ AAC + 5 dấu câu + câu ghép dài** | `DeviceApp.tsx`, `AacComposer.tsx`, `speech.ts` | Chạm thẻ đọc nhãn; nút **Phát cả câu** chia lô tuần tự không giới hạn độ dài, giữ cao độ (`0.5×–1.5×`) | Bundled WAV clips + Piper cục bộ | **IMPLEMENTED / PASS** |
| **Các nút điều khiển trẻ** (`VIE/EN`, `Tất cả`, `Chủ đề`, `Từ cốt lõi`, `Yêu thích`, `Hoàn tác`, `Làm lại`, `Bỏ thẻ cuối`, `Xóa cả câu`) | `DeviceApp.tsx`, `AacComposer.tsx` | Đọc nhãn thao tác bằng ngôn ngữ hiện tại khi bật phản hồi âm thanh | Piper cục bộ + RAM Cache | **IMPLEMENTED / PASS** |
| **Nói chuyện với EVE (`VoiceChat`)** | `VoiceChat.tsx` | Có nút **Nghe lại** (`Replay`), nút **Dừng** (`Stop`), và công tắc **Tự đọc phản hồi**; chặn đọc chồng khi bật micro; badge nguồn rõ ràng (`product_knowledge`, `offline_companion`, `cloud_ai`) | Piper cục bộ | **IMPLEMENTED / PASS** |
| **Luyện nói — Sub-tab `Từ vựng` & `Mẫu câu`** | `VocabularyReview.tsx` | Chạm sub-tab đọc `"Từ vựng"` / `"Mẫu câu"` (được prewarm); từng thẻ từ vựng và mẫu câu có nút **Nghe mẫu**, **Nghe lại**, **Dừng**; phản hồi đúng/gợi ý bằng giọng nói | Bundled WAV clips + Piper cục bộ | **IMPLEMENTED / PASS** |
| **Bài học hôm nay (`DailyLessons`)** | `DailyLessons.tsx` | Đọc yêu cầu bài tập và thẻ từ vựng trong 10 dạng bài | Bundled WAV clips + Piper cục bộ | **IMPLEMENTED / PASS** |
| **Tình huống (`ChildActivities`)** | `ChildActivities.tsx` | Đọc câu hỏi, các lựa chọn, câu phản hồi nhánh kèm nút **Nghe lại** & **Dừng** trên câu chuyện | Bundled WAV clips + Piper cục bộ | **IMPLEMENTED / PASS** |
| **Lịch hôm nay & Lịch nhiều bước** | `ChildActivities.tsx` | Chạm ảnh/tiêu đề đọc tên hoạt động + ghi chú **mà không tự đánh dấu hoàn thành**; mỗi bước có nút nghe lại riêng | Piper cục bộ | **IMPLEMENTED / PASS** |

---

## 3. Tương thích bộ clip đóng gói (`scripts/build_aac_clips.py`)

- `scripts/build_aac_clips.py` giữ tương thích 1:1 với `frontend/public/voice/clips.json` mặc định (`include_ui=False`) để vượt qua toàn bộ kiểm thử gói WAV hiện có (`test_every_bilingual_clip_fits_the_local_wav` PASS), đồng thời bổ sung tùy chọn `--include-ui` cùng danh mục `UI_CLIPS` (55 nhãn tab/nút/chủ đề/11 cụm Thiết yếu/10 nhóm Core) và cơ chế prewarm RAM trên Android (`OfflineSpeech.kt`) để đảm bảo độ trễ thấp nhất mà không làm phình kích thước APK.

---

## 4. Kiểm chứng

- **Static / Type-check / Build:** `npx tsc --noEmit` & `npm run build` PASS (0 lỗi).
- **Backend & Clip Consistency:** `backend/test_workspace.py` & `backend/test_eve_421.py` & `backend/test_eve_422.py` (92/92 PASS).
- **Real-speaker / TalkBack Verification:** **BLOCKED (`BLK-01`)** — chờ chủ dự án chạy thử trên điện thoại Android sau khi cài `android/app/build/outputs/eve/EVE-4.2.2.apk`.
