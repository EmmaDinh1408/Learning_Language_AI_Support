# EVE 4.1 — Báo cáo Kiểm toán Toàn bộ Hệ thống (Full System Audit)

- **Phiên bản cơ sở kiểm toán:** Nhánh EVE 4.0 (`d9a36c3`) + các thay đổi cục bộ 5.1.4 (`versionCode 16`, `../../pc-apk`, SHA-256 `0BD5E441548AE5EA3AA032CA218F0D0325CE2F897E572774F09172920620188F`)
- **Phiên bản mục tiêu:** **EVE 4.1 — User Experience & Adaptive Learning** (`versionCode 17`, `versionName 4.1`, `../../pc-apk`)
- **Ngày kiểm toán:** 2026-12-10
- **Phạm vi kiểm toán (25 miền):** Android lifecycle, Android runtime permissions, WebView lifecycle, Authentication & session, PIN Gate, Backend nhúng (Chaquopy), SQLite & migration, Cloud configuration (Supabase), Edge Functions, API client, Audio pipeline, STT/TTS (Vosk/Piper/Sherpa-ONNX), AI Router, Smart Card, Smart AAC, Adaptive Learning, Scenario Studio, Multi-Profile, Parent Dashboard, Specialist Portal, PWA, Security & Privacy, Accessibility, Performance, UI/UX toàn bộ màn hình.

---

## 1. Tóm tắt Kiểm toán theo 25 Miền Hệ thống

| # | Miền kiểm toán | Tình trạng trước 4.1 | Rủi ro chính | Bug ID liên quan |
|---|---|---|---|---|
| 1 | Android Lifecycle | **Lỗi nghiêm trọng (P0)** | `MainActivity.onStop()` bắn `eve-pause`, kết hợp `visibilitychange` khóa PIN ngay lập tức mỗi khi đa nhiệm hoặc mở Photo Picker. | BUG-001, BUG-002, BUG-004 |
| 2 | Android Runtime Permissions | **Lỗi nghiêm trọng (P0)** | Không phân biệt từ chối vĩnh viễn (`shouldShowRequestPermissionRationale`), không hướng dẫn mở Cài đặt Android, chưa dùng Photo Picker API 33+ hay Camera `FileProvider`. | BUG-002, BUG-003 |
| 3 | WebView Lifecycle | **Lỗi nghiêm trọng (P0)** | `view.onPause()` dừng JS/media; `onShowFileChooser` không bảo vệ phiên và không xử lý `capture="environment"`. | BUG-001, BUG-002, BUG-003 |
| 4 | Authentication & Session | **Ổn định có điều kiện** | Hỗ trợ local + Supabase + OfflineAccountStore; cần tách rõ session đăng nhập khỏi trạng thái khóa PIN phụ huynh. | BUG-001, BUG-018 |
| 5 | PIN Gate | **Lỗi UX nghiêm trọng (P0)** | TTL cố định 300s không chỉnh được (thiếu 1/5/10/15 phút), mất bản nháp và màn hình khi khóa/hết hạn, chưa xác thực lại PIN khi đổi hồ sơ nhạy cảm/xóa hồ sơ. | BUG-001, BUG-004, BUG-019 |
| 6 | Backend nhúng (Chaquopy) | **Hoạt động** | Chạy `127.0.0.1` với cookie `eve_mobile` HttpOnly; cần mở rộng endpoint 4.1 cho Topics, Unified Planner, Knowledge Graph, Daily Lessons, Scenario Graph 100 lượt, AI Content Studio. | BUG-011, BUG-012, BUG-013, BUG-014 |
| 7 | SQLite & Migration | **An toàn dữ liệu cơ bản** | Mỗi hồ sơ có SQLite riêng (`ProfileCatalog`), `PRAGMA foreign_keys = ON`, `secure_delete = ON`; cần migration không mất dữ liệu cho schema 4.1 (topics, unified plan, KG, lessons, AI jobs, scenario graph). | BUG-011, BUG-012, BUG-016 |
| 8 | Cloud Configuration | **Cần kiểm soát** | Supabase URL và publishable key đã đóng gói qua `BuildConfig`; không có `service_role` trong APK. `supabase` CLI chưa cài trên máy build (blocker deploy Edge Function trực tiếp nếu không có access token). | BUG-015 |
| 9 | Edge Functions | **Thiếu Content Studio** | Đã có `voice-companion` và `adult-ai-demo`; chưa có Edge Function `content-studio` cho pipeline AI tạo học liệu D1–D4 (topics, 20 cards, lessons, scenarios, learning path). | BUG-015 |
| 10 | API Client | **Thiếu chuẩn hóa lỗi** | `deviceApi.ts` và `api.ts` ném lỗi chung; nhiều thao tác chưa gửi revision/idempotency cho AI jobs hoặc planner. | BUG-009, BUG-015 |
| 11 | Audio Pipeline | **Lỗi nghiêm trọng (P0)** | Thu âm phụ thuộc `getUserMedia` + `createScriptProcessor` (deprecated) trên HTTP `127.0.0.1` trong WebView, dễ thất bại trên máy Android thật (ColorOS/MIUI/Samsung). `AudioBufferSourceNode.playbackRate` làm méo cao độ giọng đọc. | BUG-003, BUG-008 |
| 12 | STT / TTS | **Hoạt động nền tảng** | Vosk VI/EN và Piper VI/EN qua `OfflineSpeech.kt` chạy tốt với WAV chuẩn 16 kHz mono 16-bit; nhưng đầu vào mic trên máy thật bị gãy trước khi tới Vosk. Tốc độ đọc chỉ hỗ trợ `0.8×` và `1.0×` (thiếu `0.5×, 0.75×, 1.25×, 1.5×`). | BUG-003, BUG-008 |
| 13 | AI Router & Child Safety | **Tốt** | Có `child_safety.py`, lọc PII, chặn nội dung nguy hiểm, fallback offline. Cần mở rộng tách biệt rõ Child Safety và AI Content Studio dành cho phụ huynh. | BUG-015 |
| 14 | Smart Card | **Hoạt động cục bộ** | MobileNet V2 chạy CPU trình duyệt ổn; form Thêm thẻ bị hủy khi mở chọn ảnh trên Android và giới hạn cứng 40 thẻ + 5 chủ đề cố định. | BUG-002, BUG-011 |
| 15 | Smart AAC | **Hoạt động cục bộ** | Gợi ý n-gram 30 ngày hoạt động; cần tương thích chủ đề động mới và thẻ ẩn/đã xóa. | BUG-011 |
| 16 | Adaptive Learning | **Còn đơn giản (P1)** | Chỉ ôn tối đa 5 thẻ/ngày bằng khoảng lặp 1–30 ngày; chưa có Knowledge Graph nhẹ (nodes/edges/prerequisites), chưa có lộ trình học cá nhân hóa khác biệt theo hồ sơ với giải thích dễ hiểu, chưa có bài học ngắn 10 dạng hoạt động cho trẻ. | BUG-013, BUG-017 |
| 17 | Scenario Studio | **Hạn chế lớn (P1)** | Giới hạn cứng 12 tình huống, mỗi tình huống đúng 2 thẻ chọn và 1 lượt trả lời duy nhất; thư viện mẫu chỉ có 4 kịch bản. Không hỗ trợ nhiều lượt (lên tới 100 lượt), rẽ nhánh, nhiều kết thúc hay kiểm tra đồ thị. | BUG-014 |
| 18 | Multi-Profile | **Tốt nền tảng** | Mỗi hồ sơ có DB riêng qua `ProfileCatalog`; cần bảo đảm mọi tính năng 4.1 (topics, planner, KG, lessons, AI jobs, scenarios, auto-lock) tách biệt hoàn toàn theo `profileId`. | BUG-016 |
| 19 | Parent Dashboard & IA | **Quá tải UX (P1)** | 10 tab ngang phẳng trong 1 panel duy nhất (`DeviceParent.tsx`), hiển thị thuật ngữ kỹ thuật (`SQLite`, `Backend`, `Vosk`, `Piper`, `MobileNet V2`) ngay trước mặt phụ huynh; nút `Xuất báo cáo CSV` chỉ là thẻ `<a>` chữ thường không có giao diện nút. | BUG-005, BUG-006, BUG-010 |
| 20 | Planner & Schedule | **Phân mảnh & dễ nhầm (P1)** | `WeeklyPlan.tsx` xếp chồng 7 form ngày cùng lúc trên điện thoại khiến phụ huynh dễ lưu nhầm ngày; tách rời hoàn toàn giữa `Kế hoạch tuần` và `Quản lý lịch` hằng ngày. | BUG-007, BUG-012 |
| 21 | Specialist Portal | **Ổn định** | Đã có `SpecialistPortal.tsx`, `SpecialistSharing.tsx`, `ApprovedProposals`; cần giữ nguyên và tích hợp mượt vào Tab Kế hoạch học tập & Cài đặt mới. | BUG-005 |
| 22 | PWA | **Ổn định** | Có manifest và chế độ khách; cần không làm hỏng đường dẫn tải tài nguyên tĩnh. | — |
| 23 | Security & Privacy | **Tốt, cần tăng cường** | Cần thêm token xác thực cho Native JS Audio Bridge (`window.EveAndroidAudio`), xác thực lại PIN khi xóa hồ sơ / thao tác nhạy cảm, đảm bảo không rò rỉ dữ liệu trẻ sang Cloud AI. | BUG-003, BUG-018, BUG-019 |
| 24 | Accessibility | **Cần nâng cấp (P2)** | Một số nút phụ huynh chưa đạt 48dp, chưa hỗ trợ đầy đủ `prefers-reduced-motion`, cấu trúc heading & `aria-live` còn thiếu ở các trạng thái trống/tải/lỗi, phóng to chữ 200% có thể tràn thanh tab ngang 10 mục. | BUG-005, BUG-020 |
| 25 | Performance & First-Run | **Cần tối ưu (P2)** | Mở đầu lần đầu còn thiếu giải thích thân thiện, `SystemStatus` lộ lỗi kỹ thuật; cần đảm bảo chuyển tab mượt, không đọc lại dữ liệu thừa. | BUG-010, BUG-021 |

