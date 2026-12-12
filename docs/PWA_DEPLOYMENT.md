# EVE 5.1 — Triển Khai EVE Web App / PWA (HTTPS)

Mục tiêu của bản **Web App / PWA** là giúp giảng viên dùng iPhone (Safari), thiết bị HarmonyOS NEXT hoặc máy không cài được APK có thể mở EVE qua một đường link **HTTPS** duy nhất, không cần laptop người phát triển.

## 1. Hiện trạng kỹ thuật (tính đến 10/12/2026)

- **Đã hoàn thiện trong source (`PASS` build `npm run build` & `tsc --noEmit`):**
  - Cấu hình `base: "./"` trong [vite.config.ts](../frontend/vite.config.ts) và đường dẫn `./` trong [index.html](../frontend/index.html) giúp bundle `frontend/dist` chạy đúng trên cả root hosting lẫn subpath (GitHub Pages).
  - Manifest PWA tại [eve.webmanifest](../frontend/public/eve.webmanifest) (`start_url: "./?mode=pwa"`, `display: "standalone"`, icon `any` & `maskable` 192/512).
  - Service Worker tại [eve-worker.js](../frontend/src/eve-worker.js) pre-cache vỏ giao diện, JS/CSS, 50 ảnh thẻ `cards/*.jpg` và audio sprite `voice/vi.wav`, `voice/en.wav`, `voice/clips.json` vào cache riêng theo build hash (`eve-aac-shell-<version>`). Không cache API key, JWT hay hội thoại riêng tư.
  - Thẻ meta iOS & responsive safe-area trong [index.html](../frontend/index.html) (`viewport-fit=cover`, `apple-mobile-web-app-capable`, `apple-touch-icon`) và [device.css](../frontend/src/device.css) (`100dvh`, `env(safe-area-inset-*)`).
  - Workflow CI/CD GitHub Pages sẵn sàng tại [.github/workflows/deploy-pwa.yml](../.github/workflows/deploy-pwa.yml).
- **Giới hạn chức năng trên Web App thuần (báo cáo trung thực):**
  - **Hoạt động ngoại tuyến (sau lần tải đầu qua HTTPS):** Mở app từ màn hình chính (`?mode=pwa`, chế độ `guestOnly` đọc AAC offline) để xem & chạm giao tiếp **AAC 50 thẻ** phát âm thanh từ `voice/vi.wav` và `voice/en.wav`. Chế độ `?mode=pwa` là trải nghiệm khách ngoại tuyến, không thay thế tài khoản Supabase đầy đủ.
  - **Hạn chế so với Android APK:** Trình duyệt không chạy được `Chaquopy Python 3.12`, `vosk-android` hay `sherpa-onnx` native nên **Vosk STT / Piper TTS / Offline Companion Python chưa có offline đầy đủ trên Web thuần** (`Vosk WASM` / `Piper WASM` chưa tích hợp). Không tự ý chuyển sang Cloud STT/TTS chưa xác minh điều khoản trẻ em.
  - **Trạng thái Hosting HTTPS (`BLOCKED` từ môi trường local):** Máy hiện tại chưa cài/đăng nhập CLI hosting (`gh`/`vercel`/`netlify`/`wrangler`) nên chưa thể tự push và kích hoạt GitHub Pages từ phiên làm việc. Không sử dụng `localhost` để bàn giao.

## 2. Cách triển khai nhanh lên HTTPS miễn phí (0 đồng)

### Phương án A — GitHub Pages (Static Site — Đã có sẵn Workflow)
1. Push thay đổi (bao gồm [.github/workflows/deploy-pwa.yml](../.github/workflows/deploy-pwa.yml)) lên nhánh `main` của repository `EmmaDinh1408/Learning_Language_AI_Support`.
2. Trên GitHub → **Settings → Pages → Source**, chọn **GitHub Actions** (chỉ bật nếu bạn đồng ý xuất bản frontend tĩnh công khai qua GitHub Pages).
3. Workflow tự build `frontend/dist` và phát hành link HTTPS dạng `https://<username>.github.io/<repo>/?mode=pwa`.

### Phương án B — Cloudflare Pages hoặc Netlify (Kéo-thả hoặc kết nối Git)
1. Kết nối repo GitHub `EmmaDinh1408/Learning_Language_AI_Support` trên trang quản trị Cloudflare Pages / Netlify (gói miễn phí).
2. Cấu hình build:
   - **Root directory:** `frontend`
   - **Build command:** `npm run build`
   - **Output directory:** `dist`
3. Hệ thống tự cấp chứng chỉ **HTTPS** bắt buộc để Service Worker và `getUserMedia` hoạt động trên Safari iOS và Chrome Android.

## 3. Hướng dẫn cài đặt PWA trên điện thoại (Add to Home Screen)
- **iPhone / iPad (Safari):** Mở đường dẫn HTTPS EVE (thêm `?mode=pwa` để vào thẳng chế độ độc lập/AAC) → chạm nút **Chia sẻ (Share)** → chọn **Thêm vào Màn hình chính (Add to Home Screen)**.
- **Android (Chrome / Samsung Internet):** Mở đường dẫn HTTPS EVE → chạm menu `⋮` → chọn **Cài đặt ứng dụng / Thêm vào màn hình chính**.
- **Lưu ý dữ liệu trình duyệt:** Trên iOS/Safari, OS có thể dọn cache/IndexedDB nếu thiết bị thiếu bộ nhớ hoặc không mở PWA trong thời gian dài; dữ liệu dài hạn cần đồng bộ qua tài khoản Supabase.
