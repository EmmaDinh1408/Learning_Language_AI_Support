# EVE - Cùng con cất lời

EVE giúp trẻ giao tiếp bằng AAC, luyện nói theo mẫu và ôn từ. **Version 4.0 · Ecosystem** hỗ trợ nhiều hồ sơ trẻ, chia sẻ tiến độ theo hồ sơ cho chuyên gia và cài bảng AAC dưới dạng PWA. EVE đang ở giai đoạn Pre-Beta. [Nhật ký 4.0](docs/version.md#eve--version-40) · [Đặc tả](docs/Draft.md)

## Tính năng

- **Bảng AAC.** Dùng ngay 50 thẻ Việt–Anh và giọng đóng gói. Chạm ghép tối đa 5 thẻ, phát cả câu, bỏ thẻ cuối hoặc xóa toàn bộ câu.
- **Smart AAC.** Hàng **EVE gợi ý** cho tối đa 3 thẻ kế tiếp. Chạm gợi ý để thêm thẻ vào câu. Thứ tự bảng chính giữ nguyên. Sau khi đăng nhập và bật lưu lịch sử, gợi ý dựa trên các câu AAC đã phát gần đây. Gợi ý có sẵn dùng được khi vào chế độ khách.
- **Đăng nhập và vai trò.** Khách chỉ dùng bảng AAC. Đăng nhập hoặc tạo tài khoản để mở hội thoại, luyện nói, tình huống và lịch; Góc phụ huynh cần thêm PIN để quản lý hồ sơ, thẻ, cài đặt và lịch sử.
- **Hồ sơ tài khoản.** Phụ huynh có thể sửa tên, hồ sơ của bé, ngôn ngữ và mật khẩu trong **Góc phụ huynh → Hồ sơ tài khoản**.
- **Luyện nói và tập tình huống.** Chọn mẫu để nghe hoặc thử nói tối đa 8 giây. Ba tình huống dùng nhánh cục bộ soạn sẵn.
- **Nói chuyện với EVE.** Sau khi thu, trẻ có thể nghe, sửa, nói lại, bỏ bản thu hoặc chuyển thẳng sang **Dùng thẻ AAC**. EVE chỉ gửi lời đã được trẻ xác nhận. Kết quả truy xuất tri thức Việt–Anh được lấy từ kho nội dung cục bộ.
- **Kế hoạch tuần.** Trong **Góc phụ huynh → Kế hoạch tuần**, chọn tuần cho ngôn ngữ hiện tại của ứng dụng, giữ hoặc chỉnh gợi ý rồi chọn **Lưu bản nháp** hay **Duyệt cho trẻ**. Chỉ bản đã duyệt xuất hiện trong **Lịch hôm nay**. Trẻ vẫn dùng được toàn bộ bảng AAC và có thể bỏ qua hoạt động.
- **Lịch nhiều bước.** Trong **Quản lý lịch**, thêm tối đa tám bước vào một hoạt động và tùy chọn thẻ minh họa. Trẻ có thể xem bước trước, bước tiếp hoặc dừng xem. Bước đồng bộ cùng lịch nếu phụ huynh đã bật đồng bộ hồ sơ.
- **Báo cáo tiến độ.** Trong **Tiến độ**, chọn hôm nay hoặc bảy ngày và bấm **Xuất báo cáo CSV**. Báo cáo dùng dữ liệu hoạt động đã lưu trên backend đang dùng, gồm lượt phát câu, số thẻ AAC khác nhau và lượt ôn. Android mở hộp thoại chọn nơi lưu. Kế hoạch tuần và báo cáo chi tiết được quản lý trong Góc phụ huynh tại thiết bị.
- **Góc phụ huynh.** Tạo hồ sơ bằng biệt danh và PIN 6 số. Thêm thẻ ảnh, chỉnh cài đặt, quản lý lịch hằng ngày và chọn bật lịch sử để xem tiến độ.
- **Nhiều hồ sơ trẻ.** Mở **Góc phụ huynh → Hồ sơ trẻ** để tạo, đổi tên hoặc chuyển hồ sơ. Chuyển sang hồ sơ khác trước khi xóa và nhập lại đúng biệt danh để xác nhận. Dữ liệu 3.9 được giữ làm hồ sơ chính. Thẻ, lịch, kế hoạch, hội thoại và tiến độ được lưu theo hồ sơ.
- **Web chuyên gia.** Mở `/?specialist=1` để tạo hoặc đăng nhập tài khoản chuyên gia và lấy mã chia sẻ. Trên Web phụ huynh, chọn hồ sơ rồi mở **Chuyên gia** để cấp hoặc thu hồi quyền bằng mã đó. Chuyên gia xem số lượt hoạt động theo ngày và gửi đề xuất. Phụ huynh chấp thuận đề xuất trước khi dùng nội dung để soạn bản nháp trong ứng dụng.
- **PWA.** Mở `/?mode=pwa` từ bản build Web qua HTTPS hoặc localhost và cài bằng trình duyệt hỗ trợ. Sau lần tải đầu thành công, bảng AAC mặc định và clip Việt–Anh dùng được ngoại tuyến. Hồ sơ cá nhân dùng ứng dụng đầy đủ, và hai cổng Web dùng Supabase. [Phạm vi ngoại tuyến](docs/Draft.md#96-eve-ecosystem-40)
- **Lịch sử sử dụng.** Sau khi phụ huynh bật lưu, EVE ghi thứ tự thẻ AAC của câu được phát và mã thẻ mẫu của lượt luyện nói.
- **Ôn từ hôm nay.** Sau khi đăng nhập, mở **Luyện nói → Ôn từ hôm nay**. EVE gợi ý tối đa 5 thẻ mỗi ngày cho ngôn ngữ đang chọn. **Ôn lại** đưa thẻ về ngày hôm sau. **Con nhớ rồi** đặt khoảng ôn 2 ngày ở lần đầu rồi tăng gấp đôi đến tối đa 30 ngày.
- **Tiến độ theo thẻ.** Mở **Góc phụ huynh → Tiến độ** qua PIN để xem kế hoạch hôm nay và số lần dùng mỗi thẻ trong câu AAC, luyện nói và ôn từ.
- **Nhận xét hoạt động.** Cùng màn **Tiến độ** hiển thị số ngày có hoạt động trong hai tuần liên tiếp và thẻ AAC dùng nhiều trong khoảng đã chọn.
- **Smart Card.** Trong **Góc phụ huynh → Thẻ của bé → Thêm thẻ**, chọn ảnh và bấm **Gợi ý nhãn từ ảnh**. Thiết bị phân tích ảnh bằng MobileNet V2 đi kèm. Phụ huynh có thể dùng gợi ý, sửa nhãn hoặc nhập thủ công rồi lưu. [MobileNet cho TensorFlow.js](https://www.tensorflow.org/js/models)
- **Soạn tình huống.** Trong **Góc phụ huynh → Soạn tình huống**, phụ huynh có thể tạo mới hoặc sao chép một trong bốn mẫu Việt–Anh từ thư viện. Chỉnh sửa rồi lưu bản nháp và bấm **Mở cho trẻ** khi sẵn sàng.
- **Version 1.** Đường dẫn `/?version=1` mở bản đăng nhập cũ, gồm bộ phản hồi theo luật và dữ liệu của tài khoản Version 1.

## Tài khoản, AI và đồng bộ

- Đăng nhập bằng email và mật khẩu. Khi có Supabase, dùng cùng tài khoản trên web và Android. Góc phụ huynh dùng PIN riêng. Khi thiếu cấu hình Supabase, ứng dụng dùng tài khoản local.
- Đặt `EVE_SUPABASE_URL` và `EVE_SUPABASE_PUBLISHABLE_KEY` cho backend hoặc khi build APK. Đặt `VITE_SUPABASE_URL` và `VITE_SUPABASE_PUBLISHABLE_KEY` trong `frontend/.env.local` cho hai cổng Web. Áp dụng bảy migration theo thứ tự trên dự án demo. Bật đồng bộ ở từng hồ sơ cần chia sẻ. [Migration](supabase/migrations/)
- Trong **Góc phụ huynh → Quyền riêng tư**, chọn riêng lưu lịch sử sử dụng và đồng bộ hồ sơ. **Xóa lịch sử** xóa lượt sử dụng, lịch ôn và hội thoại đã lưu trên máy. Khi đã bật đồng bộ hồ sơ, lượt sử dụng đã đồng bộ được xóa khi kết nối lại. Mốc xóa theo tài khoản ngăn một thiết bị cũ gửi lại các lượt đó.
- Hồ sơ, bộ thẻ đã lưu, lịch và thống kê tổng có thể đồng bộ theo lựa chọn phụ huynh. Chi tiết lượt AAC, lịch ôn, bản nháp tình huống và tình huống tự soạn ở lại SQLite của backend đang dùng. Cổng `/?parent=cloud` hiển thị thống kê tổng đã đồng bộ. Trong **Hội thoại**, chọn riêng lưu chữ, ghi âm, sở thích và đồng bộ hội thoại.
- **Gợi ý nhãn từ ảnh** chỉ phân tích trong trình duyệt. Ảnh được lưu cùng thẻ sau khi phụ huynh bấm **Lưu thẻ**, và có thể đồng bộ cùng bộ thẻ khi bật đồng bộ hồ sơ.
- **Pilot 3.9.** Tài khoản được quản trị viên bật pilot nhận cập nhật tiến độ, lịch và thẻ trên Web phụ huynh qua Realtime. Trình duyệt có chế độ tải định kỳ khi mất WebSocket. Ảnh JPEG của thẻ được đưa lên bucket riêng khi lưu và đồng bộ. Web dùng đường dẫn ký hạn 180 giây, Android lưu JPEG trong SQLite để xem khi ngoại tuyến. [Hướng dẫn pilot](docs/Draft.md#92-nghiệm-thu-và-vận-hành-pilot-39)
- AI Router dùng hướng dẫn cố định và bộ phản hồi ngoại tuyến theo luật Việt–Anh. Trẻ có thể nhập chữ hoặc dùng mic nếu backend có nhận dạng. Gemini đã tắt ở backend và hai endpoint Edge cũ trong mã 3.2 trả `410`. Nếu đã triển khai các Edge Function cũ, cập nhật chúng trong đợt triển khai 3.2. [Điều khoản Gemini API](https://aistudio.google.com/docs/terms#age-requirements)

## Build Android trên Windows

Cần JDK 17, Android SDK API 36 và Build Tools 36.0.0, Gradle 8.14.4, Python 3.12 cho Chaquopy và Node.js cho frontend. Đặt hai model `vosk-model-small-vn-0.4` và `vosk-model-small-en-us-0.15` đã giải nén trong `backend/models/`. Đặt AAR Android Sherpa-ONNX 1.13.8 với tên `sherpa-onnx.aar` và hai thư mục giọng `vits-piper-vi_VN-vais1000-medium`, `vits-piper-en_US-ljspeech-medium` trong `backend/models/android-toolchain/`. Mỗi thư mục giọng chứa `.onnx`, `tokens.txt` và `espeak-ng-data/`. [Model Vosk](https://alphacephei.com/vosk/models) · [Sherpa-ONNX 1.13.8](https://github.com/k2-fsa/sherpa-onnx/releases/tag/v1.13.8) · [Model Piper cho Sherpa-ONNX](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models)

```powershell
npm.cmd --prefix frontend ci
powershell -ExecutionPolicy Bypass -File scripts/build_android.ps1
```

Script xuất `dist-apk/EVE-debug.apk`, `versionName 4.0`, `versionCode 9`, có `arm64-v8a` và `x86_64`. Dùng `-Gradle` hoặc `-SpeechAssets` cho đường dẫn tùy chỉnh và `EVE_BUILD_PYTHON` để chọn Python 3.12. Chọn **Chạy độc lập (Offline)** để dùng SQLite, kho tri thức, kế hoạch và báo cáo trên thiết bị. **Kết nối máy chủ** chuyển API tới backend laptop và cần backend 4.0 cho đa hồ sơ. [Nhật ký APK](docs/version.md#eve--version-40)

Dùng `-ZipformerTrial` để tạo APK debug riêng `dist-apk/EVE-zipformer-trial-debug.apk` với model `backend/models/sherpa-onnx-zipformer-vi-30M-int8-2026-02-09`. Bản thử đã đo trong nhật ký thuộc 3.6. Do hai APK cùng mã ứng dụng, dùng AVD hoặc thiết bị QA riêng với dữ liệu giả lập. Luồng trẻ dùng Vosk và Piper. Zipformer chỉ được chọn bởi bài thử STT đã đăng nhập trên build thử nghiệm. [Thiết lập model](scripts/setup_speech_models.ps1)

Giữ bản `dist-apk/EVE-3.9-stable.apk` đã đối chiếu SHA-256 để nộp giáo viên hoặc cài trên thiết bị thử riêng. APK 4.0 trong workspace build theo cấu hình offline. Để chạy cloud từ Android độc lập, đặt URL và publishable key của dự án demo trước khi build. ARM64 RAM 4 GB, micro thật, TalkBack và đồng bộ hai Android cùng Web qua Supabase demo vẫn chờ nghiệm thu. [Ma trận 4.0](docs/Draft.md#96-eve-ecosystem-40)

Đã xác minh nâng cấp 3.9 → 4.0 và SHA-256 APK cài trên AVD x86_64 ở chế độ máy bay. Kiểm thử giữ hồ sơ chính và quy trình tạo, đổi tên, chuyển, xóa hồ sơ giả lập thứ hai đều đạt. [Nhật ký 4.0](docs/version.md#eve--version-40)

### Demo APK dùng backend SQLite trên laptop

APK đóng gói giao diện; khi mở, nhập địa chỉ API của laptop, ví dụ `http://192.168.1.10:8787`. Để đổi địa chỉ khi chuyển mạng, mở lại ứng dụng và sửa địa chỉ đã lưu. Điện thoại và laptop phải cùng Wi-Fi; SQLite vẫn nằm ở `backend/data/eve.sqlite3` trên laptop.

Trên laptop, lấy địa chỉ IPv4 bằng `ipconfig`, rồi mở PowerShell tại thư mục dự án:

```powershell
$env:EVE_HOST = "0.0.0.0"
$env:EVE_ALLOW_LAN = "1"
py -m backend.server
```

Cho phép Python nhận kết nối TCP cổng `8787` trên **mạng Private** khi Windows Firewall hỏi. Chỉ bật chế độ LAN trên mạng tin cậy; không mở cổng router ra Internet. Sau đó cài `dist-apk/EVE-debug.apk` trên điện thoại, nhập `http://<IPv4-của-laptop>:8787` khi ứng dụng hỏi địa chỉ API. Nếu đăng nhập thất bại, kiểm tra IP laptop, cùng Wi-Fi, backend còn chạy và firewall đã cho phép mạng Private.

## Benchmark Qwen cục bộ

Chạy `py -m scripts.check_companion_quality` để đo Offline Companion trên cùng bộ câu chữ giả lập Việt–Anh. Chạy từng model bằng llama.cpp trên loopback rồi chạy lại bài đo.

```powershell
llama-server --host 127.0.0.1 --port 18183 -m path-to-model.gguf --alias eve-bench -c 1024 -t 4 -ngl 0
py -m scripts.check_companion_quality --model eve-bench
```

Có thể thêm `--audio` khi backend có Piper và STT. Thêm `--suite learning` để chạy 8 câu giả lập về từ vựng, học tập và hỗ trợ giao tiếp. Qwen chỉ dùng trong benchmark. [Kết quả Windows và giới hạn](docs/version.md#eve--version-33)

## Cấu trúc dự án

```text
backend/                 API Python, xác thực và SQLite
  requirements-speech.txt  Phụ thuộc Sherpa-ONNX và Vosk cho nhận dạng giọng nói
  requirements-tts.txt     Phụ thuộc Piper tùy chọn cho giọng đọc tiếng Việt
model/                   Phản hồi EVE, nhận dạng, giọng đọc và kiểm thử
frontend/
  public/                Tài nguyên tĩnh như favicon và robots.txt
  src/                   React UI, API client và xử lý âm thanh WAV
  phonemize.mjs          Chuyển chữ thành âm bằng WebAssembly khi Piper cần
  index.html             Metadata và HTML shell
  vite.config.ts         Cấu hình build, phát triển và API proxy
scripts/
  setup_speech_models.ps1  Tải Zipformer tiếng Việt và các model Vosk
  setup_tts_voice.ps1      Tải model Piper tiếng Việt
```

## Yêu cầu

- Python 3.10 trở lên.
- Node.js `^20.19.0` hoặc `>=22.12.0`.
- Trên Windows, các script tải giọng nói sử dụng PowerShell, `curl.exe` và `tar.exe`.

## Chạy ứng dụng trên Windows

1. Mở PowerShell ở thư mục gốc và khởi động backend.

   ```powershell
   py -m backend.server
   ```

   Backend mặc định nghe tại `127.0.0.1:8787` và lưu dữ liệu ở `backend/data/eve.sqlite3`. Nếu máy không chạy được lệnh `py`, dùng `python` hoặc đường dẫn tới `python.exe`. Dùng cùng bản Python này cho các lệnh cài giọng nói bên dưới.

2. Giữ terminal backend mở. Mở terminal thứ hai ở thư mục gốc để chạy frontend.

   ```powershell
   Set-Location frontend
   npm.cmd ci
   npm.cmd run dev
   ```

3. Mở [EVE trên máy](http://127.0.0.1:8443/). Đăng nhập hoặc tạo tài khoản để dùng đầy đủ tính năng; chọn tiếp tục với vai trò trẻ nếu chỉ cần bảng AAC. Để quản lý dữ liệu, mở **Góc phụ huynh** và đặt biệt danh cùng PIN 6 số.

## Cài đặt tùy chọn AI và giọng nói

### Nhận dạng giọng nói ngoại tuyến

Cài Sherpa-ONNX và Vosk bằng **cùng phiên bản Python chạy backend**. Chạy các lệnh ở thư mục gốc, kể cả khi trước đó đã cài Vosk.

```powershell
py -m pip install -r backend/requirements-speech.txt
powershell -ExecutionPolicy Bypass -File .\scripts\setup_speech_models.ps1
```

Backend PC ưu tiên Zipformer cho tiếng Việt khi có Sherpa-ONNX và model, dự phòng bằng Vosk tiếng Việt. Tiếng Anh dùng Vosk. APK chạy độc lập mặc định dùng Vosk cho cả hai ngôn ngữ. Máy PC tải model một lần trước khi sử dụng ngoại tuyến. [Tài liệu model Zipformer tiếng Việt](https://k2-fsa.github.io/sherpa/onnx/pretrained_models/offline-transducer/zipformer-transducer-models.html)

### Giọng đọc tùy chỉnh tiếng Việt

Version 2 đóng gói giọng Việt–Anh cho thẻ mặc định, câu gợi ý danh mục và tình huống. Các bước dưới đây cài Piper để đọc thêm nội dung tiếng Việt tự tạo. Giọng đọc thẻ tự tạo tiếng Anh cần giọng Anh cục bộ trên trình duyệt hoặc hệ điều hành.

Cài engine Piper và tải model giọng Việt một lần:

```powershell
py -m pip install -r backend/requirements-tts.txt
powershell -ExecutionPolicy Bypass -File .\scripts\setup_tts_voice.ps1
```

Model giọng Việt chiếm khoảng 63 MB. AAC và EVE gửi văn bản tới backend cục bộ để tạo WAV. Văn bản và âm thanh chỉ được xử lý trong bộ nhớ.

Khi Piper không tải được thành phần chuyển chữ thành âm, backend dùng bản WebAssembly qua Node.js và vẫn dùng cùng model giọng Việt. Bản WebAssembly được cài cùng các phụ thuộc frontend khi chạy `npm ci` trong thư mục `frontend`. Cần dùng cùng phiên bản Python để cài Piper và chạy backend.

Piper và gói chuyển chữ thành âm đều dùng giấy phép GPL-3.0. Model `vais1000` được huấn luyện từ [dữ liệu VAIS-1000](https://ieee-dataport.org/documents/vais-1000-vietnamese-speech-synthesis-corpus), giấy phép CC BY 4.0. Trước khi phân phối ứng dụng, cần xem xét nghĩa vụ giấy phép và ghi công tương ứng.

## Thử micro và giọng đọc

1. Khởi động lại backend sau khi cài thêm thư viện hoặc model. Mở **Luyện nói**, chọn thẻ **Sữa** và bấm **Nghe mẫu**.
2. Bấm **Bắt đầu nói**, cấp quyền micro nếu cần, nói “Sữa” rồi bấm **Dừng và nghe kết quả**. EVE hiển thị phản hồi theo kết quả nhận dạng văn bản.
3. Để kiểm tra giọng đọc, bật âm thanh và vào bảng AAC. Ghép các thẻ **Con**, **Muốn**, **Uống**, **Sữa** rồi chọn **Phát cả câu**.

## Xử lý lỗi thường gặp

- **Đăng nhập báo lỗi kết nối hoặc lỗi JSON.** Kiểm tra backend đang chạy ở cổng `8787`. Lệnh dưới đây kiểm tra kết nối qua frontend. Khi gọi từ terminal chưa đăng nhập, kết quả bình thường là `{"user": null}`.

  ```powershell
  curl.exe -fsS http://127.0.0.1:8443/api/auth/session
  ```

- **Thông báo chưa cài nhận dạng giọng nói.** Chạy lại các lệnh ở mục **Nhận dạng giọng nói ngoại tuyến** bằng đúng bản Python chạy backend, sau đó khởi động lại backend.
- **EVE nghe sai hoặc bỏ từ.** Trong hội thoại, chọn **Sửa lời**, **Nói lại** hoặc **Dùng thẻ AAC**. Nếu dùng backend PC, kiểm tra cài đặt Zipformer cho tiếng Việt. Android độc lập dùng Vosk đã đóng gói.
- **EVE không phát được giọng Việt.** Kiểm tra âm thanh đã bật, chạy các lệnh ở mục **Giọng đọc tiếng Việt ngoại tuyến** và chạy `npm ci` trong `frontend` để cài phần WebAssembly.

## Cấu hình

Đặt biến trong terminal backend **trước khi khởi chạy**:

| Biến | Mặc định | Tác dụng |
|---|---|---|
| `EVE_ZIPFORMER_MODEL_VI` | `backend/models/sherpa-onnx-zipformer-vi-30M-int8-2026-02-09` | Đường dẫn model Zipformer tiếng Việt nếu lưu ở nơi khác. |
| `EVE_VOSK_MODEL_VI` | `backend/models/vosk-model-small-vn-0.4` | Đường dẫn model Vosk dự phòng cho tiếng Việt nếu lưu ở nơi khác. |
| `EVE_VOSK_MODEL_EN` | `backend/models/vosk-model-small-en-us-0.15` | Đường dẫn model nhận dạng tiếng Anh nếu lưu ở nơi khác. |
| `EVE_PIPER_MODEL_VI` | `backend/models/piper/vi_VN-vais1000-medium.onnx` | Đường dẫn model Piper đọc tiếng Việt nếu lưu ở nơi khác. |
| `EVE_DB_PATH` | `backend/data/eve.sqlite3` | Đường dẫn cơ sở dữ liệu SQLite. |
| `EVE_HOST` | `127.0.0.1` | Địa chỉ backend lắng nghe. |
| `EVE_ALLOW_LAN` | tắt | Đặt `1` để cho phép API Version 2 nhận yêu cầu cùng nguồn từ địa chỉ IP private; chỉ dùng khi demo qua Wi-Fi tin cậy. |
| `EVE_PORT` | `8787` | Cổng backend. Khi đổi cổng, đặt `EVE_API_TARGET` cho frontend, ví dụ `http://127.0.0.1:18787`. |

## Riêng tư và giới hạn

- Micro thu âm khi người dùng bấm nút. API cục bộ nhận dạng audio trong bộ nhớ. Version 2 so sánh văn bản nhận dạng với mẫu, còn Version 1 dùng văn bản cho trợ lý cục bộ.
- Nội dung mặc định dùng clip Việt–Anh đã đóng gói. Android độc lập dùng Piper cho nội dung động ở cả hai ngôn ngữ. Ở chế độ web hoặc LAN, giọng động phụ thuộc backend và trình duyệt.
- Model nhận dạng giọng nói nhỏ có thể nghe nhầm, nhất là với trẻ đang phát triển phát âm hoặc môi trường ồn. Thẻ AAC vẫn luôn có thể chạm để giao tiếp; phụ huynh/người chăm sóc nên đồng hành.
- Các tình huống dùng câu soạn sẵn. Bộ phản hồi ngoại tuyến xử lý tập chủ đề và mẫu câu giới hạn.
- Khi cấu hình Supabase, thông tin đăng nhập và PIN phụ huynh dùng chung qua Supabase Auth/PostgreSQL; backend cục bộ chỉ lưu bản hồ sơ và bản xác minh PIN cần thiết cho thiết bị. Khi chưa cấu hình Supabase, tài khoản và PIN dùng chế độ local. Thẻ ảnh, lịch và cài đặt lưu cục bộ và chỉ đồng bộ khi phụ huynh bật. Lịch sử sử dụng mặc định tắt và có thể xóa riêng. Dữ liệu Version 1 vẫn dùng chung backend cục bộ.
- Đây là cấu hình local-first để phát triển/chạy trên một máy, chưa phù hợp triển khai công khai hoặc cho nhiều người dùng qua Internet. Nội dung nên được chuyên gia giáo dục/ngôn ngữ kiểm tra trước khi dùng trong chương trình can thiệp.

## Kiểm thử và build

Chạy tại thư mục gốc:

```powershell
py -m unittest discover
node --test supabase/functions/scenario-branch/handler.test.mjs supabase/functions/voice-companion/index.test.mjs
Set-Location frontend
npm.cmd run build
npx.cmd tsc --noEmit
```

Chạy benchmark từ thư mục gốc sau khi cài thư viện frontend. Benchmark Smart Card cần build frontend trước. Đối số của kịch bản RLS là thư mục có `@electric-sql/pglite` 0.4.4 đã cài. [Ma trận kiểm thử](docs/Draft.md#83-kiểm-thử-và-giới-hạn)

```powershell
py -3.12 -m scripts.benchmark_smart_aac
py -3.12 -m scripts.benchmark_aac_interpolation
py -3.12 -m scripts.benchmark_knowledge
py -3.12 -m scripts.benchmark_knowledge --followup
node scripts/benchmark_smart_card.mjs --chrome 'C:/Program Files/Google/Chrome/Application/chrome.exe'
node ai/vision/benchmark_photos.mjs --chrome 'C:/Program Files/Google/Chrome/Application/chrome.exe'
node scripts/check_supabase_rls.mjs '.\thu-muc-da-cai-pglite'
node scripts/check_pwa_offline.mjs --chrome 'C:/Program Files/Google/Chrome/Application/chrome.exe'
```

Để chạy phép đo Android, cài APK trên AVD riêng, bật chế độ máy bay, mở **Chạy độc lập (Offline)** và chuyển tiếp DevTools về loopback bằng `adb forward tcp:9224 localabstract:webview_devtools_remote_<PID>`. Sau đó chạy `node scripts/check_android_offline.mjs --synthetic-avd --taps 101`. Thêm `--zipformer-trial` khi APK được build với `-ZipformerTrial`. Kịch bản tạo tài khoản cục bộ dùng dữ liệu tổng hợp trên AVD. Có thể tắt lưu snapshot của AVD để tránh tạo thêm bản sao RAM trên laptop.

Trên AVD đã đăng nhập hồ sơ giả lập, chạy `node scripts/benchmark_aac_actions.mjs --synthetic-avd`. Khi ghép 12 câu Việt–Anh, dùng gợi ý cùng bộ lọc chủ đề cần **55 lượt chạm**, so với **70 lượt** chỉ dùng bộ lọc. Bộ câu hỏi mới của Knowledge Engine cho kết quả **1/24** đúng trong phạm vi và bỏ qua **12/12** ngoài phạm vi. Trên chín ảnh vật thật, MobileNet trong app gán đúng **2/6** và bỏ qua **3/3** ngoài phạm vi. [Kết quả bổ sung 3.8](docs/version.md#kiểm-thử-bổ-sung-38) · [Danh mục ảnh](ai/vision/photos_manifest.json)

Để lặp lại phép thử truy xuất ngữ nghĩa trên PC, dùng llama.cpp và Qwen3-0.6B Q4_K_M trong thư mục benchmark cục bộ. Chạy hai lệnh dưới đây ở hai cửa sổ PowerShell từ thư mục gốc. Máy chủ chỉ nghe trên loopback. [Cấu hình và kết quả](docs/Draft.md#thử-truy-xuất-ngữ-nghĩa)

```powershell
& 'backend/models/qwen-benchmark/runtime/llama-server.exe' --host 127.0.0.1 --port 18184 -m 'backend/models/qwen-benchmark/Qwen3-0.6B-Q4_K_M.gguf' --embedding --pooling mean -c 1024 -t 3 -ngl 0 --parallel 1
py -3.12 -m scripts.benchmark_knowledge_semantic
```

Tùy chọn `--wav-manifest` nhận JSON gồm `adultsConsented: true` và mảng `rows`. Mỗi dòng có `file` tương đối tới tệp WAV mono PCM 16 kHz, `language` (vi/en), `text` tham chiếu và `essential` nếu là câu giao tiếp thiết yếu. Dùng bản ghi từ người lớn đã đồng ý và để tệp bên ngoài dữ liệu bàn giao. Kịch bản chạy trên loopback và báo nhóm thiết yếu riêng.

Để nghiên cứu Vision trên máy, chạy `node ai/vision/dataset.mjs`, rồi `node ai/vision/train.mjs --chrome 'C:/Program Files/Google/Chrome/Application/chrome.exe'` và `node ai/vision/export_model.mjs`. Bản ứng dụng dùng MobileNet V2 hiện có. [Dataset Card](ai/vision/DATASET_CARD.md) · [Model Card](ai/vision/MODEL_CARD.md)

Để thử nâng cấp trên AVD dành riêng cho QA, dùng `node scripts/check_android_upgrade.mjs --synthetic-avd --stage seed` khi chạy APK 3.6. Cài đè APK 3.7, mở lại chế độ độc lập và chuyển tiếp cổng DevTools mới. Sau đó chạy cùng kịch bản với `--stage verify`. Dùng hồ sơ giả lập vì kịch bản tạo thẻ, lịch và lịch sử để đối chiếu.