---

## 2. Danh mục Chi tiết Lỗi & Vấn đề (Bug Register)

> Quy ước phân loại:
> - **Đã xác nhận qua mã nguồn (Code-Confirmed):** Đã đọc trực tiếp nguyên nhân gốc trong mã nguồn.
> - **Đã tái hiện thực tế (User-Reproduced):** Được báo cáo tái hiện trên điện thoại thật và xác nhận nguyên nhân gốc trong mã nguồn.
> - **Nghi ngờ (Suspected):** Có nguy cơ cao trên thiết bị Android OEM thực tế, cần kiểm tra trên máy thật.

### BUG-001 — Thoát chế độ phụ huynh khi chuyển ứng dụng / đa nhiệm Android
- **Module:** Android Lifecycle & Parent Session (`MainActivity.kt`, `DeviceApp.tsx`, `workspace.py`)
- **Màn hình:** Góc phụ huynh (mọi tab)
- **Mức độ nghiêm trọng:** **P0**
- **Điều kiện xảy ra:** Phụ huynh đã mở khóa PIN, nhấn nút Đa nhiệm (Overview) hoặc chuyển sang ứng dụng khác rồi quay lại EVE trong vòng < 5 phút.
- **Các bước tái hiện:**
  1. Mở EVE trên Android, vào Góc phụ huynh và nhập PIN.
  2. Nhấn nút Đa nhiệm hoặc Home, chuyển sang app khác 5–10 giây.
  3. Quay lại EVE.
- **Kết quả thực tế:** Ứng dụng lập tức thoát về màn hình trẻ, hủy token PIN, làm mất tab đang mở, vị trí cuộn và toàn bộ dữ liệu đang nhập dở.
- **Kết quả kỳ vọng:** Phiên phụ huynh vẫn còn hiệu lực trong thời gian tự khóa (mặc định 5 phút, tùy chọn 1/5/10/15 phút), giữ nguyên màn hình, vị trí cuộn và bản nháp. Audio dừng khi xuống nền nhưng không tự khóa PIN.
- **Nguyên nhân gốc (User-Reproduced & Code-Confirmed):**
  - `MainActivity.kt:312-315` (`onStop`) gọi `view.evaluateJavascript("document.dispatchEvent(new Event('eve-pause'))", null)`.
  - `DeviceApp.tsx:318-329` bắt `visibilitychange` (`document.hidden`), `eve-pause` và `pagehide` rồi gọi vô điều kiện `closeParent()`, gửi `POST parent/lock` và unmount `<DeviceParent />`.
- **File / component liên quan:** `android/app/src/main/java/vn/eve/language/MainActivity.kt`, `frontend/src/DeviceApp.tsx`, `backend/workspace.py`
- **Phương án sửa:**
  1. Tách sự kiện dừng audio (`eve-audio-stop`) khỏi vòng đời nền (`eve-background`) và quay lại (`eve-resume` kèm trạng thái `deviceLocked` từ `KeyguardManager`).
  2. Chỉ yêu cầu nhập PIN lại khi hết thời gian tự khóa (`autoLockMinutes`: 1/5/10/15 phút), màn hình khóa thực sự bật lâu hơn ngưỡng hoặc phụ huynh chủ động nhấn **Khóa ngay / Về chế độ trẻ**.
  3. Lưu state màn hình phụ huynh, tab đang mở, vị trí cuộn và bản nháp form vào `sessionStorage` theo `profileId` để khôi phục nguyên vẹn kể cả khi cần mở lại PIN sau hết hạn.
- **Test case hồi quy:** TC-001, TC-002, TC-003
- **Trạng thái nghiệm thu:** Đang chờ triển khai & kiểm thử (Open)

---

### BUG-002 — Chọn ảnh thẻ thoát chế độ phụ huynh và mất dữ liệu form Thêm thẻ
- **Module:** Android File Chooser / Photo Picker & Card Editor
- **Màn hình:** Góc phụ huynh → Thêm/Sửa thẻ → Chọn ảnh / Chụp ảnh
- **Mức độ nghiêm trọng:** **P0**
- **Điều kiện xảy ra:** Phụ huynh mở form Thêm thẻ, nhập nhãn Việt–Anh, chạm Chọn ảnh hoặc Chụp ảnh.
- **Các bước tái hiện:**
  1. Vào Góc phụ huynh → Thêm thẻ.
  2. Nhập nhãn tiếng Việt, tiếng Anh, chọn chủ đề.
  3. Chạm "Chọn ảnh" để mở Android Files / Gallery → chọn 1 ảnh → quay lại EVE.
- **Kết quả thực tế:** Khi Android mở Activity chọn tệp, `MainActivity` vào `onPause`/`onStop` → bắn `eve-pause` + `visibilitychange` → `DeviceParent` và `CardEditor` bị unmount → phiên bị khóa, ảnh trả về bị mất và toàn bộ form bị xóa trắng. Ngoài ra `onShowFileChooser` bỏ qua `isCaptureEnabled` nên nút chụp ảnh cũng mở Files thay vì Camera.
- **Kết quả kỳ vọng:** Chọn ảnh (Photo Picker API 33+ / SAF) hoặc chụp ảnh (Camera qua `FileProvider`) quay lại đúng form Thêm thẻ, hiển thị ảnh xem trước và giữ nguyên nhãn Việt–Anh, chủ đề, loại từ. Hỗ trợ chọn nhiều lần liên tiếp, hủy chọn, lỗi URI hoặc ảnh quá lớn không bị crash hay thoát phiên.
- **Nguyên nhân gốc (User-Reproduced & Code-Confirmed):**
  - `MainActivity.kt:252-267` mở `ACTION_OPEN_DOCUMENT` mà không đánh dấu trạng thái `externalPickerActive`, làm `onStop` kích hoạt khóa phiên.
  - Không hỗ trợ `ACTION_PICK_IMAGES` (Photo Picker) hoặc `ACTION_IMAGE_CAPTURE` kèm `FileProvider`.
  - `CardEditor` không lưu bản nháp vào `sessionStorage` nên nếu tiến trình bị hệ điều hành thu hồi hoặc PIN hết hạn trong lúc chọn ảnh, dữ liệu bị mất hoàn toàn.
