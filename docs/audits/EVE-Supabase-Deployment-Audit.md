# EVE 4.2.2 — Supabase Deployment & Cloud Connectivity Audit (Milestone C)

**Dự án Supabase:** `Eve` (`dkxnhbzbyrthrlczbgii`, `https://dkxnhbzbyrthrlczbgii.supabase.co`)  
**Ngày kiểm toán:** 2026-12-10 23:40 (UTC+7)  
**Trạng thái tổng quan:** **IMPLEMENTED (Code & 22/22 Local Contract Tests PASS) / BLOCKED (Live Remote Edge Function Deploy — `BLK-02`)**

---

## 1. Kết quả kiểm tra trực tiếp môi trường & đầu cuối Supabase thật

Thực hiện dò trực tiếp HTTP POST tới `https://dkxnhbzbyrthrlczbgii.supabase.co/functions/v1/` (không kèm JWT để kiểm tra trạng thái deploy mà không tiêu hao quota):

| Edge Function | Endpoint thực tế | Mã HTTP thực tế | Phản hồi thực tế | Trạng thái trên Remote |
|---|---|---|---|---|
| **`content-studio`** | `/functions/v1/content-studio` | **`404 NOT_FOUND`** | `{"code":"NOT_FOUND","message":"Requested function was not found"}` | **CHƯA DEPLOY** (Nguyên nhân gốc lỗi mất kết nối Content Studio!) |
| **`voice-companion`** | `/functions/v1/voice-companion` | **`401 Unauthorized`** | `{"status":"unavailable"}` | **ĐÃ DEPLOY** (đang bật xác thực JWT; cần redeploy bản 4.2.2 để nhận 7-secret & health action) |
| **`adult-ai-demo`** | `/functions/v1/adult-ai-demo` | **`401 Unauthorized`** | `{"status":"unavailable"}` | **ĐÃ DEPLOY** (đang bật xác thực JWT) |

Kiểm tra công cụ triển khai trên máy build Windows hiện tại:
- `supabase` CLI trong `PATH`: **`False`**
- Biến môi trường `SUPABASE_ACCESS_TOKEN`: **`False`**
→ Ghi nhận trung thực là **`BLOCKED (BLK-02)`** đối với bước đẩy trực tiếp code lên remote Supabase; không giả lập kết quả deploy.

---

## 2. Chẩn đoán & khắc phục tầng Backend + Frontend trong EVE 4.2.2

1. **Chẩn đoán tức thời qua `GET /api/v2/parent/ai-health` (`backend/workspace.py`):**
   - Kiểm tra đồng thời cấu hình `SUPABASE_URL`, trạng thái phiên Cloud của phụ huynh (`auth`), và dò trạng thái sống của `content-studio`, `voice-companion`, `adult-ai-demo` (cache 20 giây, hỗ trợ `?refresh=1` để kiểm tra mới).
   - Trả mã trạng thái tường minh, không bao giờ đổ lỗi mơ hồ:
     - `CLOUD_READY` — Đã cấu hình, đã đăng nhập Cloud, Edge Function sẵn sàng.
     - `AUTH_REQUIRED` / `AUTH_EXPIRED` — Cần đăng nhập hoặc làm mới phiên Cloud ngay tại chỗ.
     - `EDGE_NOT_DEPLOYED` — Endpoint trả 404 (chỉ rõ chính xác cần deploy `content-studio`).
     - `CLOUD_NOT_CONFIGURED` / `NETWORK_UNAVAILABLE` — Không có cấu hình hoặc đang ngoại tuyến.
2. **Xóa thông báo ngõ cụt (`backend/content_studio.py` & `frontend/src/ContentStudio.tsx`):**
   - Loại bỏ hoàn toàn thông báo sai đường dẫn `"vào Cài đặt → Tài khoản"`.
   - Hiển thị thanh trạng thái **Cloud AI Health** + nút **`Kiểm tra kết nối Cloud AI`** + biểu mẫu **Đăng nhập Cloud trực tiếp ngay trong Content Studio** (`POST /api/v2/parent/connect`).
3. **Migration SQL forward-only (`supabase/migrations/20261210070000_remove_specialist_mode.sql`):**
   - Thu hồi toàn bộ quyền truy cập Specialist, siết RLS về đúng `owner_id = auth.uid()`, không xóa bảng lịch sử và không sửa migration cũ.

---

## 3. Lệnh triển khai chính xác cho chủ dự án (Khắc phục `BLK-02`)

Chạy trên máy có cài `supabase` CLI (hoặc `npx supabase`) và đăng nhập tài khoản quản trị dự án `dkxnhbzbyrthrlczbgii`:

```bash
# 1. Đăng nhập và liên kết dự án
npx supabase login
npx supabase link --project-ref dkxnhbzbyrthrlczbgii

# 2. Xem trước và áp dụng migration gỡ Specialist Mode (forward-only)
npx supabase db push --dry-run
npx supabase db push

# 3. Deploy cả 3 Edge Functions tương thích 7 Secrets
npx supabase functions deploy content-studio voice-companion adult-ai-demo --project-ref dkxnhbzbyrthrlczbgii --use-api
```

Sau khi chạy lệnh trên, mở **Góc phụ huynh → Trợ lý tạo nội dung → Kiểm tra kết nối Cloud AI** — trạng thái `content-studio` sẽ chuyển từ `404 (EDGE_NOT_DEPLOYED)` sang `CLOUD_READY` mà **không cần build lại APK**.
