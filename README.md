# EVE - Cùng con cất lời

EVE là ứng dụng hỗ trợ trẻ từ 3 tuổi luyện giao tiếp bằng bảng AAC, lịch trình trực quan và bạn đồng hành AI. Thiết kế ưu tiên **nghe, nói và chạm** để trẻ có thể sử dụng dù chưa biết đọc. Hiện ứng dụng hỗ trợ tiếng Việt và tiếng Anh.

## Tính năng

- **Bảng AAC:** chạm thẻ để nghe đọc tên thẻ và ghép câu.
- **Danh mục dễ hiểu:** nhãn như “Con cần”, “Ăn, uống”, “Con muốn làm”; chạm danh mục để EVE đọc câu gợi ý, ví dụ “Con muốn ăn hay uống gì?”.
- **Trò chuyện bằng giọng nói:** chạm micro để nói, chạm lần nữa để gửi; EVE nhận dạng tiếng Việt/Anh trên máy rồi đọc câu trả lời thành tiếng. Mỗi lượt ghi âm tối đa 8 giây.
- **EVE dùng Qwen cục bộ:** khi Ollama và model sẵn sàng; nếu không, ứng dụng có thể dùng bộ phản hồi ngoại tuyến.
- **Lịch trực quan và khu vực phụ huynh:** lưu cục bộ cùng thẻ, tùy chọn và số liệu tổng hợp.

## Cấu trúc dự án

```text
backend/                 API Python, xác thực và SQLite
  requirements-speech.txt  Phụ thuộc Vosk tùy chọn cho nhận dạng giọng nói
model/                   Phản hồi EVE, tích hợp Qwen/Vosk và kiểm thử
frontend/
  public/                Tài nguyên tĩnh như favicon và robots.txt
  src/                   React UI, API client và xử lý âm thanh WAV
  index.html             Metadata và HTML shell
  vite.config.ts         Cấu hình build, phát triển và API proxy
scripts/
  setup_speech_models.ps1  Tải model Vosk tiếng Việt và tiếng Anh
```

Ứng dụng không phụ thuộc vào thư mục hoặc công cụ Figma.

## Yêu cầu

- Python 3.10 trở lên.
- Node.js `^20.19.0` hoặc `>=22.12.0`.
- Ollama và các model tương ứng chỉ cần khi muốn bật Qwen hoặc nhận dạng giọng nói.

## Cài đặt tùy chọn AI và giọng nói

### Qwen

Cài Ollama, sau đó tải model một lần:

```powershell
ollama pull qwen3.5:2b
```

Mặc định, EVE kết nối Ollama tại `127.0.0.1:11434`. Model được tải trước để dùng cục bộ; không cần API key.

### Nhận dạng giọng nói ngoại tuyến

Cài Vosk bằng **cùng phiên bản Python sẽ chạy backend**, rồi tải model tiếng Việt và tiếng Anh:

```powershell
py -m pip install -r backend/requirements-speech.txt
powershell -ExecutionPolicy Bypass -File .\scripts\setup_speech_models.ps1
```

Hai model tải về khoảng 73 MB và chiếm khoảng 118 MB sau khi giải nén. Tải model cần Internet một lần; nhận dạng giọng nói sau đó chạy trên máy. Trình duyệt cần được cấp quyền micro.

## Chạy ứng dụng trên máy cá nhân

1. Mở terminal ở thư mục gốc và chạy backend:

   ```powershell
   py -m backend.server
   ```

   API chỉ lắng nghe trên `127.0.0.1:8787`. Mặc định cơ sở dữ liệu là `backend/data/eve.sqlite3`; có thể đổi bằng biến `EVE_DB_PATH`.

2. Mở terminal thứ hai, cài và chạy frontend:

   ```powershell
   cd frontend
   npm ci
   npm run dev
   ```

3. Mở URL Vite được in ra, mặc định `http://localhost:8443`, rồi tạo tài khoản phụ huynh.

## Cấu hình

Đặt biến trong terminal backend **trước khi khởi chạy**:

| Biến | Mặc định | Tác dụng |
|---|---|---|
| `EVE_AI_PROVIDER` | `auto` | `auto`: dùng Qwen nếu sẵn sàng, nếu không dùng phản hồi ngoại tuyến; `rules`: luôn dùng phản hồi ngoại tuyến; `ollama`: yêu cầu Ollama/model, báo lỗi nếu không có. |
| `EVE_OLLAMA_MODEL` | `qwen3.5:2b` | Tên model Ollama đã tải, ví dụ `qwen3.5:4b`. |
| `EVE_VOSK_MODEL_VI` | `backend/models/vosk-model-small-vn-0.4` | Đường dẫn model nhận dạng tiếng Việt nếu lưu ở nơi khác. |
| `EVE_VOSK_MODEL_EN` | `backend/models/vosk-model-small-en-us-0.15` | Đường dẫn model nhận dạng tiếng Anh nếu lưu ở nơi khác. |
| `EVE_DB_PATH` | `backend/data/eve.sqlite3` | Đường dẫn cơ sở dữ liệu SQLite. |
| `EVE_HOST` | `127.0.0.1` | Địa chỉ backend lắng nghe. |
| `EVE_PORT` | `8787` | Cổng backend. |

Ví dụ dùng phản hồi ngoại tuyến thay vì Qwen trong PowerShell:

```powershell
$env:EVE_AI_PROVIDER = "rules"
py -m backend.server
```

## Riêng tư và giới hạn

- Micro chỉ thu âm khi người dùng chạm nút; âm thanh được chuyển đến API cục bộ để nhận dạng, không ghi vào tệp hay cơ sở dữ liệu. Chỉ văn bản nhận dạng được chuyển tiếp tới trợ lý cục bộ.
- TTS dùng giọng có sẵn của trình duyệt/thiết bị; chất lượng và giọng tiếng Việt tùy thiết bị. Tốc độ và âm thanh có thể điều chỉnh trong cài đặt.
- Model nhận dạng giọng nói nhỏ có thể nghe nhầm, nhất là với trẻ đang phát triển phát âm hoặc môi trường ồn. Thẻ AAC vẫn luôn có thể chạm để giao tiếp; phụ huynh/người chăm sóc nên đồng hành.
- Qwen có thể tạo câu trả lời sai hoặc chưa phù hợp. Một số tình huống nhạy cảm được chuyển sang phản hồi tuyển chọn; EVE không phải công cụ chẩn đoán hay đánh giá phát âm.
- Backend lưu mật khẩu dạng băm, dữ liệu tài khoản, thẻ/lịch trình và số lượt sử dụng tổng hợp; không lưu nội dung hội thoại.
- Đây là cấu hình local-first để phát triển/chạy trên một máy, chưa phù hợp triển khai công khai hoặc cho nhiều người dùng qua Internet. Nội dung nên được chuyên gia giáo dục/ngôn ngữ kiểm tra trước khi dùng trong chương trình can thiệp.

## Kiểm thử và build

Chạy tại thư mục gốc:

```powershell
py -m unittest backend.test_server model.test_language_partner model.test_ollama_partner model.test_speech_recognition
Set-Location frontend
npm run build
npx tsc --noEmit
```