- **File / component liên quan:** `MainActivity.kt`, `AndroidManifest.xml`, `res/xml/file_paths.xml`, `DeviceApp.tsx`, `DeviceParent.tsx`
- **Phương án sửa:**
  1. Đánh dấu cờ `pickerInProgress` trong `MainActivity.kt` để không gửi sự kiện khóa phiên khi đang chọn ảnh/chụp ảnh/lưu CSV.
  2. Dùng `MediaStore.ACTION_PICK_IMAGES` (API 33+) fallback `ACTION_OPEN_DOCUMENT`, hỗ trợ `ACTION_IMAGE_CAPTURE` với `FileProvider` khi `parameters.isCaptureEnabled` hoặc loại camera được yêu cầu.
  3. Lưu bản nháp form `CardEditor` (nhãn VI/EN, chủ đề, loại thẻ, ảnh nén JPEG) trong `sessionStorage` theo `profileId` và khôi phục tự động.
- **Test case hồi quy:** TC-004, TC-005, TC-006
- **Trạng thái nghiệm thu:** Open

---

### BUG-003 — Micro không hoạt động trên điện thoại Android thật
- **Module:** Android Audio Capture, Permissions, WebView, STT Pipeline
- **Màn hình:** Luyện nói (`ChildActivities.tsx`), Trò chuyện giọng nói (`VoiceChat.tsx`), Bài học có bước nói
- **Mức độ nghiêm trọng:** **P0**
- **Điều kiện xảy ra:** Nhấn nút Micro để thu âm trên điện thoại Android thật chạy APK độc lập.
- **Các bước tái hiện:**
  1. Cài APK trên điện thoại thật.
  2. Mở Luyện nói hoặc Nói chuyện → nhấn nút Micro.
  3. Nói vào micro và thả/dừng.
- **Kết quả thực tế:** Micro không thu được tiếng, báo không hỗ trợ hoặc treo ở trạng thái ghi âm / trả về chuỗi rỗng trên nhiều dòng máy Android thật.
- **Kết quả kỳ vọng:** Xin quyền `RECORD_AUDIO` đúng chuẩn Android 12–15+, thu âm ổn định bằng Native Android `AudioRecord` (16 kHz mono 16-bit PCM → WAV), quản lý Audio Focus, dừng gọn khi xuống nền, truyền WAV về Vosk offline trên máy và hiển thị kết quả nhận dạng kèm phát lại rõ ràng. Nếu quyền bị từ chối vĩnh viễn hoặc micro bị tắt ở mức hệ thống/app khác dùng, hiện thông báo tiếng Việt/Anh dễ hiểu kèm nút mở Cài đặt ứng dụng.
- **Nguyên nhân gốc (User-Reproduced & Code-Confirmed):**
  - `frontend/src/deviceAudio.ts:116-179` dựa hoàn toàn vào `navigator.mediaDevices.getUserMedia` + `AudioContext.createScriptProcessor` (đã lỗi thời) trên origin `http://127.0.0.1:<port>/`, vốn hay bị WebView Android OEM (ColorOS, MIUI, One UI) chặn hoặc trả luồng PCM toàn số 0.
  - `MainActivity.kt:234-247` chưa có Native `AudioRecord` bridge, chưa xin Audio Focus, chưa kiểm tra `shouldShowRequestPermissionRationale` và chưa hỗ trợ mở trang Cài đặt quyền ứng dụng.
- **File / component liên quan:** `MainActivity.kt`, `NativeAudioRecorder.kt` (mới), `frontend/src/deviceAudio.ts`, `frontend/src/VoiceChat.tsx`, `frontend/src/ChildActivities.tsx`
- **Phương án sửa:**
  1. Triển khai `NativeAudioRecorder.kt` dùng `android.media.AudioRecord` (16 kHz, `CHANNEL_IN_MONO`, `ENCODING_PCM_16BIT`), xin `AudioManager` focus, tự kiểm tra độ lớn tín hiệu/trạng thái mute, xuất WAV base64, tự dừng ở `onPause`/`onStop`.
  2. Gắn `@JavascriptInterface` `EveAndroidAudio` được xác thực bằng token phiên ngẫu nhiên chỉ cấp cho origin nội bộ `http://127.0.0.1:<port>`.
  3. Cung cấp API kiểm tra quyền (`granted`, `prompt`, `permanently_denied`), xin quyền, mở Cài đặt ứng dụng (`ACTION_APPLICATION_DETAILS_SETTINGS`).
  4. Cập nhật `deviceAudio.ts` ưu tiên dùng `EveAndroidAudio` trên Android WebView, giữ fallback `getUserMedia` cho trình duyệt desktop/web; cập nhật kiểm tra `supported` trong `VoiceChat.tsx` và `ChildActivities.tsx`.
- **Test case hồi quy:** TC-007, TC-008, TC-009, TC-010
- **Trạng thái nghiệm thu:** Open

---

### BUG-004 — Mất phiên phụ huynh khi khóa màn hình ngắn hoặc thao tác nhạy cảm chưa tách biệt
- **Module:** Parent Session Policy & PIN Gate
- **Màn hình:** Góc phụ huynh → Cài đặt bảo mật
- **Mức độ nghiêm trọng:** **P0**
- **Điều kiện xảy ra:** Phụ huynh cần tùy chỉnh thời gian tự khóa hoặc tắt màn hình rất nhanh; hoặc thực hiện thao tác nguy hiểm như xóa hồ sơ/đổi PIN.
- **Các bước tái hiện:**
  1. Vào Góc phụ huynh → tìm cài đặt thời gian tự khóa PIN → không có.
  2. Xóa hồ sơ trong `ProfileManager` chỉ yêu cầu nhập lại tên, không xác thực lại PIN.
- **Kết quả thực tế:** Cố định cứng 300 giây trong `workspace.py:217, 259, 439`; không có cài đặt 1/5/10/15 phút; khi khóa màn hình ngắn bị mất bản nháp; khi xóa hồ sơ không xác thực lại PIN.
- **Kết quả kỳ vọng:** Cho phép chọn thời gian tự khóa `1 / 5 / 10 / 15 phút` (mặc định 5 phút); phân biệt mất focus ngắn hạn với hết phiên/khóa thiết bị; khôi phục đúng màn hình & bản nháp sau khi mở khóa lại; bắt buộc nhập lại PIN cho xóa hồ sơ, xóa toàn bộ dữ liệu, đổi PIN.
- **Nguyên nhân gốc (Code-Confirmed):** `workspace.py` hardcode `+ 300`; `DeviceApp.tsx` hardcode `300_000`; `profiles.py` không yêu cầu PIN khi `operation == "delete"`.
- **File / component liên quan:** `backend/workspace.py`, `backend/profiles.py`, `frontend/src/DeviceApp.tsx`, `frontend/src/DeviceParent.tsx`, `frontend/src/ProfileManager.tsx`
- **Phương án sửa:** Thêm `autoLockMinutes` vào settings hồ sơ (1, 5, 10, 15, mặc định 5), backend áp dụng TTL theo cấu hình, thêm xác nhận PIN khi xóa hồ sơ/đổi PIN/xóa dữ liệu, lưu bản nháp UI.
- **Test case hồi quy:** TC-002, TC-003, TC-044
- **Trạng thái nghiệm thu:** Open

---

### BUG-005 — Góc phụ huynh bị quá tải với 10 tab ngang phẳng, thiếu phân cấp thông tin
- **Module:** Parent UI / Information Architecture
- **Màn hình:** `DeviceParent.tsx`
- **Mức độ nghiêm trọng:** **P1**
- **Điều kiện xảy ra:** Mở Góc phụ huynh trên điện thoại (360–412px).
- **Các bước tái hiện:**
  1. Mở Góc phụ huynh trên màn hình điện thoại.
  2. Quan sát thanh điều hướng trên cùng.
