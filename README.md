# EVE - Cùng con cất lời

EVE giúp trẻ giao tiếp bằng AAC, luyện nói theo mẫu và trò chuyện bằng giọng. Version 3 dùng chung giao diện Việt–Anh cho web và Android. [Nhật ký các phiên bản](docs/version.md)

## Tính năng

- **Bảng AAC.** Dùng ngay 50 thẻ Việt–Anh và giọng đóng gói. Chạm ghép tối đa 5 thẻ, phát cả câu, bỏ thẻ cuối hoặc xóa toàn bộ câu.
- **Đăng nhập và vai trò.** Khách chỉ dùng bảng AAC. Đăng nhập hoặc tạo tài khoản để mở hội thoại, luyện nói, tình huống và lịch; Góc phụ huynh cần thêm PIN để quản lý hồ sơ, thẻ, cài đặt và lịch sử.
- **Hồ sơ tài khoản.** Phụ huynh có thể sửa tên, hồ sơ của bé, ngôn ngữ và mật khẩu trong **Góc phụ huynh → Hồ sơ tài khoản**.
- **Luyện nói và tập tình huống.** Chọn mẫu để nghe hoặc thử nói tối đa 8 giây. Ba tình huống có sẵn hoạt động với nhánh cục bộ khi không kết nối tài khoản.
- **Nói chuyện với EVE.** Mỗi lượt dùng mic và nhận dạng trên máy. Trẻ nghe lại giọng mình trong phiên đang mở. Phụ huynh có thể bật lịch sử chữ, ghi âm và ghi nhớ sở thích trong **Góc phụ huynh → Hội thoại**.
- **Góc phụ huynh.** Tạo hồ sơ bằng biệt danh và PIN 6 số. Thêm thẻ ảnh, chỉnh cài đặt, quản lý lịch hằng ngày và chọn bật lịch sử để xem tiến độ.
- **AI tùy chọn.** Khi đã cấu hình Supabase và Gemini, phụ huynh có thể kết nối tài khoản demo và cho phép dịch vụ chọn mã nhánh kịch bản đã định sẵn.
- **Version 1.** Đường dẫn `/?version=1` mở bản đăng nhập cũ, gồm trợ lý Qwen cục bộ và dữ liệu của tài khoản Version 1.

## Hội thoại mở và đồng bộ

- Bản web gọi Ollama tại `http://127.0.0.1:11434/api/chat` với model mặc định `qwen3.5:2b`. Có thể dùng llama.cpp qua `EVE_LOCAL_CHAT_URL=http://127.0.0.1:18183/v1/chat/completions` và đặt `EVE_LOCAL_CHAT_MODEL` theo tên model mà server công bố. Nếu chưa có model hoạt động, màn trẻ báo đang dùng phản hồi đơn giản.
- APK đóng gói Qwen2.5 1.5B Instruct qua LiteRT-LM, Vosk Việt–Anh và Piper Việt–Anh qua Sherpa-ONNX. Model được giải nén vào bộ nhớ riêng lúc mở lần đầu. Có thể nhập model LiteRT-LM tương thích khác khi build bằng `-ModelPath`.
- Đặt `VITE_SUPABASE_URL` và `VITE_SUPABASE_PUBLISHABLE_KEY` trước khi build hoặc chạy Vite. Cùng dự án Supabase đó dùng `EVE_SUPABASE_URL` và `EVE_SUPABASE_PUBLISHABLE_KEY` ở Python hoặc lúc build APK. Áp dụng toàn bộ migration để bật tài khoản dùng chung và PIN phụ huynh đồng bộ.
- Đăng ký một email trong ứng dụng Web hoặc Android, sau đó dùng đúng email đó để đăng nhập trên bản còn lại. Nếu dự án yêu cầu xác nhận email, hãy xác nhận trước khi đăng nhập. Tài khoản Supabase dùng chung cho cả hai nền tảng; dữ liệu thẻ, lịch và cài đặt của thiết bị vẫn được lưu cục bộ.
- Sau khi đăng nhập trên cả hai bản, mở **Hội thoại** và bật **Lưu chữ, giọng bé và sở thích trên máy** cùng **Đồng bộ bản ghi và ghi nhớ lên tài khoản phụ huynh**. Tạo một lượt trò chuyện trên một bản, rồi chọn **Đồng bộ ngay** trên bản đó và trên bản còn lại. **Đăng xuất** chỉ kết thúc phiên của thiết bị đang thao tác. Phiên nằm trong bộ nhớ và cần đăng nhập lại sau khi tiến trình dừng hoặc phiên hết hạn mà không thể làm mới.
- AI trực tuyến là tùy chọn riêng. Với web local, có thể cấu hình `EVE_GEMINI_API_KEY` và `EVE_ONLINE_MODEL` trong backend. Với APK, triển khai Edge Function `voice-companion`, đặt `GEMINI_API_KEY` và `EVE_GEMINI_MODEL` ở Edge rồi liên kết tài khoản. Gemini nhận văn bản và ngữ cảnh cần cho hội thoại. Ghi âm được gửi qua đường đồng bộ của tài khoản.

