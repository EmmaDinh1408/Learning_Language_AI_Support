# EVE 4.2.2 — Complete Specialist Mode Removal Audit (Milestone I)

**Phiên bản:** EVE 4.2.2 (`versionCode 20`, `versionName 4.2.2`)  
**Ngày kiểm toán:** 2026-12-10  
**Trạng thái:** **IMPLEMENTED / PASS (Frontend Build + Backend Tests + Forward-Only SQL Migration Ready)**

---

## 1. Mục tiêu nghiệp vụ

Thu gọn mô hình vai trò của EVE về đúng **2 vai trò nghiệp vụ duy nhất**:
1. **Trẻ em (Child)** — Giao tiếp AAC, Bài học hôm nay, Nói chuyện với EVE, Luyện nói (`Từ vựng` & `Mẫu câu`), Tình huống, Lịch hôm nay.
2. **Phụ huynh (Parent)** — Góc phụ huynh bảo vệ bằng PIN (3 tab chính: **Tiến độ**, **Quản lý nội dung & Lịch**, **Cài đặt**) và Cổng Web Phụ huynh.

Gỡ bỏ hoàn toàn **Chế độ Chuyên gia (Specialist Mode)** khỏi giao diện người dùng, đường dẫn, gói bundle, API thiết bị và quyền truy cập cơ sở dữ liệu mà **không xóa dữ liệu lịch sử** và **không chỉnh sửa migration cũ**.

---

## 2. Bảng kiểm toán các thay đổi gỡ bỏ Specialist Mode

| Tầng | Tệp / Endpoint | Hành động đã thực hiện | Xác minh |
|---|---|---|---|
| **Frontend (Xóa file)** | `frontend/src/SpecialistPortal.tsx`, `frontend/src/SpecialistSharing.tsx` | **Đã xóa hoàn toàn** khỏi mã nguồn | `git status` hiển thị `D`; chunk `SpecialistPortal-*.js` biến mất khỏi `frontend/dist/assets/` và `EVE-4.2.2.apk` (`Has SpecialistPortal in web: False`) |
| **Frontend Routing** | `frontend/src/main.tsx` | Xóa import `SpecialistPortal`; nếu mở đường dẫn cũ `/?specialist=1`, hiển thị thông báo lịch sự `RemovedRoleNotice` giải thích hệ thống chỉ còn 2 vai trò Trẻ em & Phụ huynh | Grep `frontend/src/` xác nhận chỉ còn thông báo chuyển hướng này |
| **Web Phụ huynh** | `frontend/src/CloudParent.tsx` | Xóa tab `"sharing"`, xóa import `SpecialistSharing`, định nghĩa cục bộ helper `primaryProfile` | `npx tsc --noEmit && npm run build` PASS (0 lỗi) |
| **Góc Phụ huynh (APK)** | `frontend/src/DeviceParent.tsx`, `frontend/src/ProfileManager.tsx`, `frontend/src/deviceApi.ts` | Xóa tab `"proposals"`, xóa component `ApprovedProposals`, xóa hàm `approvedProposals`, cập nhật tiêu đề `"EVE 4.2.2 · Góc phụ huynh"` | 0 chữ `"Chuyên gia"` trong Góc phụ huynh |
| **Backend API** | `backend/server.py`, `backend/profiles.py` | Gỡ `approved_proposals`; endpoint cũ `GET /api/v2/parent/proposals` trả tường minh **HTTP `410 Gone`** | `backend/test_eve_422.py` & 92/92 backend tests PASS |
| **Supabase SQL Migration (Forward-only)** | `supabase/migrations/20261210070000_remove_specialist_mode.sql` | Tạo migration tiến tới mới: xóa các cấp quyền đang hiệu lực trong `eve_specialist_grants`, `REVOKE` quyền thực thi toàn bộ 5 RPC chuyên gia & quyền truy cập bảng chuyên gia, siết RLS về `owner_id = auth.uid()`. **Không `DROP TABLE`** và **không sửa migration lịch sử** | Đã cập nhật kiểm tra trong `scripts/check_supabase_rls.mjs`; chạy lên remote chờ `BLK-02` (`npx supabase db push`) |

---

## 3. Bằng chứng quét mã nguồn & APK

- `grep` trên `frontend/src/` tìm `[Ss]pecialist|Chuyên gia|chuyên gia`: chỉ khớp 3 dòng trong `frontend/src/main.tsx` phục vụ trang thông báo gỡ bỏ cho URL cũ `/?specialist=1`.
- Kiểm tra file ZIP của `android/app/build/outputs/eve/EVE-4.2.2.apk`: `Has SpecialistPortal in web: False` (0 asset liên quan tới cổng chuyên gia trong APK).