- **Kết quả thực tế:** 10 nút tab xếp ngang dài (`Tiến độ`, `Kế hoạch tuần`, `Thẻ của bé`, `Soạn tình huống`, `Quản lý lịch`, `Cài đặt`, `Hồ sơ tài khoản`, `Quyền riêng tư`, `Hội thoại`, `Trạng thái hệ thống`) + nút `Hồ sơ trẻ` trên header, khiến bố cục chật chội, khó tìm tính năng và tràn khi phóng to chữ 200%.
- **Kết quả kỳ vọng:** Tái cấu trúc thành đúng **3 tab cấp cao nhất** (`Tiến độ của trẻ`, `Kế hoạch học tập`, `Cài đặt`) với Bottom Navigation trên di động và Navigation Rail/Sidebar trên máy tính bảng/desktop. Toàn bộ chức năng cũ được sắp xếp khoa học vào đúng phân mục mà không xóa tính năng nào.
- **Nguyên nhân gốc (Code-Confirmed):** `DeviceParent.tsx:41-52` khai báo mảng 10 tab phẳng trong `<nav className="v2-tabs">`.
- **File / component liên quan:** `frontend/src/DeviceParent.tsx`, `frontend/src/device.css`
- **Phương án sửa:** Tái cấu trúc IA theo Phase 2 (3 tab chính + trang con rõ ràng + nút quay lại + bottom nav di động / rail desktop).
- **Test case hồi quy:** TC-011, TC-038, TC-039
- **Trạng thái nghiệm thu:** Open

---

### BUG-006 — Màn hình Tiến độ gộp chung 1 khối, nút Xuất CSV chỉ là chữ thường không định dạng
- **Module:** Parent Progress Dashboard
- **Màn hình:** Góc phụ huynh → Tiến độ của trẻ (`Progress` trong `DeviceParent.tsx`)
- **Mức độ nghiêm trọng:** **P1**
- **Điều kiện xảy ra:** Mở tab Tiến độ.
- **Các bước tái hiện:**
  1. Mở Góc phụ huynh → Tiến độ.
  2. Quan sát các khối thống kê và nút Xuất báo cáo CSV.
- **Kết quả thực tế:** Tất cả nội dung dồn trong một khối `.v2-panel`; `Xuất báo cáo CSV` là thẻ `<a href=...>` không có class nút, không có icon, không có trạng thái đang xử lý hay phản hồi sau khi bấm; trạng thái "chưa có dữ liệu" và "đang tắt lưu lịch sử" chưa phân tách trực quan bằng thẻ hướng dẫn rõ ràng.
- **Kết quả kỳ vọng:** Dashboard dạng các thẻ (cards) độc lập: Tổng quan (Hôm nay / 7 ngày / 30 ngày), Chỉ số hoạt động, Biểu đồ xu hướng, Tiến độ bài học/lộ trình, Thẻ & chủ đề nổi bật, Ôn tập cần chú ý, Nhận xét gợi ý hành động; nút **Xuất báo cáo CSV** có kiểu nút chuẩn, biểu tượng tải xuống, trạng thái xử lý và thông báo phản hồi; tách biệt rõ 4 trạng thái (đang tải, tắt lưu lịch sử kèm CTA bật nhanh, chưa có dữ liệu, lỗi tải kèm nút thử lại).
- **Nguyên nhân gốc (Code-Confirmed):** `DeviceParent.tsx:588-615` render `<a href={...}>Xuất báo cáo CSV</a>` trần và không phân tách card.
- **File / component liên quan:** `frontend/src/DeviceParent.tsx`, `backend/workspace.py`, `frontend/src/device.css`
- **Phương án sửa:** Thiết kế lại `ProgressDashboard` modular + mở rộng API thống kê 30 ngày & tiến độ bài học/KG.
- **Test case hồi quy:** TC-012, TC-013, TC-014
- **Trạng thái nghiệm thu:** Open

---

### BUG-007 — Kế hoạch tuần hiển thị chồng 7 form ngày cùng lúc, dễ lưu nhầm ngày và tách rời Quản lý lịch
- **Module:** Weekly Planner & Daily Schedule
- **Màn hình:** `WeeklyPlan.tsx`, `Schedule` trong `DeviceParent.tsx`
- **Mức độ nghiêm trọng:** **P1**
- **Điều kiện xảy ra:** Phụ huynh lên kế hoạch học tập trên điện thoại.
- **Các bước tái hiện:**
  1. Mở Kế hoạch tuần trên điện thoại 360px.
  2. Cuộn qua 7 `<fieldset>` nối tiếp nhau và bấm chọn thẻ/lưu.
- **Kết quả thực tế:** Cả 7 ngày hiển thị đồng thời gây rối mắt, dễ nhầm sang ngày khác; thiếu giờ bắt đầu/kết thúc, cảnh báo trùng giờ, sao chép ngày, lặp tuần, lịch sử phiên bản; và tách rời hoàn toàn với `Quản lý lịch` hằng ngày.
- **Kết quả kỳ vọng:** Gộp thống nhất trong **Kế hoạch học tập → Lịch học & Kế hoạch tuần**: trên di động chỉ hiện chi tiết **1 ngày đang chọn** với tiêu đề rõ ràng `"Thêm hoạt động — Thứ ..., dd/mm/yyyy"`, hỗ trợ chọn ngày trên dải lịch tuần, khung giờ bắt đầu/kết thúc + cảnh báo trùng giờ, liên kết thẻ/chủ đề/bài học/tình huống, sao chép ngày/lặp tuần, bản nháp vs đã duyệt + khôi phục phiên bản.
- **Nguyên nhân gốc (Code-Confirmed):** `WeeklyPlan.tsx:100-124` map toàn bộ 7 ngày ra 7 `<fieldset>` cùng lúc; `parent_planner.py` chỉ lưu `{goal, cards}` không có hoạt động theo khung giờ.
- **File / component liên quan:** `frontend/src/WeeklyPlan.tsx`, `backend/parent_planner.py`, `backend/planner_v41.py` (mới), `backend/workspace.py`
- **Phương án sửa:** Hợp nhất dữ liệu & giao diện Planner v4.1 (giữ tương thích ngược API cũ và di trú dữ liệu lịch/kế hoạch tuần hiện có).
- **Test case hồi quy:** TC-015, TC-016, TC-017
- **Trạng thái nghiệm thu:** Open

---

### BUG-008 — Thiếu mức tốc độ đọc 0.5×–1.5× và méo cao độ khi đổi tốc độ trên Web Audio
- **Module:** Speech Rate & Audio Playback
- **Màn hình:** Cài đặt giao tiếp, Bảng AAC, Luyện nói, Tình huống, Nói chuyện
- **Mức độ nghiêm trọng:** **P1**
- **Điều kiện xảy ra:** Phụ huynh muốn chọn tốc độ đọc rất chậm (0.5×) hoặc nhanh hơn (1.25×, 1.5×), hoặc nghe giọng ở tốc độ chậm.
- **Các bước tái hiện:**
  1. Vào Góc phụ huynh → Cài đặt → Tốc độ đọc.
  2. Chỉ có 2 tùy chọn `0.8×` và `1.0×`.
  3. Phát giọng ở `0.8×`: `AudioBufferSourceNode.playbackRate.value = rate` làm giọng bị trầm/méo cao độ.