Nếu dùng llama.cpp trên Windows, mở `powershell -ExecutionPolicy Bypass -File scripts/start_local_ai.ps1` trong một terminal. Script nhận `-ServerPath` và `-ModelPath` nếu các tệp nằm ngoài `backend/models/eve-benchmark`. Trước khi khởi động Python trong terminal khác, đặt hai biến sau.

```powershell
$env:EVE_LOCAL_CHAT_URL = "http://127.0.0.1:18183/v1/chat/completions"
$env:EVE_LOCAL_CHAT_MODEL = "eve-local"
```

### Tài khoản và phân quyền

Khi đã cấu hình Supabase, mỗi tài khoản dùng một email duy nhất và đăng nhập chung trên Web/Android. Nếu liên kết tài khoản local đã có, hãy dùng mật khẩu hiện tại của tài khoản đó. Sau đăng nhập, ứng dụng mặc định ở chế độ trẻ em; khách chưa đăng nhập chỉ dùng bảng AAC. Chọn **Góc phụ huynh** và nhập PIN để mở chế độ phụ huynh. PIN được băm và kiểm tra trên Supabase, có giới hạn thử sai; mỗi thiết bị chỉ lưu bản xác minh cục bộ để gọi các API phụ huynh.

Không cấu hình Supabase thì ứng dụng giữ chế độ tài khoản local hiện có; tài khoản và PIN local không đồng bộ giữa các cài đặt. Hồ sơ, thẻ, lịch và cài đặt trên máy vẫn riêng theo thiết bị kể cả khi dùng chung tài khoản Supabase.

Đồng bộ hội thoại là tùy chọn riêng. Trong **Góc phụ huynh → Quyền riêng tư**, kết nối cùng tài khoản Supabase để bật đồng bộ lịch sử.

## Build Android trên Windows

