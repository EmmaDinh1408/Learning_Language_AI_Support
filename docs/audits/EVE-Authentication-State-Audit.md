# EVE 4.2.2 — Authentication State Consistency Audit (Milestone E)

**Phiên bản:** EVE 4.2.2 (`versionCode 20`, `versionName 4.2.2`)  
**Ngày kiểm toán:** 2026-12-10  
**Trạng thái:** **IMPLEMENTED / PASS (92/92 Backend Tests + Frontend Type-check/Build PASS)**

---

## 1. Nguyên nhân gốc rễ gây nhầm lẫn trạng thái đăng nhập

1. **Hai khái niệm phiên tách biệt nhưng UI giải thích chưa nhất quán:**
   - **Phiên cục bộ trên thiết bị (Standalone Local Auth + Parent PIN):** Giúp mở app nhanh không cần Internet, bảo vệ dữ liệu đa hồ sơ trong SQLite (`POST /api/auth/register`, `POST /api/auth/login`, `POST /api/v2/unlock`).
   - **Phiên Supabase Cloud (Optional Cloud Session):** Dùng riêng cho Cloud AI (`content-studio`, `voice-companion`, `adult-ai-demo`) và Đồng bộ đám mây (`POST /api/v2/parent/connect`).
2. **Thông báo ngõ cụt cũ trong Content Studio:** Khi người dùng đã đăng nhập local nhưng chưa liên kết Cloud Supabase, Content Studio từng báo `"vào Cài đặt → Tài khoản"` — mục không tồn tại đúng tên đó trong bố cục 3 tab Góc phụ huynh.

---

## 2. Kiến trúc trạng thái đăng nhập thống nhất ở EVE 4.2.2

| Thành phần | Thay đổi triển khai |
|---|---|
| **`GET /api/v2/parent/ai-health` (`backend/workspace.py`)** | Trả về đối tượng `auth: AuthSummary` thống nhất gồm `localAuthenticated`, `cloudConnected`, `cloudEmail`, `cloudState` (`CONNECTED` / `AUTH_REQUIRED` / `AUTH_EXPIRED` / `NOT_CONFIGURED`), và `canInlineSignIn: boolean`. |
| **Inline Cloud Sign-in (`frontend/src/ContentStudio.tsx`)** | Khi trạng thái Cloud là `AUTH_REQUIRED` hoặc `AUTH_EXPIRED`, hiển thị trực tiếp **biểu mẫu Đăng nhập Cloud (Email + Mật khẩu)** ngay trong màn hình Trợ lý tạo nội dung, gọi `POST /api/v2/parent/connect` rồi tự động làm mới `ai-health` mà không điều hướng người dùng sang ngõ cụt. |
| **Giữ nguyên Offline-First trên APK (`backend/server.py`)** | `POST /api/auth/register` & `POST /api/auth/login` trên APK độc lập tiếp tục xác thực cục bộ tức thì (đã kiểm chứng không làm vỡ `test_standalone_registers_and_signs_in_locally_with_supabase_configured`). |
| **Nút Đăng nhập / Đăng xuất an toàn (`frontend/src/DeviceApp.tsx`)** | Giữ hộp thoại xác nhận đăng xuất không làm mất câu AAC đang ghép khi bấm Hủy; đổi phiên tự động ngắt audio phiên cũ và xóa bộ nhớ tạm theo hồ sơ. |

---

## 3. Kết quả kiểm chứng

- `backend/test_server.py`: `test_standalone_registers_and_signs_in_locally_with_supabase_configured` — **PASS**.
- `backend/test_workspace.py`: `test_header_account_status_follows_sign_in_and_sign_out`, `test_logout_cancels_in_flight_login_without_profile` — **PASS**.
- `backend/test_eve_422.py`: kiểm chứng `GET /api/v2/parent/ai-health` trả đúng `auth` summary & trạng thái `AUTH_REQUIRED` / `CLOUD_NOT_CONFIGURED` — **PASS**.
- Grep toàn bộ `backend/` và `frontend/src/`: **0** thông báo ngõ cụt `"Cài đặt → Tài khoản"`.