- **Kết quả thực tế:** `workspace.py:443` chỉ chấp nhận `rate in (0.8, 1)`; `deviceAudio.ts:62` phát WAV qua `AudioBufferSourceNode` không giữ cao độ (pitch).
- **Kết quả kỳ vọng:** Hỗ trợ đúng **5 mức tốc độ chuẩn**: `0.5×`, `0.75×`, `1.0×`, `1.25×`, `1.5×` (tự động ánh xạ hồ sơ cũ `0.8× → 0.75×` khi nâng cấp), có nút nghe thử ngay trong Cài đặt, ưu tiên `<audio>` với `preservesPitch = true` để hạn chế méo tiếng và áp dụng thống nhất trên toàn app không nhân đôi tốc độ.
- **Nguyên nhân gốc (Code-Confirmed):** `workspace.py:443`, `deviceApi.ts`, `deviceAudio.ts:55-80`.
- **File / component liên quan:** `backend/workspace.py`, `frontend/src/deviceAudio.ts`, `frontend/src/deviceApi.ts`, `frontend/src/DeviceParent.tsx`
- **Phương án sửa:** Mở rộng kiểm tra `rate in (0.5, 0.75, 1, 1.25, 1.5)` kèm di trú tự động `0.8 → 0.75`; cập nhật `deviceAudio.ts` dùng HTMLAudioElement + `preservesPitch = true` (fallback AudioContext nếu cần) và dừng gọn khi đổi màn hình/hồ sơ.
- **Test case hồi quy:** TC-035, TC-036
- **Trạng thái nghiệm thu:** Open

---

### BUG-009 — Thêm thẻ báo lỗi / giới hạn cứng và chưa cho quản lý chủ đề động
- **Module:** Smart Card & Dynamic Topic Management
- **Màn hình:** Góc phụ huynh → Chủ đề & Thẻ giao tiếp
- **Mức độ nghiêm trọng:** **P0 / P1**
- **Điều kiện xảy ra:** Phụ huynh muốn tạo chủ đề mới (ví dụ "Động vật", "Đồ chơi của bé", "Trường mầm non") hoặc thêm quá 40 thẻ.
- **Các bước tái hiện:**
  1. Vào Quản lý thẻ → không có nút tạo chủ đề mới.
  2. Thử thêm thẻ với `category` ngoài 5 mã cố định (`need, food, feeling, activity, people`) → API trả lỗi 400 `"Chủ đề không hợp lệ."`.
- **Kết quả thực tế:** `workspace.py:24` cố định `CATEGORIES` từ `content.json`; giới hạn cứng 40 thẻ tùy chỉnh (`len(items) < 40`).
- **Kết quả kỳ vọng:** Cho phép tạo, sửa, đổi tên song ngữ VI/EN, chọn biểu tượng/ảnh/màu, sắp xếp, ẩn/hiện, nhân bản, chuyển thẻ giữa các chủ đề và xóa/lưu trữ an toàn (kiểm tra tham chiếu thẻ/bài học/tình huống). Nâng giới hạn thẻ lên mức đủ dùng cho AI Content Studio (ví dụ 300 thẻ/hồ sơ).
- **Nguyên nhân gốc (Code-Confirmed):** `workspace.py:24, 535-545`.
- **File / component liên quan:** `backend/topics.py` (mới), `backend/workspace.py`, `frontend/src/DeviceParent.tsx`, `frontend/src/DeviceApp.tsx`
- **Phương án sửa:** Tạo bảng `device_topics` trong SQLite theo từng hồ sơ (seed từ 5 chủ đề gốc để bảo toàn 100% dữ liệu cũ), mở API CRUD chủ đề và cập nhật bảng AAC + Smart AAC + Card Editor dùng danh sách chủ đề động.
- **Test case hồi quy:** TC-018, TC-019, TC-020
- **Trạng thái nghiệm thu:** Open

---

### BUG-010 — Thuật ngữ kỹ thuật IT lộ trực tiếp trên giao diện phụ huynh
- **Module:** Parent UI Copy & Diagnostics
- **Màn hình:** `SystemStatus.tsx`, `ChatHistory.tsx`, `DeviceParent.tsx`, `DeviceApp.tsx`
- **Mức độ nghiêm trọng:** **P1**
- **Điều kiện xảy ra:** Phụ huynh mở Góc phụ huynh thông thường.
- **Các bước tái hiện:**
  1. Mở Góc phụ huynh → thấy ngay tab `Trạng thái hệ thống` hiển thị: `Backend`, `SQLite`, `Supabase Auth`, `Vosk VI/EN`, `Piper VI/EN`, `MobileNet V2`, `GroqCloud`.
  2. Ở tab Hội thoại thấy nhãn `"AI trực tuyến — GroqCloud"` và thông báo kỹ thuật.
- **Kết quả thực tế:** Phụ huynh không chuyên gặp nhiều thuật ngữ lập trình gây bối rối và lo lắng.
- **Kết quả kỳ vọng:** Giao diện phụ huynh dùng ngôn ngữ tự nhiên, dễ hiểu (ví dụ: "Trợ lý thông minh trực tuyến", "Nhận dạng giọng nói trên máy", "Giọng đọc trên máy"). Chuyển toàn bộ bảng chẩn đoán kỹ thuật (`SystemStatus`) vào **Cài đặt → Giới thiệu → Chẩn đoán kỹ thuật (dành cho nhà phát triển)** có khóa xác nhận ẩn/gọn.
- **Nguyên nhân gốc (Code-Confirmed):** `DeviceParent.tsx:51`, `SystemStatus.tsx`, `ChatHistory.tsx:5`.
- **File / component liên quan:** `frontend/src/SystemStatus.tsx`, `frontend/src/ChatHistory.tsx`, `frontend/src/DeviceParent.tsx`
- **Phương án sửa:** Viết lại copy thân thiện trên toàn UI phụ huynh và trẻ; di chuyển `SystemStatus` vào mục Developer Diagnostics trong Giới thiệu.
- **Test case hồi quy:** TC-034
- **Trạng thái nghiệm thu:** Open

---

### BUG-011 — Dữ liệu chưa được tổ chức theo Knowledge Graph & chưa có bài học ngắn đa dạng cho trẻ
- **Module:** Knowledge Graph, Adaptive Learning Path, Microlearning Daily Lessons
- **Màn hình:** Kế hoạch học tập → Lộ trình cá nhân hóa; Chế độ trẻ → Bài học hôm nay
- **Mức độ nghiêm trọng:** **P1**
- **Điều kiện xảy ra:** Trẻ muốn học theo chuỗi bài ngắn mỗi ngày; phụ huynh muốn xem lộ trình cá nhân hóa khác nhau giữa 2 hồ sơ trẻ.
- **Các bước tái hiện:**
  1. Tạo 2 hồ sơ với lịch sử dùng thẻ/luyện nói khác nhau.
  2. Hiện chỉ có danh sách ôn tối đa 5 thẻ phẳng trong `VocabularyReview.tsx`, không có bài học ngắn nhiều dạng tương tác hay giải thích lý do cá nhân hóa rõ ràng theo biểu đồ kiến thức.
- **Kết quả thực tế:** Thiếu Knowledge Graph nhẹ (Topic, Card/Word, Concept, Lesson, Scenario, Skill, Prerequisite), thiếu trình sinh lộ trình cá nhân hóa giải thích dễ hiểu, và thiếu chuỗi bài học ngắn (10 dạng hoạt động) có lưu tiến độ tạm dừng/tiếp tục.
- **Kết quả kỳ vọng:**
  - SQLite Knowledge Graph (`kg_nodes`, `kg_edges`, `kg_progress`) với kiểm tra chu trình, trạng thái học 7 mức (`insufficient_data`, `not_started`, `introducing`, `practicing`, `completed`, `needs_review`, `parent_confirmed`).
  - Lộ trình cá nhân hóa khác biệt rõ giữa các hồ sơ có dữ liệu khác nhau, kèm lý do dễ hiểu bằng tiếng Việt/Anh.
  - Trải nghiệm **Bài học hôm nay** cho trẻ gồm tối đa 10 dạng hoạt động ngắn, tự động lưu tiến độ từng bước để tạm dừng & quay lại không bị tính trùng, phản hồi động viên nhẹ nhàng không trừng phạt.