Cần JDK 17, SDK Android API 36, Gradle 8.14.4 và Python 3.12 cho Chaquopy. Chạy `scripts/setup_speech_models.ps1` để có hai bộ Vosk. Trong `backend/models/android-toolchain`, lưu AAR Sherpa-ONNX **1.13.8** dưới tên `sherpa-onnx.aar` và giải nén hai thư mục giọng `vits-piper-vi_VN-vais1000-medium`, `vits-piper-en_US-ljspeech-medium` để dùng eSpeak tích hợp. Đặt model `Qwen2.5-1.5B-Instruct_multi-prefill-seq_q8_ekv4096.litertlm` cùng thư mục hoặc truyền `-ModelPath`. [Sherpa-ONNX 1.13.8](https://github.com/k2-fsa/sherpa-onnx/releases/tag/v1.13.8) · [Giọng Việt](https://k2-fsa.github.io/sherpa/onnx/tts/all/Vietnamese/vits-piper-vi_VN-vais1000-medium.html) · [Model LiteRT-LM](https://huggingface.co/litert-community/Qwen2.5-1.5B-Instruct)

```powershell
npm.cmd --prefix frontend ci
powershell -ExecutionPolicy Bypass -File scripts/build_android.ps1
```

Script build frontend cùng APK debug và đặt file ở `dist-apk/EVE-debug.apk`. Có thể đặt `EVE_BUILD_PYTHON` trỏ đến Python 3.12 cụ thể.

Chạy `py -m scripts.check_companion_quality --audio` khi model local đang hoạt động để đo các ca hội thoại và nhận dạng bằng dữ liệu tự tạo. Thêm `--online` để chạy bộ ca với cấu hình Gemini của backend. Kết quả đánh dấu từ khóa hỗ trợ rà soát cùng nội dung phản hồi.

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

### Qwen cho Version 1

Cài Ollama, sau đó tải model một lần:

```powershell
ollama pull qwen3.5:2b
```

Mặc định, EVE kết nối Ollama tại `127.0.0.1:11434`. Model được tải trước để dùng cục bộ; không cần API key.

### Nhận dạng giọng nói ngoại tuyến

Cài Sherpa-ONNX và Vosk bằng **cùng phiên bản Python chạy backend**. Chạy các lệnh ở thư mục gốc, kể cả khi trước đó đã cài Vosk.

```powershell
py -m pip install -r backend/requirements-speech.txt
powershell -ExecutionPolicy Bypass -File .\scripts\setup_speech_models.ps1
```

EVE ưu tiên Zipformer cho tiếng Việt và dùng Vosk cho tiếng Anh. Khi thiếu Zipformer hoặc Sherpa-ONNX, EVE có thể dùng model Vosk tiếng Việt đã cài. Tải model cần Internet một lần. Sau đó quá trình nhận dạng chạy trên máy. [Tài liệu model Zipformer tiếng Việt](https://k2-fsa.github.io/sherpa/onnx/pretrained_models/offline-transducer/zipformer-transducer-models.html)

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

### Kết nối AI chọn nhánh cho Version 2

Chuẩn bị dự án Supabase và tài khoản demo. Áp dụng migration trong `supabase/migrations/`, triển khai Edge Function `scenario-branch` và đặt `GEMINI_API_KEY` cùng `EVE_GEMINI_MODEL` trong bí mật của Edge. Đặt `EVE_SUPABASE_URL` và `EVE_SUPABASE_PUBLISHABLE_KEY` trong môi trường backend Python rồi khởi động lại. Trong **Góc phụ huynh → Quyền riêng tư**, kết nối tài khoản demo trước khi bật AI. Phiên demo nằm trong bộ nhớ backend và cần kết nối lại sau khi backend khởi động.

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
- **EVE nghe sai hoặc bỏ từ.** Kiểm tra dòng **Con chọn** và thử nói rõ trong một lượt thu. Nếu tiếng Việt thường xuyên bị chép sai, kiểm tra đã cài cả Sherpa-ONNX và model Zipformer để EVE dùng được model tiếng Việt ưu tiên.
- **EVE không phát được giọng Việt.** Kiểm tra âm thanh đã bật, chạy các lệnh ở mục **Giọng đọc tiếng Việt ngoại tuyến** và chạy `npm ci` trong `frontend` để cài phần WebAssembly.

## Cấu hình

Đặt biến trong terminal backend **trước khi khởi chạy**:

| Biến | Mặc định | Tác dụng |
|---|---|---|
| `EVE_AI_PROVIDER` | `auto` | `auto`: dùng Qwen nếu sẵn sàng, nếu không dùng phản hồi ngoại tuyến; `rules`: luôn dùng phản hồi ngoại tuyến; `ollama`: yêu cầu Ollama/model, báo lỗi nếu không có. |
| `EVE_OLLAMA_MODEL` | `qwen3.5:2b` | Tên model Ollama đã tải, ví dụ `qwen3.5:4b`. |
| `EVE_ZIPFORMER_MODEL_VI` | `backend/models/sherpa-onnx-zipformer-vi-30M-int8-2026-02-09` | Đường dẫn model Zipformer tiếng Việt nếu lưu ở nơi khác. |
| `EVE_VOSK_MODEL_VI` | `backend/models/vosk-model-small-vn-0.4` | Đường dẫn model Vosk dự phòng cho tiếng Việt nếu lưu ở nơi khác. |
| `EVE_VOSK_MODEL_EN` | `backend/models/vosk-model-small-en-us-0.15` | Đường dẫn model nhận dạng tiếng Anh nếu lưu ở nơi khác. |
| `EVE_PIPER_MODEL_VI` | `backend/models/piper/vi_VN-vais1000-medium.onnx` | Đường dẫn model Piper đọc tiếng Việt nếu lưu ở nơi khác. |
| `EVE_DB_PATH` | `backend/data/eve.sqlite3` | Đường dẫn cơ sở dữ liệu SQLite. |
| `EVE_HOST` | `127.0.0.1` | Địa chỉ backend lắng nghe. |
| `EVE_PORT` | `8787` | Cổng backend. Khi đổi cổng, đặt `EVE_API_TARGET` cho frontend, ví dụ `http://127.0.0.1:18787`. |

Ví dụ dùng phản hồi ngoại tuyến thay vì Qwen trong PowerShell:

```powershell
$env:EVE_AI_PROVIDER = "rules"
py -m backend.server
```

## Riêng tư và giới hạn

- Micro thu âm khi người dùng bấm nút. API cục bộ nhận dạng audio trong bộ nhớ. Version 2 so sánh văn bản nhận dạng với mẫu, còn Version 1 dùng văn bản cho trợ lý cục bộ.
- Version 2 dùng gói giọng Việt–Anh cho nội dung mặc định. Với thẻ tự tạo, tiếng Việt dùng Piper và tiếng Anh dùng giọng cục bộ nếu trình duyệt cung cấp.
- Model nhận dạng giọng nói nhỏ có thể nghe nhầm, nhất là với trẻ đang phát triển phát âm hoặc môi trường ồn. Thẻ AAC vẫn luôn có thể chạm để giao tiếp; phụ huynh/người chăm sóc nên đồng hành.
- Version 2 chỉ hiển thị câu có trong kịch bản và gửi mã lựa chọn nếu bật AI. Trợ lý Qwen của Version 1 xử lý văn bản trực tiếp trên máy.
- Khi cấu hình Supabase, thông tin đăng nhập và PIN phụ huynh dùng chung qua Supabase Auth/PostgreSQL; backend cục bộ chỉ lưu bản hồ sơ và bản xác minh PIN cần thiết cho thiết bị. Khi chưa cấu hình Supabase, tài khoản và PIN dùng chế độ local. Thẻ ảnh, lịch và cài đặt của Version 2 vẫn lưu cục bộ; lịch sử sử dụng mặc định tắt và có thể xóa riêng. Dữ liệu Version 1 vẫn dùng chung backend cục bộ.
- Đây là cấu hình local-first để phát triển/chạy trên một máy, chưa phù hợp triển khai công khai hoặc cho nhiều người dùng qua Internet. Nội dung nên được chuyên gia giáo dục/ngôn ngữ kiểm tra trước khi dùng trong chương trình can thiệp.

## Kiểm thử và build

Chạy tại thư mục gốc:

```powershell
py -m unittest discover
node --test supabase/functions/scenario-branch/handler.test.mjs
Set-Location frontend
npm.cmd run build
npx.cmd tsc --noEmit
```