- **Nguyên nhân gốc (Code-Confirmed):** Chưa có module KG và microlearning engine trong `backend/` và `frontend/`.
- **File / component liên quan:** `backend/knowledge_graph.py` (mới), `backend/lessons.py` (mới), `frontend/src/DailyLessons.tsx` (mới), `frontend/src/LearningPathView.tsx` (mới)
- **Phương án sửa:** Triển khai đầy đủ theo Phase 6 & Phase 7, tương thích đa hồ sơ và hoạt động 100% offline.
- **Test case hồi quy:** TC-025, TC-026, TC-027, TC-028, TC-029
- **Trạng thái nghiệm thu:** Open

---

### BUG-012 — Scenario Studio bị giới hạn cứng 1 lượt (2 lựa chọn) và chỉ có 4 kịch bản mẫu
- **Module:** Scenario Studio & Child Scenario Player
- **Màn hình:** Góc phụ huynh → Tình huống giao tiếp (`ScenarioStudio.tsx`); Chế độ trẻ → Tình huống (`ChildActivities.tsx`)
- **Mức độ nghiêm trọng:** **P1**
- **Điều kiện xảy ra:** Phụ huynh muốn tạo tình huống nhiều lượt (ví dụ 5–20 lượt đi siêu thị, ở lớp học, khám bác sĩ) hoặc kịch bản rẽ nhánh phức tạp (tối đa 100 lượt).
- **Các bước tái hiện:**
  1. Mở `ScenarioStudio.tsx` → chỉ cho nhập đúng 1 câu hỏi, 2 thẻ trả lời, 1 lời đáp mỗi thẻ và 1 câu kết.
  2. Thử gửi 3 lựa chọn hoặc nhiều bước → `workspace.py:486` từ chối `"Cần đúng hai thẻ trả lời."`.
  3. Kiểm tra `scenarioLibrary.ts` → chỉ có 4 kịch bản mẫu.
- **Kết quả thực tế:** Không hỗ trợ hội thoại nhiều lượt, không có trình kiểm tra đồ thị (vòng lặp vô hạn, nút cụt, nút không tới được, thẻ bị xóa), thiếu kho kịch bản mẫu phong phú.
- **Kết quả kỳ vọng:**
  - Mô hình đồ thị nút & chuyển tiếp (`nodes`, `entryNodeId`, hỗ trợ tới **100 lượt/nút**, tuyến tính, rẽ nhánh, nhiều kết thúc, phân đoạn).
  - Bộ kiểm tra hợp lệ đồ thị đầy đủ + chế độ Chạy thử (Test-run) cho phụ huynh + tự động di trú các kịch bản 4.0 cũ.
  - Kho **20+ kịch bản song ngữ Việt–Anh** dựng sẵn về sinh hoạt hằng ngày, giao tiếp trường lớp, cảm xúc, đi siêu thị/công viên/nhà sách.
- **Nguyên nhân gốc (Code-Confirmed):** `workspace.py:478-503`, `frontend/src/scenarioLibrary.ts`, `frontend/src/ScenarioStudio.tsx`, `frontend/src/ChildActivities.tsx`.
- **File / component liên quan:** `backend/scenarios_v41.py` (mới), `frontend/src/scenarioLibrary.ts`, `frontend/src/ScenarioStudio.tsx`, `frontend/src/ChildActivities.tsx`
- **Phương án sửa:** Nâng cấp định dạng đồ thị kịch bản v4.1 có backward-compatibility tự động, thêm trình kiểm tra đồ thị + 22 kịch bản mẫu + trình soạn & chạy thử trực quan thân thiện mobile.
- **Test case hồi quy:** TC-030, TC-031, TC-032, TC-033
- **Trạng thái nghiệm thu:** Open

---

### BUG-013 — Thiếu AI Content Studio (D1–D4) để phụ huynh tạo chủ đề, bộ 20 thẻ, bài học, tình huống và lộ trình
- **Module:** AI Content Studio & Cloud AI Gateway
- **Màn hình:** Góc phụ huynh → Kế hoạch học tập → AI tạo học liệu (chưa tồn tại)
- **Mức độ nghiêm trọng:** **P0 / P1**
- **Điều kiện xảy ra:** Phụ huynh muốn nhờ AI gợi ý nhanh một chủ đề mới kèm 20 thẻ giao tiếp, bài học ngắn, tình huống giao tiếp nhiều lượt hoặc kế hoạch học tuần, rồi kiểm tra và duyệt trước khi đưa vào bảng của trẻ.
- **Các bước tái hiện:** Không tìm thấy chức năng tạo học liệu AI có quy trình kiểm duyệt D1–D4 trong ứng dụng.
- **Kết quả thực tế:** Chỉ có `adult-ai-demo` trả lời vài câu hỏi mẫu cố định.
- **Kết quả kỳ vọng:** Triển khai đầy đủ pipeline **D1 (Nhận yêu cầu & lập dàn ý) → D2 (Sinh nội dung JSON có cấu trúc qua Cloud AI Gateway với kiểm duyệt & không gửi PII trẻ) → D3 (Kiểm định tự động schema/trùng lặp/chu trình/xung đột/an toàn) → D4 (Phụ huynh xem diff, sửa, duyệt từng mục hoặc tất cả trước khi xuất bản)**. Có bảng `ai_content_jobs` lưu checkpoint để khôi phục sau mất mạng mà không tạo trùng hay ghi đè dữ liệu đã duyệt.
- **Nguyên nhân gốc (Code-Confirmed):** Chưa có Edge Function `content-studio`, chưa có `backend/content_studio.py` và UI `ContentStudio.tsx`.
- **File / component liên quan:** `supabase/functions/content-studio/` (mới), `backend/content_studio.py` (mới), `frontend/src/ContentStudio.tsx` (mới)
- **Phương án sửa:** Triển khai đầy đủ Edge Function (hỗ trợ Gemini/OpenAI qua adapter phía server, JWT, quota, structured JSON validation, unit test `node --test`) + backend D1–D4 checkpoint job engine + UI kiểm duyệt từng mục. Ghi rõ giới hạn triển khai cloud nếu thiếu Supabase CLI credentials.
- **Test case hồi quy:** TC-021, TC-022, TC-023, TC-024
- **Trạng thái nghiệm thu:** Open

---

### BUG-014 — VoiceChat & ChildActivities kiểm tra hỗ trợ mic chỉ dựa vào `navigator.mediaDevices`
- **Module:** Frontend Audio Capability Detection
- **Màn hình:** `VoiceChat.tsx`, `ChildActivities.tsx`
- **Mức độ nghiêm trọng:** **P0**
- **Điều kiện xảy ra:** Chạy trên Android WebView nơi `navigator.mediaDevices` bị hạn chế do ngữ cảnh `http://127.0.0.1` dù Native Audio Bridge sẵn sàng.
- **Các bước tái hiện:** Kiểm tra biến `supported` trong `VoiceChat.tsx:86` và `ChildActivities.tsx:22`.
- **Kết quả thực tế:** Nút micro bị vô hiệu hóa hoặc ẩn nếu `navigator.mediaDevices?.getUserMedia` vắng mặt, ngay cả khi Native Android `AudioRecord` khả dụng.
- **Kết quả kỳ vọng:** Tạo hàm `hasMicrophoneSupport()` trong `deviceAudio.ts` kiểm tra Native Android Audio Bridge **hoặc** `navigator.mediaDevices?.getUserMedia`.
- **Nguyên nhân gốc (Code-Confirmed):** `VoiceChat.tsx:86`, `ChildActivities.tsx:22`.
- **File / component liên quan:** `frontend/src/deviceAudio.ts`, `frontend/src/VoiceChat.tsx`, `frontend/src/ChildActivities.tsx`
- **Phương án sửa:** Hợp nhất hàm kiểm tra khả năng thu âm trong `deviceAudio.ts`.
- **Test case hồi quy:** TC-007, TC-008
- **Trạng thái nghiệm thu:** Open

---

### BUG-015 — Chưa có Edge Function `content-studio` triển khai trên Supabase live (Blocker kiểm tra môi trường)
- **Module:** Cloud Deployment / Supabase Edge Functions
- **Màn hình:** AI Content Studio (khi kết nối trực tuyến)
- **Mức độ nghiêm trọng:** **P1 (Environment Blocker tiềm ẩn)**
- **Điều kiện xảy ra:** Máy phát triển hiện không cài đặt `supabase` CLI (`where.exe supabase` không tìm thấy) và không lưu `SUPABASE_ACCESS_TOKEN` / `OPENAI_API_KEY` / `GEMINI_API_KEY` trong repo (đúng nguyên tắc bảo mật).
- **Kết quả thực tế:** Chưa thể trực tiếp chạy `supabase functions deploy content-studio` từ môi trường này nếu không được cấp phiên đăng nhập Supabase CLI.
- **Kết quả kỳ vọng:** Viết hoàn chỉnh Edge Function `supabase/functions/content-studio/`, migration SQL tương ứng, unit test đầy đủ (`node --test`), tích hợp client gọi trực tiếp tới `https://dkxnhbzbyrthrlczbgii.supabase.co/functions/v1/content-studio`, kèm chế độ báo trạng thái trung thực (không giả mạo dữ liệu tĩnh thành Cloud AI) và hướng dẫn deploy rõ ràng trong `docs/EVE-4.1-Deployment.md`.
- **Nguyên nhân gốc (Code-Confirmed):** Thiếu `supabase` CLI và access token trong môi trường build cục bộ.
- **File / component liên quan:** `supabase/functions/content-studio/`, `supabase/migrations/`, `backend/content_studio.py`
- **Phương án sửa:** Hoàn thiện toàn bộ mã nguồn + kiểm thử tự động Edge Function + client + ghi rõ trạng thái `BLOCKED` cho bước live cloud deploy nếu chưa có quyền deploy.
- **Test case hồi quy:** TC-022, TC-045
- **Trạng thái nghiệm thu:** Open (Theo dõi blocker)

---

### BUG-016 — Thiếu lớp xác thực lại PIN ở backend cho thao tác xóa hồ sơ và đổi PIN
- **Module:** Security & Authorization (`backend/profiles.py`, `backend/workspace.py`)
- **Màn hình:** Cài đặt → Hồ sơ của trẻ / Bảo mật & PIN
- **Mức độ nghiêm trọng:** **P1**
- **Điều kiện xảy ra:** Phụ huynh đã mở khóa Góc phụ huynh rồi tiến hành xóa một hồ sơ trẻ hoặc đổi PIN.
- **Kết quả thực tế:** `profiles.py` xóa hồ sơ chỉ kiểm tra tên nhập lại mà không yêu cầu nhập lại PIN xác nhận; chưa có chức năng đổi PIN trực tiếp trong Góc phụ huynh (cho chế độ local).
- **Kết quả kỳ vọng:** Yêu cầu xác thực lại PIN ở backend cho thao tác xóa hồ sơ và đổi PIN (khi dùng PIN cục bộ), giữ cơ chế bảo vệ brute-force và không lưu PIN dạng văn bản rõ.
- **Nguyên nhân gốc (Code-Confirmed):** `backend/profiles.py` và `backend/workspace.py`.
- **File / component liên quan:** `backend/profiles.py`, `backend/workspace.py`, `frontend/src/ProfileManager.tsx`, `frontend/src/DeviceParent.tsx`
- **Phương án sửa:** Bổ sung xác thực PIN ở backend khi xóa hồ sơ (tùy chọn tương thích ngược trong test cũ nếu cần hoặc cập nhật test tương ứng + rõ ràng) và thêm endpoint `parent/change-pin`.
- **Test case hồi quy:** TC-044
- **Trạng thái nghiệm thu:** Open

---

### BUG-017 — Thiếu màn hình chào thân thiện và chuẩn hóa Accessibility (touch target, contrast, reduced-motion, 200% font scale)
- **Module:** Accessibility & First-Run UX
- **Màn hình:** Toàn ứng dụng (`device.css`, `DeviceApp.tsx`, `DeviceParent.tsx`)
- **Mức độ nghiêm trọng:** **P2**
- **Điều kiện xảy ra:** Người dùng mới mở app lần đầu hoặc bật phóng to chữ 200% / TalkBack / Reduced Motion trên Android.
- **Các bước tái hiện:**
  1. Kiểm tra `device.css`: một số nút phụ huynh có chiều cao dưới 48px; thiếu quy tắc `@media (prefers-reduced-motion: reduce)` đầy đủ cho mọi chuyển động.
  2. Màn hình khách lần đầu hiển thị ít hướng dẫn trực quan cho giảng viên/phụ huynh mới cài APK.
- **Kết quả thực tế:** Dễ bấm nhầm trên màn hình nhỏ; phóng to chữ làm vỡ hàng nút; chưa có dải gợi ý khởi đầu rõ ràng cho phụ huynh mới.
- **Kết quả kỳ vọng:** Thiết lập hệ thống Design Tokens (`--eve-*`), bảo đảm touch target phụ huynh >= 48px, trẻ >= 64px, độ tương phản >= 4.5:1, hỗ trợ `prefers-reduced-motion`, safe-area insets (`env(safe-area-inset-*)`), `aria-live`, ngữ nghĩa heading nhất quán và phóng to chữ tới 200% không bị che/tràn.
- **Nguyên nhân gốc (Code-Confirmed):** `frontend/src/device.css`.
- **File / component liên quan:** `frontend/src/device.css`, `frontend/src/DeviceApp.tsx`, `frontend/src/DeviceParent.tsx`
- **Phương án sửa:** Nâng cấp `device.css` với design tokens và kiểm tra layout trên 360px, 412px, 768px, 1280px.
- **Test case hồi quy:** TC-038, TC-039, TC-040, TC-041
- **Trạng thái nghiệm thu:** Open

---

## 3. Kế hoạch Khắc phục & Thứ tự Triển khai (Theo Phase 18)

1. **Bước 1 (P0 — Android, Mic, Photo Picker, Parent Lifecycle, Speech Rate):**
   - `NativeAudioRecorder.kt` + cập nhật `MainActivity.kt` + `AndroidManifest.xml` + `res/xml/file_paths.xml`.
   - Cập nhật `backend/workspace.py` (configurable `autoLockMinutes`, 5 mức tốc độ đọc + migration `0.8 → 0.75`, đổi PIN, xác thực nhạy cảm).
   - Cập nhật `frontend/src/deviceAudio.ts`, `DeviceApp.tsx`, `VoiceChat.tsx`, `ChildActivities.tsx`.
2. **Bước 2 (P1 — Backend Modules 4.1):**
   - `backend/topics.py` (Dynamic Topics CRUD).
   - `backend/planner_v41.py` (Unified Daily Schedule + Weekly Planner + Templates + Versioning).
   - `backend/knowledge_graph.py` (Lightweight SQLite KG + Explainable Adaptive Learning Path).
   - `backend/lessons.py` (Daily Microlearning 10 dạng hoạt động + Resumable Sessions).
   - `backend/scenarios_v41.py` (Multi-turn/Branching Graph tới 100 lượt + Validator + 22 built-in bilingual scenarios).
   - `backend/content_studio.py` + `supabase/functions/content-studio/` (Pipeline AI Content Studio D1–D4 + Checkpointed Jobs).
3. **Bước 3 (P1/P2 — UI/UX Redesign & Accessibility):**
   - Tái cấu trúc `DeviceParent.tsx` thành **3 tab chính** (`Tiến độ của trẻ`, `Kế hoạch học tập`, `Cài đặt`) với Bottom Nav (mobile) / Rail (tablet/desktop).
   - Thiết kế lại Dashboard Tiến độ, Unified Calendar/Weekly Planner (mobile 1 ngày), Dynamic Topic Manager, Card Editor (giữ nháp), AI Content Studio UI, Personalized Learning Path UI, Scenario Studio v4.1 (hỗ trợ 100 lượt + chạy thử), Settings & gated Developer Diagnostics.
   - Tích hợp **Bài học hôm nay** (`DailyLessons.tsx`) và trình chơi tình huống đa lượt vào `DeviceApp.tsx` (giữ trọn vẹn AAC, Nói chuyện, Luyện nói, Tình huống, Lịch hôm nay).
   - Chuẩn hóa `device.css` (Design Tokens, WCAG contrast, touch targets, safe area, reduced motion).
4. **Bước 4 (Kiểm thử, Tài liệu & Build `../../pc-apk`):**
   - Viết và chạy toàn bộ unit/integration/API/Edge Function tests + TypeScript + Vite build.
   - Kiểm tra nâng cấp schema & dữ liệu (4.0/5.1.4 → 4.1).
   - Build APK `versionCode 17`, `versionName 4.1` ký bằng canonical keystore (`9756ef9e...`), xác minh `apksigner`, `zipalign`, `aapt2`, quét bí mật, xuất ra `../../pc-apk` (giữ nguyên `../../pc-apk`).
   - Hoàn thiện bộ tài liệu kiểm toán, kiểm thử, hướng dẫn triển khai, hướng dẫn người dùng và báo cáo tổng kết 15 mục.

---

## 4. Kết quả Khắc phục & Bảng Trạng thái Nghiệm thu Cập nhật (2026-12-10)

> Phân biệt trung thực theo quy tắc nghiệm thu:
> - **Fixed — Verified (Automated / Build):** Đã sửa mã nguồn, biên dịch & vượt qua kiểm thử tự động (**63/63** backend + **20/20** model + **7/7** Edge Function + `tsc --noEmit` + Vite build + Gradle `:app:assembleDebug` + `apksigner`/`zipalign`/`aapt2` + quét bí mật `0 leaks`).
> - **Fixed in Code — BLOCKED (Physical Device):** Đã sửa đầy đủ ở tầng Kotlin/WebView/Frontend/Backend và đóng gói vào `../../pc-apk`, nhưng kiểm chứng thực địa trên điện thoại thật bị `BLOCKED` do `adb devices` trống.
> - **Implemented — BLOCKED (Live Cloud Deploy):** Đã triển khai đầy đủ mã nguồn & unit test Edge Function `content-studio`, nhưng bước deploy lên Supabase bị `BLOCKED` do thiếu `supabase` CLI và access token trên máy build.

| Bug ID | Mức độ | Tóm tắt khắc phục đã triển khai | Trạng thái nghiệm thu |
|---|---|---|---|
| **BUG-001** | P0 | Tách `eve-audio-stop` khỏi `eve-app-background`/`eve-app-resume` (`MainActivity.kt`), thêm `autoLockMinutes` (`1/5/10/15` phút) trong `workspace.py`, bảo toàn tab & bản nháp trong `sessionStorage` (`DeviceApp.tsx`, `DeviceParent.tsx`). | **Fixed in Code (API PASS) · BLOCKED (Physical Device)** |
| **BUG-002** | P0 | Thêm cờ `pickerInProgress` + `eve-picker-state`, Photo Picker API 33+ / SAF, `EveCaptureProvider` camera URI (`MainActivity.kt`, `AndroidManifest.xml`), lưu nháp `CardEditor` theo `profileId`. | **Fixed in Code (Build PASS) · BLOCKED (Physical Device)** |
| **BUG-003** | P0 | Triển khai `NativeAudioRecorder.kt` (16 kHz mono 16-bit PCM → WAV), cầu nối `EveAndroidAudio` xác thực bằng token phiên (`MainActivity.kt`), mở Cài đặt quyền Android, ưu tiên bridge trong `deviceAudio.ts`. | **Fixed in Code (Build PASS) · BLOCKED (Physical Device)** |
| **BUG-004** | P0 | Tách dọn audio khi về nền khỏi lệnh `parent/lock`; chỉ khóa khi hết hạn tự khóa, khóa chủ động hoặc đổi tài khoản. | **Fixed in Code (API PASS) · BLOCKED (Physical Device)** |
| **BUG-005** | P1 | Tái cấu trúc `DeviceParent.tsx` còn 3 tab chính (`Tiến độ của trẻ`, `Kế hoạch học tập`, `Cài đặt`) với Bottom Nav (`< 840px`) / Rail (`>= 840px`). | **Fixed — Verified (TS/Build PASS)** |
| **BUG-006** | P1 | Nâng cấp `Xuất báo cáo CSV` thành nút hành động rõ ràng (`button.v2-primary`), thêm thẻ KPI + biểu đồ CSS 7 ngày + CTA khi tắt lịch sử. | **Fixed — Verified (TS/Build PASS)** |
| **BUG-007** | P1 | Hợp nhất Kế hoạch tuần & Lịch hằng ngày thành `UnifiedPlanner.tsx` + `backend/planner_v41.py` (chọn 1 ngày trên mobile, cảnh báo trùng giờ, copy day, 3 mẫu, duyệt phiên bản). | **Fixed — Verified (Automated PASS)** |
| **BUG-008** | P1 | Hỗ trợ 5 tốc độ đọc `0.5×, 0.75×, 1.0×, 1.25×, 1.5×`, migration `0.8 → 0.75`, giữ cao độ (`preservesPitch=true`), nút nghe thử trực tiếp. | **Fixed — Verified (API/Build PASS) · Audio nghe thật BLOCKED (Device)** |
| **BUG-009** | P1 | Chuẩn hóa helper `/api/v2/*`, idempotent lesson resume, job checkpoint `ai_content_jobs` trong `deviceApi.ts` & `server.py`. | **Fixed — Verified (Automated PASS)** |
| **BUG-010** | P1 | Loại bỏ thuật ngữ kỹ thuật khỏi màn chính phụ huynh; đặt `SystemStatus` trong mục thu gọn **Chẩn đoán kỹ thuật**. | **Fixed — Verified (TS/Build PASS)** |
| **BUG-011** | P1 | Triển khai Chủ đề động (`backend/topics.py`, `TopicManager.tsx`) không giới hạn 5 chủ đề cố định, lưu trữ an toàn tự động chuyển thẻ. | **Fixed — Verified (Automated PASS)** |
| **BUG-012** | P1 | Triển khai Lộ trình học thích ứng dựa trên SQLite Knowledge Graph (`backend/knowledge_graph.py`, `LearningPathView.tsx`) & Bài học ngắn 10 dạng (`backend/lessons.py`, `DailyLessons.tsx`). | **Fixed — Verified (Automated PASS)** |
| **BUG-013** | P1 | Triển khai Studio Tình huống v4.1 (`backend/scenarios_v41.py`, `ScenarioStudioV41.tsx`): 22+ mẫu Việt–Anh, đồ thị rẽ nhánh tới 100 lượt, validator & chạy thử; + AI Content Studio D1–D4 (`backend/content_studio.py`, `ContentStudio.tsx`). | **Fixed — Verified (Automated PASS)** |
| **BUG-014** | P0 | Hợp nhất kiểm tra hỗ trợ mic qua `hasMicrophoneSupport()` trong `deviceAudio.ts`, `VoiceChat.tsx` và `ChildActivities.tsx`. | **Fixed — Verified (TS/Build PASS)** |
| **BUG-015** | P1 | Hoàn thiện mã nguồn & unit test Edge Function `supabase/functions/content-studio/` (**7/7 PASS**) và nhãn nguồn `offline_starter_template` minh bạch. | **Implemented (Unit Test PASS) · BLOCKED (Live Cloud Deploy — thiếu Supabase CLI)** |
| **BUG-016** | P1 | Thêm endpoint `parent/change-pin` và yêu cầu xác thực lại PIN khi xóa hồ sơ trẻ (`backend/profiles.py`, `backend/workspace.py`, `ProfileManager.tsx`). | **Fixed — Verified (Automated PASS)** |
| **BUG-017** | P2 | Nâng cấp `device.css` với Design Tokens WCAG AA, touch targets `>= 48px/64px`, `prefers-reduced-motion`, safe-area, phóng to chữ 200%, dải chào lần đầu. | **Fixed — Verified (Build PASS) · TalkBack thật BLOCKED (Device)** |
