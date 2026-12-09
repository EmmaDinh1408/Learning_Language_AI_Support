# EVE — Bản thảo Đặc tả Kỹ thuật & Kiến trúc Hệ thống Toàn diện (Draft)

> **Tài liệu kỹ thuật EVE Version 4.0 · Ecosystem · Pre-Beta**  
> Ngày cập nhật 08/12/2026  
> Đối chiếu trực tiếp với mã nguồn thực tế trong repository (`frontend/`, `backend/`, `model/`, `android/`, `supabase/`, `docs/version.md`).

---

## Mục lục

1. [Tổng quan & Mô hình 3 thiết bị](#1-tổng-quan--mô-hình-3-thiết-bị)
2. [Kiến trúc Hệ thống & Triển khai (Architecture & Deployment)](#2-kiến-trúc-hệ-thống--triển-khai-architecture--deployment)
3. [Đặc tả Yêu cầu & Use Case (FR · NFR · BR · UC)](#3-đặc-tả-yêu-cầu--use-case-fr--nfr--br--uc)
4. [Thiết kế Giao diện & Trải nghiệm (UI / UX)](#4-thiết-kế-giao-diện--trải-nghiệm-ui--ux)
5. [Thiết kế Lớp & Thành phần (Class & Component Design)](#5-thiết-kế-lớp--thành-phần-class--component-design)
6. [Thiết kế Cơ sở dữ liệu (SQLite & Supabase PostgreSQL)](#6-thiết-kế-cơ-sở-dữ-liệu-sqlite--supabase-postgresql)
7. [Sơ đồ Trình tự & Máy trạng thái (Sequence & State Diagrams)](#7-sơ-đồ-trình-tự--máy-trạng-thái-sequence--state-diagrams)
8. [Chi tiết Kỹ thuật, Bảo mật, API & Kiểm thử (Technical Details)](#8-chi-tiết-kỹ-thuật-bảo-mật-api--kiểm-thử-technical-details)
9. [Kế hoạch & Hạng mục Dự kiến Phát triển (Roadmap)](#9-kế-hoạch--hạng-mục-dự-kiến-phát-triển-roadmap)

---

## 1. Tổng quan & Mô hình 3 thiết bị

### 1.1 Bài toán & Mục tiêu sản phẩm
**EVE (Cùng con cất lời)** là ứng dụng hỗ trợ trẻ tự kỷ (khoảng 3–10 tuổi) giao tiếp tăng cường và thay thế (AAC), luyện phát âm theo mẫu, tập hội thoại theo tình huống, theo dõi lịch sinh hoạt trực quan và trò chuyện theo luật bằng văn bản hoặc giọng nói song ngữ **Việt – Anh**.

Hệ thống được thiết kế theo mô hình **Offline-First + Đồng bộ từ xa 3 thiết bị** dùng chung một tài khoản phụ huynh:

| Thiết bị / Kênh | Vai trò | Môi trường chạy | Dữ liệu & Đồng bộ |
|---|---|---|---|
| **App 1 — Máy của trẻ** | Trẻ dùng Bảng AAC 50+ thẻ, Luyện nói, Tình huống, Lịch hôm nay, Hộp thoại AI (`VoiceChat`). | Web (`DeviceApp.tsx`) hoặc APK Android (`MainActivity` + Chaquopy). | Lưu SQLite tại máy (`eve.sqlite3`), có luồng AAC và hội thoại chữ cục bộ; đồng bộ mỗi 30 giây khi có mạng và đã được phụ huynh bật. |
| **App 2 — Máy của phụ huynh** | Phụ huynh mở **Góc phụ huynh** (bảo vệ bởi PIN 6 số) để quản lý thẻ ảnh, lịch, cài đặt, quyền riêng tư, tiến độ 7 ngày, lịch sử hội thoại & sở thích của bé. | Cùng gói giao diện (`DeviceParent.tsx`, `ChatHistory.tsx`) trên trình duyệt hoặc APK Android. | Đồng bộ qua `POST /api/v2/sync` theo lựa chọn của phụ huynh. Quyền đồng bộ hồ sơ và hội thoại được thiết lập riêng. |
| **Web phụ huynh** | Cổng giám sát và điều chỉnh từ xa (`/?parent=cloud`). | `CloudParent.tsx` dùng Supabase Auth, PostgREST, Storage và Realtime. | Tài khoản pilot dùng tín hiệu cập nhật cho tiến độ, thẻ và lịch, có tải định kỳ khi mất socket. |

### 1.2 Bức tranh tổng thể: Đã làm · Đang hoàn thiện · Dự kiến

| Nhóm tính năng | Trạng thái hiện tại | Chi tiết thực tế trong mã nguồn |
|---|---|---|
| **Bảng AAC 50 thẻ Việt–Anh & âm thanh đóng gói** | **Hoàn thành (Web & Offline)** | `frontend/src/content.json`, `frontend/public/cards/*.jpg`, `frontend/public/voice/{vi,en}.wav`, `clips.json`; ghép tối đa 5 thẻ, phát cả câu, bỏ thẻ cuối, xóa cả câu; dùng được ngay cả khi chưa đăng nhập. |
| **Luyện nói theo mẫu (STT + Chuẩn hóa dấu)** | **Đã chạy Web/PC và AVD với WAV tổng hợp** | `ChildActivities.tsx`, `model/speech_recognition.py` và `OfflineSpeech.kt`; đối sánh Unicode NFC và giữ dấu thanh. Trạng thái `matched`, `other`, `unavailable`. |
| **Tập tình huống** | **Có trong mã** | Ba kịch bản chọn nhánh cục bộ từ nội dung soạn sẵn. |
| **Lịch trực quan lặp hằng ngày & Đánh dấu** | **Hoàn thành + Đồng bộ từ xa** | `Today` (`ChildActivities.tsx`), `Schedule` (`DeviceParent.tsx`, `CloudParent.tsx`); đánh dấu theo `local_day` và đồng bộ qua `eve_device_marks`. |
| **Hội thoại Việt–Anh** | **Có luồng chữ và mic phụ thuộc backend** | AI Router ưu tiên câu hướng dẫn cố định; Offline Companion phản hồi theo luật. Qwen chạy trong benchmark PC riêng. |
| **Góc phụ huynh & Bảo mật PIN 6 số** | **Hoàn thành + Sửa lỗi luồng hồ sơ** | `DeviceApp.tsx` (`Gate`), `DeviceParent.tsx`, `workspace.py`, `20261202010000_shared_parent_pin.sql`; PBKDF2 / bcrypt, khóa 30s sau 5 lần sai, tự khóa sau 5 phút. |
| **Đồng bộ từ xa 3 thiết bị (App 1 · App 2 · Web)** | **Hoàn thành mã nguồn & migration** | `20261202020000_workspace_sync.sql`, `backend/workspace_sync.py`, `backend/chat_sync.py`, `CloudParent.tsx`, `DeviceParent.tsx`, `DeviceApp.tsx`. |
| **Android APK (chạy độc lập và LAN Proxy)** | **Build debug 3.7, chờ nghiệm thu máy thật** | `MainActivity.kt` cho chọn **Chạy độc lập (Offline)** hoặc **Kết nối máy chủ**. `mobile_entry.py` nhúng `EveServer` và SQLite qua Chaquopy. APK đóng gói kho tri thức, Vosk và Piper. Cờ build debug riêng cho phép thử Zipformer VI. |
| **Knowledge Engine và xác nhận bản ghi** | **Đã tích hợp** | Kho có 30 mục trong 10 chủ đề. Câu nói qua mic hiện vào ô nhập để trẻ nghe lại, chỉnh sửa, bỏ hoặc xác nhận gửi. |
| **Custom Vision và AAC kết hợp ngữ cảnh** | **Đã thử nghiệm** | Đầu Vision 16 lớp và xếp hạng kết hợp trên dữ liệu nghiên cứu. Luồng sử dụng vẫn chạy MobileNet và Smart AAC hiện tại. |
| **Adaptive Learning** | **Có trong mã và đã kiểm thử web cục bộ** | Tối đa 5 thẻ mỗi ngày, ôn ngắt quãng theo phản hồi, kế hoạch và thống kê theo thẻ qua PIN. |
| **Smart AAC, Smart Card và Scenario Studio** | **Đã kiểm thử web cục bộ** | Hàng gợi ý AAC riêng, phân loại ảnh trên CPU trình duyệt và luồng soạn–duyệt tình huống qua PIN. |
| **Nhận xét hoạt động** | **Đã kiểm thử web cục bộ** | So sánh số ngày có hoạt động giữa hai tuần và nêu thẻ AAC dùng nhiều trong thời gian đã chọn. |
| **Supabase demo/production và Android ARM64** | **Chờ nghiệm thu** | Sáu migration đã chạy trên PostgreSQL cục bộ. Đã mô phỏng ba phiên SQLite, lỗi tải ảnh và gửi lại. Cần đo kết nối thật và APK trên ARM64 RAM 4 GB. |

---

## 2. Kiến trúc Hệ thống & Triển khai (Architecture & Deployment)

### 2.1 Kiến trúc tổng thể 3 thiết bị & Đồng bộ từ xa

```mermaid
flowchart LR
    subgraph App1["App 1 - May cua tre (Web / Android APK)"]
        A1UI["DeviceApp UI (AAC, Luyen noi, Tinh huong, Lich, VoiceChat)"]
        A1API["Local EveServer (Python 3.12 + SQLite)"]
        A1OFF["AI Router, Offline Companion và clip AAC"]
        A1UI <-->|"HTTP localhost"| A1API
        A1API <--> A1OFF
    end

    subgraph App2["App 2 - May cua phu huynh (Web / Android APK)"]
        A2UI["DeviceParent UI (PIN Gate, Tien do, The, Lich, Cai dat, Hoi thoai)"]
        A2API["Local EveServer (Python 3.12 + SQLite)"]
        A2UI <-->|"HTTP localhost + X-Eve-Parent"| A2API
    end

    subgraph Cloud["Supabase"]
        AUTH["Supabase Auth (JWT)"]
        PG["PostgreSQL + RLS (Pins, Workspace, Events, Marks, Chat)"]
        RT["Realtime · tín hiệu phiên bản theo tài khoản pilot"]
        STORAGE["Storage · bucket ảnh thẻ riêng tư"]
    end

    subgraph WebParent["Web phu huynh (?parent=cloud)"]
        WUI["CloudParent UI (5 Tabs quan tri tu xa)"]
    end

    A1API <-->|"HTTPS Auth"| AUTH
    A1API <-->|"HTTPS PostgREST khi đã bật đồng bộ"| PG
    A2API <-->|"HTTPS khi đã bật đồng bộ"| PG
    WUI <-->|"HTTPS PostgREST, cập nhật định kỳ dự phòng"| PG
    WUI <-->|"HTTPS Auth"| AUTH
    PG --> RT
    RT -->|"WebSocket đã xác thực"| WUI
    WUI <-->|"Tải JPEG lên, ký URL để xem"| STORAGE
    A1API <-->|"JPEG đã xác thực · cache SQLite"| STORAGE
    A2API <-->|"JPEG đã xác thực · cache SQLite"| STORAGE
```

### 2.2 AI Router và xử lý ngoại tuyến

```mermaid
flowchart TD
    INPUT["Văn bản nhập hoặc bản chép đã xác nhận"] --> ROUTER{"AI Router"}
    ROUTER -->|"Cần hỗ trợ"| FIXED["Câu hướng dẫn cố định"]
    ROUTER -->|"Câu khác"| RULES["Offline Companion Việt–Anh"]
    RULES --> KNOWLEDGE["Knowledge Engine · câu mẫu và TF-IDF giới hạn"]
    KNOWLEDGE -->|"Có mục phù hợp"| REPLY
    FIXED --> REPLY["Trả lời bằng chữ; phát khi có TTS"]
    RULES --> REPLY
    SYNTH["Bộ câu giả lập"] --> BENCH["llama.cpp loopback: benchmark Qwen"]
```

Hội thoại trẻ và chọn nhánh chạy bằng luật. Qwen3-0.6B và Qwen2.5-0.5B chỉ dùng trong benchmark PC. Kiến trúc hybrid hướng đến bổ sung trợ lý trực tuyến dành cho phụ huynh sau khi xác minh điều kiện dữ liệu và an toàn.

### 2.3 Kiến trúc triển khai Android APK (Chế độ Độc lập vs LAN Proxy)

```mermaid
flowchart TD
    START["MainActivity.onCreate()"] --> DIALOG["Hop thoai Khoi dong EVE"]
    DIALOG -->|"Chon Chay doc lap (Offline)"| STANDALONE["mobile_entry.start(..., backend_url='')"]
    DIALOG -->|"Chon Ket noi may chu"| LAN["mobile_entry.start(..., backend_url='http://IP-LAPTOP:8787')"]
    STANDALONE --> EVESRV["Khoi dong EveServer noi bo tren 127.0.0.1 + SQLite eve.sqlite3"]
    LAN --> PROXY["Khoi dong AndroidHandler Proxy chuyen /api/* toi Laptop"]
    EVESRV --> WEBVIEW["WebView nap giao dien dong goi + cookie eve_mobile"]
    EVESRV --> SPEECH["OfflineSpeech.kt · API giọng nói đã xác thực"]
    SPEECH --> VOSK["Vosk VI/EN · STT mặc định"]
    SPEECH --> PIPER["Piper qua Sherpa-ONNX · TTS VI/EN"]
    SPEECH -.-> ZIP["Zipformer VI INT8 · APK thử nghiệm debug"]
    PROXY --> WEBVIEW
```

---

### 2.4 Bộ lập kế hoạch ôn từ

`backend/adaptive_learning.py` dùng ngày địa phương, bộ thẻ của thiết bị và lựa chọn ôn trước đó. Kế hoạch mỗi ngôn ngữ tối đa 5 thẻ, ưu tiên thẻ đến hạn theo ngày gần nhất rồi đến thẻ chưa ôn có tần suất AAC và luyện nói cao hơn trong 7 ngày. Thẻ ẩn hoặc thiếu nhãn ở ngôn ngữ đã chọn được loại khỏi kế hoạch. Khoảng ôn chỉ thay đổi theo lựa chọn của trẻ. **Ôn lại** đặt 1 ngày; **Con nhớ rồi** đặt 2 ngày ở lần đầu rồi gấp đôi khoảng trước và giới hạn ở 30 ngày.

### 2.5 Smart AAC và xử lý ảnh

`backend/smart_aac.py` lấy tối đa 256 câu AAC cục bộ trong 30 ngày khi có đăng nhập và đồng ý lưu lịch sử. Gợi ý ưu tiên đuôi câu dài hơn trong các mẫu từ 1 đến 3 thẻ; lượt gần đây có trọng số cao hơn trong cùng nhóm. Trình duyệt có bộ gợi ý theo luật khi thiếu dữ liệu. Mô hình MobileNet V2 và nhóm nhãn Việt–Anh được đóng gói cùng web/APK. Phân loại ảnh chạy trên CPU của trình duyệt khi phụ huynh yêu cầu. [Nguồn MobileNet](https://www.tensorflow.org/js/models)

## 3. Đặc tả Yêu cầu & Use Case (FR · NFR · BR · UC)

### 3.1 Sơ đồ Use Case tổng thể (3 tác nhân)

```mermaid
flowchart LR
    TRE(["Tre em"])
    PHAPP(["Phu huynh (App)"])
    PHWEB(["Phu huynh (Web tu xa)"])
    SYS_TTS(["Dich vu Giong noi / STT"])
    SYS_CLOUD(["Supabase Auth và đồng bộ"])

    subgraph EVE["He thong EVE"]
        UC01["UC-01 Giao tiep bang AAC"]
        UC02["UC-02 Luyen noi theo mau"]
        UC03["UC-03 Tap tinh huong"]
        UC04["UC-04 Xem & danh dau lich"]
        UC05["UC-05 Thiet lap ho so & PIN"]
        UC06["UC-06 Mo & khoa goc phu huynh"]
        UC07["UC-07 Quan ly the AAC ca nhan"]
        UC08["UC-08 Dieu chinh cai dat giao tiep"]
        UC09["UC-09 Xem thong ke 7 ngay"]
        UC10["UC-10 Sap xep lich hang ngay"]
        UC11["UC-11 Ket noi & dong bo tai khoan"]
        UC12["UC-12 Quan ly quyen rieng tu & AI"]
        UC13["UC-13 Ngat ket noi tai khoan"]
        UC14["UC-14 Xoa lich su / Dat lai EVE"]
        UC15["UC-15 Tro chuyen AI (Giong & Chu)"]
        UC16["UC-16 Quan tri & theo doi tu xa qua Web"]
        UC17["UC-17 Ke hoach on tu"]
        UC18["UC-18 On tu ngat quang"]
        UC19["UC-19 Thong ke theo the"]
        UC20["UC-20 Goi y the AAC"]
        UC21["UC-21 Soan va mo tinh huong"]
        UC22["UC-22 Goi y nhan tu anh"]
        UC23["UC-23 Nhan xet hoat dong"]
        UC25["UC-25 Truy xuất tri thức"]
        UC26["UC-26 Xác nhận lời nhận dạng và mở AAC"]
        UC28["UC-28 Tạo kế hoạch tuần"]
        UC29["UC-29 Chỉnh sửa và duyệt kế hoạch"]
        UC30["UC-30 Xem và quản lý lịch nhiều bước"]
        UC31["UC-31 So sánh hoạt động sử dụng"]
        UC32["UC-32 Xuất báo cáo CSV"]
        UC33["UC-33 Sao chép mẫu tình huống"]
    end
    subgraph RESEARCH["Nghiên cứu AI"]
        UC24["UC-24 Custom Vision"]
        UC27["UC-27 Thử thuật toán AAC"]
    end
    QA["Người kiểm thử"] --- UC24
    QA --- UC27

    TRE --- UC01
    TRE --- UC02
    TRE --- UC03
    TRE --- UC04
    TRE --- UC15
    TRE --- UC17
    TRE --- UC18
    TRE --- UC20
    TRE --- UC25
    TRE --- UC26
    TRE --- UC30

    PHAPP --- UC05
    PHAPP --- UC06
    PHAPP --- UC07
    PHAPP --- UC08
    PHAPP --- UC09
    PHAPP --- UC10
    PHAPP --- UC11
    PHAPP --- UC12
    PHAPP --- UC13
    PHAPP --- UC14
    PHAPP --- UC17
    PHAPP --- UC19
    PHAPP --- UC21
    PHAPP --- UC22
    PHAPP --- UC23
    PHAPP --- UC28
    PHAPP --- UC29
    PHAPP --- UC30
    PHAPP --- UC31
    PHAPP --- UC32
    PHAPP --- UC33

    PHWEB --- UC16

    UC01 --- SYS_TTS
    UC02 --- SYS_TTS
    UC15 --- SYS_TTS
    UC11 --- SYS_CLOUD
    UC16 --- SYS_CLOUD
```

### 3.2 Bảng đặc tả Use Case & Yêu cầu chức năng (FR / UC)

| Mã | Tên chức năng | Tác nhân | Luồng & Quy tắc chính | Trạng thái |
|---|---|---|---|---|
| **FR-01 / UC-01** | Giao tiếp bằng bảng AAC | Trẻ | 50 thẻ Việt–Anh (5 chủ đề), ghép tối đa 5 thẻ, đọc khi chạm (tùy chọn), bỏ thẻ cuối, xóa câu, phát cả câu bằng clip đóng gói hoặc Piper/TTS. Dùng được khi chưa đăng nhập. | Đã hoàn thành |
| **FR-02 / UC-02** | Luyện nói theo mẫu | Trẻ | Chọn thẻ mẫu, nghe phát âm, thu tối đa 8 giây (WAV 16 kHz mono), chuẩn hóa NFC giữ dấu thanh, phản hồi trung tính (`matched` / `other` / `unavailable`). Không chấm điểm phát âm. | Đã hoàn thành |
| **FR-03 / UC-03** | Tập hội thoại theo tình huống | Trẻ | Ba kịch bản (`breakfast`, `playtime`, `feelings`). Chọn thẻ trả lời và đi theo nhánh mặc định soạn sẵn. Ghi một lượt khi hoàn tất nếu đã bật lưu lịch sử. | Có trong mã |
| **FR-04 / UC-04** | Xem & đánh dấu lịch trực quan | Trẻ | Xem danh sách hoạt động theo thứ tự, chạm để đánh dấu Đã xong / hoàn tác theo `local_day`; đồng bộ qua `eve_device_marks`. | Đã hoàn thành |
| **FR-05 / UC-05** | Thiết lập hồ sơ thiết bị | Phụ huynh | Khởi tạo hồ sơ chính với biệt danh tối đa 30 ký tự và PIN 6 số. PIN dùng chung đồng bộ qua `eve_parent_pins` nếu dùng tài khoản Supabase. | Đã hoàn thành |
| **FR-06 / UC-06** | Mở & khóa góc phụ huynh | Phụ huynh | Nhập PIN 6 số để lấy token phiên phụ huynh (`X-Eve-Parent`). Sai 5 lần khóa 30s; tự khóa sau 5 phút không thao tác hoặc khi ẩn/chuyển nền trang. | Đã hoàn thành |
| **FR-07 / UC-07** | Quản lý thẻ AAC cá nhân | Phụ huynh | Thêm/sửa/ẩn/hiện thẻ; ảnh được cắt vuông ≤ 384×384 px và mã hóa lại JPEG (loại metadata); tiếng Việt bắt buộc, tiếng Anh tùy chọn. | Đã hoàn thành |
| **FR-08 / UC-08** | Điều chỉnh trải nghiệm giao tiếp | Phụ huynh | Đổi ngôn ngữ (`vi` / `en`), lưới 2 hoặc 3 cột, tốc độ giọng `0.8×` / `1×`, bật/tắt đọc khi chạm, bật/tắt hiện bản dịch, nghe thử. | Đã hoàn thành |
| **FR-09 / UC-09** | Xem thống kê sử dụng | Phụ huynh | Xem bảng lượt `aac`, `practice`, `scenario` theo **Hôm nay** hoặc **7 ngày lịch** (lọc theo ngày địa phương, chống trùng bằng UUID). | Đã hoàn thành |
| **FR-10 / UC-10** | Sắp lịch hoạt động hằng ngày | Phụ huynh | Thêm/sửa/ẩn/hiện và sắp xếp Lên/Xuống hoạt động; gắn thẻ minh họa (nếu thẻ bị ẩn, dùng biểu tượng mặc định). | Đã hoàn thành |
| **FR-11 / UC-11** | Kết nối tài khoản & Đồng bộ | Phụ huynh | Đăng nhập Supabase Auth gắn đồng thời phiên vào `identity` và `workspace.account`; kích hoạt `POST /api/v2/sync` 2 chiều tự động và thủ công. | Đã hoàn thành |
| **FR-12 / UC-12** | Quản lý quyền riêng tư & AI | Phụ huynh | Mỗi thiết bị có lựa chọn riêng cho lịch sử sử dụng, lưu hội thoại, đồng bộ hồ sơ và đồng bộ hội thoại. AI trực tuyến của trẻ tắt ở backend. | Đã hoàn thành |
| **FR-13 / UC-13** | Ngắt kết nối tài khoản | Phụ huynh | Gỡ phiên Supabase khỏi thiết bị (`account/logout` hoặc `parent/disconnect`), vô hiệu AI trực tuyến nhưng giữ nguyên hồ sơ, thẻ và lịch offline. | Đã hoàn thành |
| **FR-14 / UC-14** | Xóa lịch sử / Đặt lại EVE | Phụ huynh | Yêu cầu nhập lại PIN xác nhận; cho chọn xóa riêng lịch sử (đánh dấu tombstone đồng bộ) hoặc đặt lại toàn bộ thiết bị về AAC mẫu. | Đã hoàn thành |
| **FR-15 / UC-15** | Hội thoại bằng chữ hoặc giọng nói | Trẻ | AI Router, Knowledge Engine và Offline Companion xử lý Việt–Anh. Lời nhận dạng ở dạng nháp để nghe, sửa, nói lại, bỏ, chuyển AAC hoặc xác nhận gửi. | Đã chạy STT/TTS với WAV tổng hợp. Chờ nghiệm thu micro và khả năng hiểu giọng trên máy thật. |
| **FR-16 / UC-16** | Quản trị từ xa qua Web phụ huynh | Phụ huynh | Cổng `/?parent=cloud` xem thống kê tổng, quản lý bộ thẻ, lịch, cài đặt và xem hội thoại đã đồng bộ. | Có trong mã; chờ nghiệm thu production |
| **FR-17 / UC-17** | Kế hoạch ôn từ | Trẻ, phụ huynh | Gợi ý tối đa 5 thẻ theo ngày và ngôn ngữ. Ưu tiên thẻ đến hạn rồi đến thẻ chưa ôn có tần suất hoạt động gần đây cao hơn. | Đã kiểm thử web cục bộ |
| **FR-18 / UC-18** | Ôn từ ngắt quãng | Trẻ | Bấm **Ôn lại** hoặc **Con nhớ rồi** sau khi xem thẻ. Lưu lượt nếu phụ huynh bật lịch sử. Bộ ôn thử chỉ tính trong phiên. | Đã kiểm thử web cục bộ |
| **FR-19 / UC-19** | Thống kê theo thẻ | Phụ huynh | Góc phụ huynh có PIN hiển thị lần xuất hiện trong AAC, lượt luyện nói, lượt ôn và kế hoạch hôm nay. | Đã kiểm thử web cục bộ |
| **FR-20 / UC-20** | Smart AAC | Trẻ | Chạm một trong tối đa 3 gợi ý để nối câu. Thứ tự bảng thẻ chính giữ nguyên. | Đã kiểm thử web cục bộ |
| **FR-21 / UC-21** | Soạn và mở tình huống | Phụ huynh, trẻ | Phụ huynh vào bằng PIN, soạn nhánh, lưu nháp và mở cho trẻ. Trẻ thấy bản đã mở khi đủ thẻ và nhãn phù hợp. | Đã kiểm thử web cục bộ |
| **FR-22 / UC-22** | Smart Card | Phụ huynh | Phân loại ảnh trong trình duyệt khi yêu cầu; duyệt nhãn gợi ý trước khi lưu thẻ. | Đã kiểm thử web cục bộ |
| **FR-23 / UC-23** | Nhận xét hoạt động | Phụ huynh | So sánh số ngày có lượt ghi nhận trong hai tuần và nêu thẻ AAC dùng nhiều. | Đã kiểm thử web cục bộ |
| **FR-24 / UC-24** | Phân loại ảnh với EVE Custom Vision | Nghiên cứu | Huấn luyện đầu 16 lớp trên embedding MobileNet V2, so sánh với Smart Card hiện có, từ chối dưới ngưỡng. | Đã huấn luyện và export trên PC; chưa thay Smart Card trong app. |
| **FR-25 / UC-25** | Truy xuất tri thức ngoại tuyến | Trẻ | Tìm câu hỏi Việt–Anh trong danh mục đã duyệt nội bộ. Giữ luật phản hồi an toàn, truy vết theo ID, ý định và nguồn. | Đã tích hợp. |
| **FR-26 / UC-26** | Xác nhận lời nhận dạng | Trẻ | Bản chép lời ở dạng bản nháp cho đến khi trẻ bấm Gửi. Có thể nghe câu sẽ gửi, nghe bản thu, sửa hoặc bỏ. | Đã tích hợp. |
| **FR-27 / UC-27** | Tùy chọn thuật toán AAC nâng cao | Nghiên cứu | So sánh kết hợp ngữ cảnh trên tập validation và test tách theo thời gian. | Đã thử thuật toán; tùy chọn qua PIN thuộc phạm vi tương lai. |
| **FR-28 / UC-28** | Tạo kế hoạch học theo tuần | Phụ huynh | Gợi ý bảy ngày theo mục tiêu, từ đến hạn và lượt dùng thẻ đã cho phép lưu. | Đã tích hợp. |
| **FR-29 / UC-29** | Chỉnh sửa và duyệt kế hoạch | Phụ huynh | Lưu bản nháp, duyệt hoặc ngừng áp dụng. Trẻ chỉ thấy bản đã duyệt của ngày và ngôn ngữ hiện tại. | Đã tích hợp. |
| **FR-30 / UC-30** | Lịch trực quan nhiều bước | Phụ huynh, trẻ | Phụ huynh đặt thứ tự và thẻ minh họa. Trẻ tiến, lùi hoặc dừng bất cứ lúc nào. | Đã tích hợp. |
| **FR-31 / UC-31** | Thống kê xu hướng | Phụ huynh | So sánh số câu AAC, số thẻ khác nhau và lượt ôn của hai khoảng bảy ngày. | Đã tích hợp tại thiết bị. |
| **FR-32 / UC-32** | Xuất tiến độ | Phụ huynh | Tạo CSV theo khoảng đã chọn từ dữ liệu sử dụng, cho phụ huynh chọn nơi lưu trên Android. | Đã tích hợp. |
| **FR-33 / UC-33** | Thư viện tình huống Việt–Anh | Phụ huynh | Sao chép mẫu vào trình soạn, lưu nháp và duyệt mở cho trẻ. | Có bốn mẫu. |
| **FR-34** | Realtime của Web phụ huynh | Phụ huynh | Nhận tín hiệu theo chủ tài khoản và nạp lại hồ sơ, lịch và tiến độ qua RLS. Tải định kỳ khi socket gián đoạn. | Đã tích hợp, có kiểm thử RLS cục bộ. |
| **FR-35** | Ảnh thẻ riêng tư | Phụ huynh | Lưu JPEG trong Storage theo chủ và SHA-256. Web dùng URL ký ngắn hạn. Android tải về SQLite để xem ngoại tuyến. | Đã tích hợp, có kiểm thử đồng bộ giả lập. |
| **FR-36** | Điều phối pilot | Quản trị demo | Cấp hoặc rút quyền pilot từng tài khoản và chạy nghiệm thu bằng dữ liệu tổng hợp. | Có danh sách phía máy chủ và kịch bản nghiệm thu. |
| **FR-37** | Đa hồ sơ | Phụ huynh | Tạo, chuyển, đổi tên và xác nhận xóa từng hồ sơ. Mỗi hồ sơ có kho dữ liệu riêng. | Đã tích hợp và kiểm thử API cục bộ. |
| **FR-38** | Cấp quyền chuyên gia theo hồ sơ | Phụ huynh | Cấp và thu hồi quyền xem thống kê tổng hợp theo ngày bằng mã tài khoản chuyên gia. | Đã tích hợp và kiểm thử RLS. |
| **FR-39** | Đề xuất và chấp thuận | Chuyên gia, phụ huynh | Chuyên gia gửi đề xuất kế hoạch hoặc tình huống. Phụ huynh quyết định và dùng nội dung đã chấp thuận khi soạn bản nháp. | Đã tích hợp qua Web và Góc phụ huynh. |
| **FR-40** | PWA AAC | Trẻ | Cài bảng AAC khách. Bộ thẻ mặc định và clip Việt–Anh có thể chạy từ bộ nhớ đệm sau lần tải đầu. | Có manifest và service worker. |

### 3.3 Yêu cầu Phi chức năng (NFR) & Quy tắc nghiệp vụ (BR)

- **NFR-01 (Ngoại tuyến):** Kiểm thử cài sạch ở chế độ máy bay với AAC, clip WAV, nhập chữ và tình huống. Các chức năng dùng tài khoản Supabase cần kết nối.
- **NFR-02 (phản hồi AAC).** Mục tiêu p95 ≤ 100 ms từ chạm đến khung hình cập nhật trên ARM64 RAM 4 GB. Đo lần chạm đầu sau khi mở bảng và ít nhất 100 lượt sau khi bảng đã tải. Ghi phiên bản, SHA-256, thiết bị, cấu hình, chế độ mạng và số mẫu.
- **NFR-03 (âm thanh và hội thoại).** Mục tiêu p95 ≤ 500 ms từ chạm đến khi clip AAC bắt đầu, tách lần đầu và các lần sau. Đo riêng thời gian STT và TTS từ khi gửi yêu cầu đến khi nhận kết quả. So sánh WER/CER trên cùng WAV và đo thời gian toàn luồng với micro thật trước khi đặt ngưỡng hội thoại.

- **NFR-04 (Tiếp cận & Cảm giác - WCAG 2.2):** Vùng chạm màn trẻ tối thiểu `64×64 px`, màn phụ huynh `48×48 px`; không có cuộn ngang ở 360 / 430 / 800 px; không có nhạc nền, rung thưởng hay hiệu ứng nhấp nháy gây quá tải giác quan.
- **NFR-05 (Bảo mật truy cập):** Route quản trị kiểm tra `X-Eve-Parent` token (`sha256` hash + `gate_until`); PIN băm PBKDF2 / bcrypt có salt; khóa tạm 30s; Supabase RLS cô lập dữ liệu theo `owner_id = auth.uid()`.
- **NFR-06 (Tối thiểu hóa dữ liệu):** Luyện nói chỉ giữ audio/transcript trong RAM để so sánh; hội thoại chỉ lưu & đồng bộ khi phụ huynh bật; lọc từ khóa nguy hiểm (`SAFEGUARD`) ở lớp đầu tiên.
- **NFR-07 (Toàn vẹn dữ liệu):** Lượt sử dụng chống ghi trùng bằng UUID. Lượt ôn dùng khóa hồ sơ, ngôn ngữ, thẻ và ngày. Đồng bộ dùng `updated_at` và trigger `eve_workspace_revision()` để từ chối bản ghi cũ.
- **NFR-08 (Tương thích phần cứng phổ thông):** APK thiết kế hướng tới Android API 31+ (`minSdk 31`, `targetSdk 35`, `arm64-v8a` & `x86_64`), hướng đến máy **4 GB RAM / 64 GB bộ nhớ** và còn chờ đo trên thiết bị thật.
- **NFR-09 (Vòng đời Micro & Audio):** Chỉ 1 luồng âm thanh tại một thời điểm; tự động hủy thu âm/phát tiếng khi `visibilitychange` (ẩn tab/app) hoặc `eve-pause` và loại bỏ callback trễ.
- **NFR-10 (Tái lập).** Ghi checksum APK, manifest, trọng số Vision và phiên bản kho tri thức. Tách nguồn ảnh, ngày AAC và tập validation.
- **NFR-11 (Truy vết tri thức).** Mỗi mục có ID, chủ đề, ý định, nguồn và trạng thái duyệt. Index chỉ dùng mục đã duyệt.
- **NFR-12 (Giải thích gợi ý).** Kế hoạch nháp cho biết thẻ được chọn theo mục tiêu, lịch ôn hoặc lượt đã dùng.
- **NFR-13 (Quyền lựa chọn).** Trẻ có thể dừng hoặc bỏ qua hoạt động và luôn dùng được bảng AAC đầy đủ.

---

## 4. Thiết kế Giao diện & Trải nghiệm (UI / UX)

### 4.1 Hệ thống Bảng màu chuẩn (Giữ nguyên trong `frontend/src/device.css`)

| Biến CSS / Vai trò | Mã màu | Công dụng |
|---|---|---|
| `--eve-canvas` | `#f3f8fc` | Nền tổng thể dịu mắt, kết hợp radial gradient `#e9f5ff` |
| `--eve-surface` | `#ffffff` | Nền panel, dialog, bong bóng EVE |
| `--eve-header` | `#fcfeff` | Thanh tiêu đề trên cùng |
| `--eve-text` | `#24394c` | Chữ chính độ tương phản cao trên nền sáng |
| `--eve-muted` | `#496476` | Chữ phụ, nhãn vai trò, nút bị vô hiệu |
| `--eve-border` / `--eve-divider` | `#859fac` / `#d8e6ee` | Viền điều khiển và đường phân tách nhẹ |
| `--eve-selected` / `--eve-focus` | `#d9edff` / `#235d92` | Trạng thái đang chọn, vòng focus bàn phím (`3px solid`) và bong bóng của bé |
| `.v2-primary` | `#c4e4ff` (viền `#609ac6`, chữ `#173f66`) | Nút hành động chính |
| `.v2-sentence .v2-primary` | `#a9e6ba` (viền `#559269`, chữ `#173f2a`) | Nút **Phát cả câu** trên thanh câu AAC |
| `--eve-vanilla` (`.word-noun`) | `#fff0bf` | Thẻ Danh từ & nhãn tên bé |
| `--eve-mint` (`.word-verb`) | `#d6f1df` | Thẻ Động từ |
| `--eve-blue` (`.word-feeling`) | `#d9f1fb` | Thẻ Cảm xúc & vùng sân khấu giọng nói |
| `--eve-lavender` (`.word-pronoun`) | `#eee3fb` | Thẻ Đại từ |

### 4.2 Nguyên tắc UX chuyên biệt cho trẻ tự kỷ
1. **Nhất quán & Dự đoán được:** Thanh điều hướng 5 tab cố định khi đã đăng nhập (`Bảng giao tiếp`, `Nói chuyện`, `Luyện nói`, `Tình huống`, `Lịch hôm nay`). Khách chưa đăng nhập chỉ mở duy nhất **Bảng giao tiếp**.
2. **Thao tác an toàn:** Không tự động chấm điểm hay báo sai gay gắt; nút chính kích thước lớn (`>= 64px`); phản hồi trung tính khuyến khích trẻ.
3. **Đa phương thức (Multimodal):** Mọi thẻ AAC đều đi kèm **hình ảnh** (`frontend/public/cards/*.jpg` hoặc ảnh chụp thật), **chữ** (tùy chọn song ngữ) và **âm thanh**; hộp thoại AI `VoiceChat` cho phép cả **nói** lẫn **nhập văn bản**.
4. **Ranh giới trẻ – phụ huynh rõ ràng:** Mọi thay đổi dữ liệu/cấu hình của phụ huynh trên thiết bị đều đi qua `Gate` (PIN 6 số) và có nút **Về chế độ trẻ** khóa ngay lập tức.

### 4.3 Sơ đồ điều hướng màn hình

```mermaid
flowchart TD
    ROOT["Khoi dong Web / APK"] --> ENTRY{"URL Query?"}
    ENTRY -->|"Mac dinh"| CHILD["DeviceApp - Che do Tre"]
    ENTRY -->|"?parent=cloud"| WEBP["CloudParent - Web Phu huynh"]
    ENTRY -->|"?version=1"| LEGACY["App - Phien ban V1"]

    CHILD -->|"Chua dang nhap"| AAC_GUEST["Chi hien U01 Bang AAC"]
    CHILD -->|"Da dang nhap"| TABS["5 Man hinh cua Tre: AAC / VoiceChat / Luyen noi / Tinh huong / Lich"]

    CHILD -->|"Bam Dang nhap"| AUTH["AuthScreen - Dang nhap / Dang ky"]
    AUTH -->|"Dang nhap thanh cong -> reload()"| TABS

    CHILD -->|"Bam Goc phu huynh"| CHECKPIN["Kiem tra parentPinStatus() + device.state()"]
    CHECKPIN -->|"Chua co ho so / Chua dat PIN"| SETUP["Gate Mode: setup (Thiet lap PIN)"]
    CHECKPIN -->|"Da co ho so & PIN"| UNLOCK["Gate Mode: unlock (Mo khoa PIN)"]
    SETUP -->|"Thanh cong"| PARENT["DeviceParent - Goc Phu huynh"]
    UNLOCK -->|"PIN dung"| PARENT

    PARENT --> P_TABS["Tiến độ · Kế hoạch tuần · Thẻ của bé · Quản lý lịch · Cài đặt · Hồ sơ tài khoản · Quyền riêng tư · Hội thoại"]
    PARENT --> SCENARIO_STUDIO["Soạn tình huống"]
    SCENARIO_STUDIO --> SCENARIO_DRAFT["Lưu bản nháp"]
    SCENARIO_DRAFT --> SCENARIO_PUBLISH["Mở cho trẻ"]
    P_TABS -->|"Ve che do tre / Het 5 phut / An tab"| CHILD

    WEBP -->|"Dang nhap Supabase"| W_TABS["5 Tab Tu xa: Tien do / The / Lich / Cai dat / Hoi thoai"]
```

---

### 4.4 Hàng gợi ý AAC và công cụ phụ huynh

Hàng **EVE gợi ý** nằm dưới phần ghép câu và trước bộ lọc chủ đề. Trẻ chạm gợi ý như chạm thẻ thường; hàng ẩn khi câu đủ 5 thẻ. **Soạn tình huống** nằm trong Góc phụ huynh; lưu nháp và mở cho trẻ là hai thao tác riêng. **Gợi ý nhãn từ ảnh** nằm trong biểu mẫu thẻ. **Nhận xét hoạt động** nằm trong Tiến độ.

## 5. Thiết kế Lớp & Thành phần (Class & Component Design)

### 5.1 Kiến trúc thành phần Backend (`backend/` & `model/`)

```mermaid
classDiagram
    class EveServer {
        +ScenarioAccount identity
        +Workspace workspace
        +bool allow_lan
    }
    class EveHandler {
        +Database database
        +do_GET()
        +do_POST()
        +do_PATCH()
        +do_DELETE()
        -_workspace()
        -_device_speech()
    }
    class Database {
        +Path path
        +connect()
        +authenticate()
        +create_user()
        +create_session()
    }
    class Workspace {
        +Database database
        +ScenarioAccount account
        +DeviceChat chat
        +Lock sync_lock
        +authorize_parent(pin, name)
        +dispatch(method, path, query, body, token)
        +sync()
    }
    class ParentPlanner {
        +suggest(connection, cards, locale, day, history)
        +read(connection, day, locale)
        +today(connection, day, cards)
    }
    class KnowledgeEngine {
        +retrieve(text, locale)
    }
    class DeviceChat {
        +Database database
        +ScenarioAccount account
        +turn(body)
        +parent_state(connection, query)
        +settings(connection, body)
        +edit_memory(connection, body)
        +sync()
    }
    class ScenarioAccount {
        +str url
        +str key
        +Session session
        +login(email, password)
        +register(email, password, name, child_name)
        +parent_pin_status(session)
        +authorize_parent_pin(pin, confirmation, session)
        +data(method, path, body, session)
    }
    class WorkspaceSync {
        +synchronize(workspace)
        -_push_workspace()
        -_pull_workspace()
        -_push_events()
        -_pull_events()
        -_push_marks()
        -_pull_marks()
    }
    class Companion {
        +reply(text, locale, history, memories)
        +preference_from(text)
    }
    class OfflineCompanion {
        +offline_reply(text, locale, history, memories, preference_fn)
    }
    class AdaptiveLearning {
        +plan(connection, cards, locale, day, personalized)
        +record_review(connection, card_id, locale, day, rating)
        +card_usage(connection, day)
    }
    class SmartAAC {
        +suggestions(connection, day, prefix, visible)
    }

    EveServer --> EveHandler
    EveServer --> Database
    EveServer --> Workspace
    EveServer --> ScenarioAccount
    Workspace --> DeviceChat
    Workspace --> ParentPlanner
    Workspace --> ScenarioAccount
    Workspace ..> WorkspaceSync : calls
    Workspace ..> AdaptiveLearning : kế hoạch và thống kê
    Workspace ..> SmartAAC : gợi ý thẻ
    DeviceChat ..> Companion : calls
    Companion ..> OfflineCompanion : xử lý theo luật
    OfflineCompanion ..> KnowledgeEngine : truy xuất mục đã duyệt
```

### 5.2 Kiến trúc thành phần Frontend (`frontend/src/`)

```mermaid
classDiagram
    class DeviceApp {
        +DeviceState state
        +Account account
        +GateMode gateMode
        +string token
        +VoiceSession voiceSession
        +reload()
        +handleLogin(user)
        +handleLogout()
        +closeParent()
    }
    class Gate {
        +GateMode mode
        +bool shared
        +bool needsProfile
        +submit()
    }
    class Board {
        +Card[] cards
        +Card[] sentence
        +select(card)
        +erase(all)
    }
    class VoiceChat {
        +VoiceSession session
        +string draft
        +start()
        +finish()
        +submitText()
        +sendTurn()
    }
    class Practice {
        +number index
        +Outcome outcome
        +record()
    }
    class Scenarios {
        +selectOption(option)
    }
    class VocabularyReview
    class ScenarioStudio
    class CardVision
    class Today {
        +Activity[] items
        +onMark(item)
    }
    class DeviceParent {
        +Section section
        +ParentState state
        +syncNow()
        +save(path, body)
    }
    class ChatHistory {
        +ChatHistory snapshot
        +patch(update)
    }
    class CloudParent {
        +CloudTab tab
        +CloudWorkspace workspace
        +loadAll()
        +saveWorkspace()
    }
    class DeviceAudio {
        +play(parts, language, rate)
        +playRecording(blob)
        +stop()
    }

    DeviceApp --> Gate
    DeviceApp --> Board
    DeviceApp --> VoiceChat
    DeviceApp --> Practice
    DeviceApp --> Scenarios
    DeviceApp --> Today
    DeviceApp --> DeviceParent
    DeviceApp --> DeviceAudio
    DeviceParent --> ChatHistory
    DeviceApp --> VocabularyReview
    DeviceParent --> ScenarioStudio
    DeviceParent ..> CardVision : gợi ý ảnh
    CloudParent --> DeviceAudio
```

---

## 6. Thiết kế Cơ sở dữ liệu (SQLite & Supabase PostgreSQL)

### 6.1 ERD Cơ sở dữ liệu cục bộ trên thiết bị (`SQLite`)

```mermaid
erDiagram
    device_profile {
        TEXT workspace_sync_owner
        TEXT scenarios
        INTEGER id PK
        TEXT name
        BLOB salt
        BLOB verifier
        INTEGER failures
        INTEGER locked_until
        TEXT gate_hash
        INTEGER gate_until
        TEXT settings
        TEXT cards
        TEXT schedule
        INTEGER history
        INTEGER ai
        INTEGER account_revision
        TEXT updated_at
        INTEGER sync_dirty
    }
    device_marks {
        INTEGER profile_id PK
        TEXT item_id PK
        TEXT local_day PK
        INTEGER done
        TEXT updated_at
        INTEGER dirty
    }
    device_events {
        TEXT card_ids
        TEXT id PK
        INTEGER profile_id FK
        TEXT kind
        TEXT outcome
        TEXT local_day
        INTEGER created_at
        INTEGER dirty
    }
    device_history_deletions {
        TEXT owner_id PK
        INTEGER through
        INTEGER dirty
    }
    device_week_plans {
        INTEGER profile_id PK, FK
        TEXT week PK
        TEXT locale PK
        TEXT draft
        TEXT approved
        INTEGER revision
    }
    device_card_reviews {
        INTEGER profile_id PK, FK
        TEXT locale PK
        TEXT card_id PK
        TEXT local_day PK
        TEXT rating
        INTEGER interval_days
        TEXT due_day
    }
    companion_settings {
        INTEGER profile_id PK
        INTEGER save_history
        INTEGER cloud_sync
        INTEGER online_ai
        TEXT linked_owner
    }
    companion_turns {
        TEXT id PK
        INTEGER profile_id FK
        TEXT session_id
        TEXT created_at
        TEXT changed_at
        TEXT locale
        TEXT child
        TEXT eve
        TEXT provider
        BLOB audio
        INTEGER deleted
        INTEGER dirty
    }
    companion_memories {
        TEXT id PK
        INTEGER profile_id FK
        TEXT fact
        TEXT changed_at
        INTEGER deleted
        INTEGER dirty
    }
    companion_sync_cursors {
        INTEGER profile_id PK
        TEXT collection PK
        TEXT stamp
        TEXT last_id
    }

    device_profile ||--o{ device_marks : has
    device_profile ||--o{ device_events : records
    device_profile ||--o{ device_card_reviews : schedules
    device_profile ||--o{ device_week_plans : approves
    device_profile ||--o| companion_settings : configures
    device_profile ||--o{ companion_turns : stores
    device_profile ||--o{ companion_memories : remembers
    device_profile ||--o{ companion_sync_cursors : tracks
```

Bảng SQLite `device_card_reviews` tham chiếu `device_profile`. Khóa chính gồm `profile_id, locale, card_id, local_day`. Dữ liệu lưu thêm `rating`, `interval_days` và `due_day`. Backend tạo bảng khi khởi động bằng cơ sở dữ liệu cũ. Thông tin từng thẻ và lịch ôn giữ trên backend ghi nhận, kể cả khi bật đồng bộ hồ sơ.

`device_profile.scenarios` chứa danh sách JSON với tiêu đề, câu hỏi, hai lựa chọn, lời đáp và thẻ kết thúc. Backend tự thêm cột khi nâng cấp. Bản nháp và trạng thái mở cho trẻ được lưu trên backend đang dùng. Supabase vẫn đồng bộ bộ thẻ đã lưu và thống kê tổng theo quyền hiện hành.

`device_history_deletions` lưu mốc xóa và cờ chờ gửi theo `owner_id`. SQLite xóa lượt sử dụng và lịch ôn trong cùng giao dịch với việc ghi mốc. Khi đồng bộ trở lại, backend gửi mốc trước khi gửi lượt mới.

### 6.2 ERD Cơ sở dữ liệu Đám mây (`Supabase PostgreSQL` + RLS)

```mermaid
erDiagram
    auth_users {
        uuid id PK
        text email
    }
    eve_parent_pins {
        uuid owner_id PK
        text pin_hash
        integer failures
        timestamptz locked_until
    }
    eve_device_workspace {
        uuid owner_id PK
        text child_name
        jsonb settings
        jsonb cards
        jsonb schedule
        boolean history_enabled
        boolean ai_enabled
        text updated_at
        timestamptz server_updated
    }
    eve_device_history_deletions {
        UUID owner_id PK,FK
        BIGINT through
    }
    eve_device_events {
        uuid owner_id PK
        uuid id PK
        text kind
        text outcome
        text local_day
        bigint created_at
    }
    eve_device_marks {
        uuid owner_id PK
        text item_id PK
        text local_day PK
        boolean done
        text updated_at
        timestamptz server_updated
    }
    eve_chat_turns {
        uuid owner_id PK
        uuid id PK
        uuid session_id
        timestamptz created_at
        text changed_at
        timestamptz server_updated
        text locale
        text child
        text eve
        text provider
        text audio
        boolean has_audio
        boolean deleted
    }
    eve_chat_memories {
        uuid owner_id PK
        uuid id PK
        text fact
        text changed_at
        timestamptz server_updated
        boolean deleted
    }
    eve_scenario_requests {
        uuid subject
        timestamptz requested_at
    }

    auth_users ||--o| eve_parent_pins : owns
    auth_users ||--o| eve_device_workspace : owns
    auth_users ||--o| eve_device_history_deletions : clears
    auth_users ||--o{ eve_device_events : owns
    auth_users ||--o{ eve_device_marks : owns
    auth_users ||--o{ eve_chat_turns : owns
    auth_users ||--o{ eve_chat_memories : owns
    auth_users ||--o{ eve_scenario_requests : rate_limits
```

### 6.3 Chiến lược Đồng bộ & Bảo toàn dữ liệu

SQLite giữ `device_events.card_ids` với danh sách mã thẻ AAC theo thứ tự hoặc một mã thẻ luyện nói. Lượt cũ có danh sách rỗng. Supabase nhận thống kê theo lượt khi phụ huynh bật đồng bộ hồ sơ; chi tiết mã thẻ ở lại backend ghi nhận.
- **Workspace (`eve_device_workspace` & `eve_device_marks`):** Dùng cờ `dirty` / `sync_dirty` ở SQLite và trường `updated_at` (ISO-8601 UTC). Trigger `eve_workspace_revision()` trên PostgreSQL từ chối bản ghi cũ hơn (`new.updated_at < old.updated_at`).
- **Thống kê (`eve_device_events`):** Chèn bất biến theo khóa `(owner_id, id)` với `on_conflict` / `INSERT OR IGNORE`, đảm bảo không đếm trùng khi đồng bộ lại sau lỗi mạng.
- **Hội thoại (`eve_chat_turns` & `eve_chat_memories`):** Đồng bộ phân trang theo con trỏ `(server_updated, id)`, tải riêng trường `audio` (base64 WAV) theo từng lượt có `has_audio = true`, và dùng cờ `deleted = true` (tombstone) để phiên đã xóa không bị phục hồi ngược từ thiết bị khác.
- **Phân quyền (RLS).** Các bảng đồng bộ giới hạn theo `owner_id = auth.uid()`. Bảng `eve_parent_pins` và `eve_scenario_requests` khóa truy cập trực tiếp từ client. `eve_device_history_deletions` cho chủ tài khoản đọc mốc của mình. RPC `eve_clear_device_history` cập nhật mốc theo phiên đăng nhập, xóa thống kê cũ và chặn tải lại lượt phát sinh trước hoặc tại mốc. [Migration 3.5](../supabase/migrations/20261203000000_device_history_deletions.sql)

---

## 7. Sơ đồ Trình tự & Máy trạng thái (Sequence & State Diagrams)

### 7.1 Luồng Đăng nhập & Mở khóa Góc phụ huynh (đã sửa lỗi 409)

```mermaid
sequenceDiagram
    actor PH as Phu huynh
    participant UI as DeviceApp (React)
    participant API as EveHandler / Auth
    participant SB as Supabase PIN RPC
    participant DB as Workspace SQLite

    PH->>UI: Dang nhap tai khoan
    UI->>API: POST /api/auth/login
    API-->>UI: 200 OK + Cookie eve_session
    UI->>UI: handleLogin() -> goi reload()
    UI->>API: GET /api/v2/state?day=...
    API->>DB: Doc device_profile
    API-->>UI: { name: "Be Bo", settings, cards, schedule }

    PH->>UI: Bam nut Goc phu huynh
    UI->>API: Song song parentPinStatus() & device.state(today)
    API->>SB: RPC eve_parent_pin_status() (neu Supabase)
    API-->>UI: { shared, configured } & { name: "Be Bo" }
    UI->>UI: Xac dinh mode = unlock (khong mo nham setup)
    PH->>UI: Nhap PIN 6 so
    UI->>API: POST /api/auth/parent-pin (hoac /api/v2/unlock)
    API-->>UI: 200 OK { token }
    UI->>UI: Mo man hinh DeviceParent
```

### 7.2 Luồng hội thoại

```mermaid
sequenceDiagram
    actor Child as Trẻ
    participant UI as VoiceChat
    participant STT as Speech API
    participant Router as Backend AI Router
    participant Offline as Offline Companion
    alt Mic và STT khả dụng
        Child->>UI: Thu âm
        UI->>STT: Nhận dạng WAV
        STT-->>UI: Lời nhận dạng vào bản nháp
        Child->>UI: Nghe, sửa hoặc nói lại
    else Nhập chữ
        Child->>UI: Nhập câu
    end
    alt Bỏ bản nháp hoặc chuyển sang AAC
        Child->>UI: Hủy bản nháp
    else Xác nhận gửi
    Child->>UI: Gửi văn bản đã xác nhận
    UI->>Router: POST /api/v2/chat/turn
    alt Cần hỗ trợ
        Router-->>UI: Câu hướng dẫn cố định
    else Nội dung thông thường
        Router->>Offline: Truy xuất tri thức hoặc áp dụng luật
        Offline-->>Router: Lời đáp
        Router-->>UI: Văn bản trả lời
    end
    UI->>UI: Hiện bong bóng và đọc khi có TTS
    end
```

### 7.3 Luồng Đồng bộ từ xa 3 thiết bị (App 1 ↔ Supabase ↔ App 2 & Web)

```mermaid
sequenceDiagram
    participant A1 as App 1 (May tre)
    participant SB as Supabase PostgreSQL
    participant RT as Supabase Realtime
    participant ST as Supabase Storage
    participant A2 as App 2 (May phu huynh)
    participant WEB as Web Phu huynh (?parent=cloud)

    A1->>A1: Tre danh dau lich / phat sinh event / chat AI
    Note over A1,SB: Phụ huynh bật riêng đồng bộ hồ sơ và đồng bộ hội thoại
    A1->>SB: Backend gọi PostgREST cho dữ liệu được phép đồng bộ
    SB-->>A1: 200 OK (updated_at moi nhat)

    SB->>RT: Cập nhật số phiên bản của tài khoản pilot
    RT-->>WEB: Tín hiệu thay đổi cho chủ tài khoản
    WEB->>SB: GET eve_device_workspace, eve_device_events, eve_device_marks, eve_chat_turns
    SB-->>WEB: Tra ve tien do, dau lich, hoi thoai cua be
    WEB->>ST: Tải ảnh pilot trước khi lưu thẻ
    WEB->>SB: Ghi tham chiếu ảnh và phiên bản đã đọc
    SB-->>WEB: Luu thanh cong

    Note over A1,A2: Dong bo tu dong moi 30s hoac bam Dong bo tu xa
    A2->>SB: Backend tải thay đổi được phép xuống SQLite
    A1->>SB: Backend tải thẻ và cài đặt được phép xuống SQLite
    A1->>ST: Tải ảnh theo tham chiếu, xác minh SHA-256
    A1->>A1: Lưu JPEG cục bộ để xem khi ngoại tuyến
```

### 7.4 Máy trạng thái Luyện nói & Thu âm (`Practice` / `VoiceChat`)

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Opening : Bam Bat dau noi
    Opening --> Recording : Duoc cap quyen Micro
    Opening --> Idle : Tu choi quyen / Loi micro
    Recording --> Recognizing : Bam Gui / Dung / Het 8 giay
    Recording --> Cancelled : An tab / Roi man hinh / Huy
    Recognizing --> Feedback : Luyện nói theo mẫu
    Recognizing --> Draft : Bản chép lời hội thoại
    Draft --> Draft : Nghe hoặc sửa
    Draft --> Opening : Nói lại
    Draft --> Feedback : Xác nhận gửi
    Draft --> Cancelled : Bỏ bản thu hoặc chuyển AAC
    Recognizing --> Cancelled : An tab / Roi man hinh
    Feedback --> Idle : Hien ket qua / Thu lai / Mau tiep
    Cancelled --> Idle : Giai phong track micro & bo callback tre
```

---

### 7.5 Kế hoạch, lượt ôn và thống kê theo thẻ (UC-17–19)

```mermaid
sequenceDiagram
    actor Child as Trẻ
    actor Parent as Phụ huynh
    participant Review as VocabularyReview
    participant Progress as Tiến độ
    participant Workspace as Workspace
    participant Adaptive as Adaptive Learning
    Child->>Review: Mở Ôn từ hôm nay
    Review->>Workspace: GET /api/v2/learning
    Workspace->>Adaptive: Tìm tối đa 5 thẻ
    Workspace-->>Review: Kế hoạch theo ngày và ngôn ngữ
    opt Lưu lịch sử đã bật
        Child->>Review: Ôn lại hoặc Con nhớ rồi
        Review->>Workspace: POST /api/v2/learning/review
        Workspace->>Adaptive: Lưu lượt và tính ngày ôn tiếp theo
        Workspace-->>Review: Kế hoạch đã cập nhật
    end
    Parent->>Progress: Mở Góc phụ huynh bằng PIN
    Progress->>Workspace: GET /api/v2/parent/state
    Workspace-->>Progress: Lượt theo thẻ, ngày và hoạt động
    Progress->>Workspace: GET /api/v2/learning
    Workspace-->>Progress: Kế hoạch hôm nay
```

### 7.6 Gợi ý AAC, soạn tình huống, Smart Card và nhận xét (UC-20–23)

```mermaid
sequenceDiagram
    actor Child as Trẻ
    actor Parent as Phụ huynh
    participant UI as Web hoặc WebView
    participant API as Backend đang dùng và SQLite
    participant Vision as MobileNet V2 trong trình duyệt
    participant Cloud as Supabase
    Child->>UI: UC-20 Chạm thẻ trên bảng AAC
    opt Có phiên đăng nhập
        UI->>API: POST /api/v2/aac/suggestions
        API-->>UI: Tối đa ba thẻ gợi ý
    end
    UI-->>Child: Hiện hàng EVE gợi ý, có luật dự phòng
    Parent->>UI: UC-21 Góc phụ huynh → Soạn tình huống
    UI->>API: POST /api/v2/parent/scenario, lưu bản nháp
    Parent->>UI: Duyệt nội dung và Mở cho trẻ
    UI->>API: Cập nhật trạng thái mở trong SQLite
    Child->>UI: Chọn tình huống đã mở
    Parent->>UI: UC-22 Thẻ của bé → Thêm thẻ → Gợi ý nhãn từ ảnh
    UI->>Vision: Phân tích ảnh cục bộ
    Vision-->>UI: Gợi ý nhãn để duyệt hoặc sửa
    Parent->>UI: Lưu thẻ
    UI->>API: POST /api/v2/parent/card với ảnh đã duyệt
    opt Đã bật đồng bộ hồ sơ
        API->>Cloud: Đồng bộ thẻ và ảnh đã lưu
    end
    Parent->>UI: UC-23 Góc phụ huynh → Tiến độ
    UI->>API: GET /api/v2/parent/state với PIN token
    API-->>UI: Số liệu hoạt động
    UI-->>Parent: Hiện nhận xét theo luật
```

Khi chọn chế độ độc lập và chưa bật đồng bộ, bản nháp, tình huống đã mở và ảnh thẻ nằm trên máy. Kết nối máy chủ lưu các dữ liệu đó trong SQLite của laptop. Phân tích ảnh vẫn diễn ra trong trình duyệt hoặc WebView ở cả hai chế độ.

## 8. Chi tiết Kỹ thuật, Bảo mật, API & Kiểm thử (Technical Details)

### 8.1 Ngăn xếp công nghệ (Technology Stack)

| Lớp | Công nghệ sử dụng |
|---|---|
| **Frontend Web & WebView** | React `^19.0.0`, TypeScript `^5.7.0`, Vite `^8.0.5`, Tailwind CSS `^4.0.0`, `lucide-react`, `piper-phonemize` `1.5.5` (WASM) |
| **Backend API & Lưu trữ** | Python 3.12 (`http.server.ThreadingHTTPServer`, `sqlite3`, `urllib.request`, `hashlib`, `hmac`, `wave`) — không phụ thuộc framework web ngoài |
| **Android Wrapper** | Kotlin (`MainActivity.kt`), `android.webkit.WebView`, Chaquopy (`com.chaquo.python` chạy Python 3.12 trong app), Gradle 8.14.4, `compileSdk 36`, `minSdk 31`, `targetSdk 35` |
| **Nhận dạng & Tổng hợp giọng nói** | Android độc lập dùng Vosk 0.3.47 với model `vi-0.4` và `en-us-0.15`, Piper qua Sherpa-ONNX 1.13.8 với giọng `vi_VN-vais1000-medium` và `en_US-ljspeech-medium`. Zipformer VI INT8 chạy trên PC và có bản thử trên Android debug. Web Audio gửi WAV mono 16 kHz. |
| **Xử lý ảnh** | MobileNet V2 và TensorFlow.js chạy CPU trong trình duyệt/WebView, tải lúc phụ huynh yêu cầu gợi ý. Nhóm nhãn ánh xạ Việt–Anh. |
| **Tri thức và nghiên cứu AI** | Kho Việt–Anh trong JSON, khớp câu chuẩn hóa và TF-IDF giới hạn trong Python. Nhánh nghiên cứu Vision huấn luyện đầu softmax từ embedding MobileNet V2 và xuất trọng số TF.js Float32. |
| **AI và cloud** | AI Router và Offline Companion trên Python; Supabase Auth, PostgreSQL, RLS. llama.cpp và Qwen dùng riêng để đo trên PC. |

### 8.2 Danh mục API chính

| Nhóm API | Endpoint | Chức năng |
|---|---|---|
| **Auth & Tài khoản** | `GET /api/auth/session`, `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/logout`, `PATCH /api/profile`, `POST /api/auth/password`, `POST /api/auth/verify` | Quản lý phiên đăng nhập local hoặc Supabase Auth, cập nhật hồ sơ phụ huynh/trẻ, đổi mật khẩu. |
| **PIN dùng chung** | `GET /api/auth/parent-pin/status`, `POST /api/auth/parent-pin` | Kiểm tra & xác thực/khởi tạo PIN phụ huynh đồng bộ qua RPC `eve_parent_pin_status` & `eve_parent_pin_authorize`. |
| **Workspace Trẻ (V2)** | `GET /api/v2/state`, `GET /api/v2/gate`, `POST /api/v2/setup`, `POST /api/v2/unlock`, `POST /api/v2/event`, `POST /api/v2/mark`, `POST /api/v2/branch` | Trạng thái bảng AAC, mở khóa PIN cục bộ, ghi lượt sử dụng (UUID), đánh dấu lịch theo ngày, trả nhánh cục bộ mặc định cho client cũ. |
| **Quản trị Phụ huynh (V2)** | `GET /api/v2/parent/state`, `POST /api/v2/parent/settings`, `POST /api/v2/parent/card`, `POST /api/v2/parent/schedule`, `POST /api/v2/parent/privacy`, `POST /api/v2/parent/erase`, `POST /api/v2/parent/lock`, `POST /api/v2/parent/touch` | Yêu cầu header `X-Eve-Parent`; quản lý cài đặt, thẻ ảnh, lịch, quyền riêng tư, xóa dữ liệu, giữ/khóa phiên. |
| **Hội thoại và đồng bộ** | `POST /api/v2/chat/turn`, `GET /api/v2/chat/parent`, `POST /api/v2/chat/parent/settings`, `POST /api/v2/parent/workspace-sync`, `POST /api/v2/sync` | Hội thoại ngoại tuyến, lưu và đồng bộ theo lựa chọn phụ huynh. |
| **Giọng nói** | `GET /api/v2/speech/availability`, `POST /api/v2/speech/transcribe`, `POST /api/v2/speech/synthesize` | Kiểm tra STT theo ngôn ngữ, nhận dạng WAV 16 kHz và tổng hợp giọng động Việt–Anh bằng Piper trên Android độc lập. |
| **Smart AAC** | `POST /api/v2/aac/suggestions` | Dùng phiên đăng nhập, nhận `day, locale, prefix`; trả tối đa ba mã thẻ và bỏ qua lịch sử khi quyền lưu tắt. |
| **Scenario Studio** | `POST /api/v2/parent/scenario` | Dùng PIN để lưu nháp, mở, ẩn hoặc xóa. API trạng thái trẻ chỉ trả tình huống đã mở với các thẻ còn hiển thị. |
| **Endpoint Edge cũ** | `scenario-branch`, `voice-companion` | Mã 3.2 trả `410`. |

API ôn từ yêu cầu đăng nhập. `GET /api/v2/learning?day=YYYY-MM-DD&locale=vi|en` trả kế hoạch theo ngày và ngôn ngữ. `POST /api/v2/learning/review` nhận `day, locale, cardId, rating` và trả kế hoạch đã cập nhật. `GET /api/v2/parent/state` yêu cầu PIN và trả thêm `cardUsage` theo thẻ và ngày. Xóa lịch sử tại thiết bị xóa cả lượt ôn và hạn ôn.

### 8.3 Kiểm thử và giới hạn

#### Mốc 3.5 (lịch sử)

APK dùng đo AVD có SHA-256 `012ed9dbdc0c9eeb32fc2b02ef698cf90ccb55947345a9324a1d9b6b313d6b4b`. APK bàn giao 3.5 được build lại sau khi sửa câu xác nhận xóa lịch sử, có SHA-256 `b25b5c5e261795e3cf46b16f2b0f2215212f56cb189bfc56f63ecc0da58effdf`. [Nhật ký 3.5](version.md#eve--version-35)

| Hạng mục | Kết quả 3.5 | Phạm vi còn lại |
|---|---|---|
| APK và chế độ máy bay | APK debug 3.5 (`versionCode 4`), hai ABI. Đã cài trên AVD x86_64 API 34, RAM 4 GB và chạy độc lập trong chế độ máy bay. [Ảnh AVD](evidence/eve-35-aac-avd.png) | Máy thật ARM64 4 GB, cài sạch và nâng cấp với dữ liệu thật. |
| AAC và truy cập | 14 lượt chạm mô phỏng, p95 đến khung hình cập nhật 111,9 ms. Audio bắt đầu lần đầu 397,5 ms, p95 sau đó 14,4 ms. Ở viewport 412 CSS px, thẻ mẫu rộng × cao 184 × 121 tại 100% và 162 × 224 tại 200%, không tràn ngang. Tương phản chữ/nền từ màu CSS của bốn nhóm thẻ là 9,64:1–10,47:1, nút phát câu 8,26:1 và bộ lọc đang chọn 5,74:1. | Đo TalkBack, độ tương phản và cỡ chạm toàn bộ luồng trẻ, độ trễ máy thật. |
| STT/TTS và bộ nhớ | 4 câu qua Piper → WAV → Vosk. WER/CER của hai câu tiếng Việt lần lượt là 50%/40% và 25%/30,8%. Hai câu tiếng Anh đều 0%/0%. TTS 96,5–1.625,6 ms, STT 799,8–3.877,8 ms. Một lần đo tiến trình app sau phép thử cho PSS 395.971 KiB, RSS 541.864 KiB. [Kịch bản AVD](../scripts/check_android_offline.mjs) | Giọng qua micro, mức dễ hiểu của giọng đọc, lỗi nhận dạng theo người nói, RAM cực đại, CPU và pin trên ARM64. |
| Smart AAC | Tập giả lập 80 câu huấn luyện, 32 câu giữ lại theo thời gian, 78 tiền tố. Top-1 47/78, Top-3 61/78, tránh được 29/41 lần chuyển chủ đề nếu bộ lọc đang bật. p95 backend 1,95 ms. [Kịch bản](../scripts/benchmark_smart_aac.py) | Hiệu quả thao tác trong phiên thực tế và độ chính xác theo hồ sơ. |
| Smart Card | Chrome trên PC, 6 mẫu trong phạm vi và 6 ngoài phạm vi. Gán đúng 3/6 trong phạm vi, từ chối 6/6 ngoài phạm vi. Lần đầu 4.118 ms, trung vị sau đó 3.890 ms, p95 4.607 ms. Heap JavaScript lấy mẫu tối đa 54 MiB. [Kịch bản](../scripts/benchmark_smart_card.mjs) | Bộ ảnh đại diện, độ chấp nhận của phụ huynh, độ trễ và RAM tiến trình trên điện thoại. |
| Supabase | PostgreSQL cục bộ chạy bảy migration, kiểm tra cô lập tài khoản và hồ sơ, mốc xóa, quyền Storage, bảng tín hiệu pilot và cấp hoặc thu hồi quyền chuyên gia. [Kịch bản RLS](../scripts/check_supabase_rls.mjs) | Áp dụng migration trên Supabase demo và chạy lại với hai Android cùng Web. |

#### Hồ sơ kiểm thử 3.6

| APK debug | Byte | SHA-256 |
|---|---:|---|
| Bàn giao `EVE-debug.apk` | 362.348.510 | `23993a266cdb7df7f812365812914bbcfdc5998e52b3396c1464380efae5a8ce` |
| Thử nghiệm `EVE-zipformer-trial-debug.apk` | 388.777.889 | `5b75c95d268703c3a8e51cb1fdc2b1ea00c6c33c30eb0f947f10a76c8608d959` |

**APK bàn giao.** Cài sạch bản debug 3.6 (`versionCode 5`) trên AVD x86_64 API 34, RAM cấu hình 4 GB, bật chế độ máy bay. SHA-256 của `base.apk` trên AVD trùng file bàn giao. Một lượt đầu AAC mất 185,8 ms; 100 lượt chạm mô phỏng sau đó có p95 68,1 ms đến khung hình cập nhật. Clip đầu 441,8 ms; 100 clip sau p95 8,6 ms. Thẻ mẫu tại chữ 100% và 200% lần lượt có vùng chạm 184 × 121 và 162 × 224 CSS px; viewport 412 CSS px không tràn ngang. PSS/RSS tiến trình sau phép đo là 392.677/538.392 KiB. API loopback trả 403 khi thiếu cookie Android. TalkBack kết nối được với dịch vụ trợ năng và bật chế độ khám phá bằng chạm trên AVD. Chạy 58 bài Python, hai bài Edge, TypeScript và Vite thành công. [Ảnh AVD](evidence/eve-36-aac-avd.png)

**Nhận dạng tiếng Việt.** Cùng tám WAV được tạo từ Piper và chuyển về mono 16 kHz, gồm hai câu từ 3.5 và bốn lời ngắn cần thiết trong AAC. Tính WER/CER từ tổng phép sửa chia cho tổng đơn vị tham chiếu; giữ dấu tiếng Việt. Thời gian lần đầu đo từ lúc gửi yêu cầu đến nhận văn bản và gồm tải model. Phép đo hai engine chạy lần lượt trên AVD x86_64. [Kịch bản STT](../scripts/check_android_offline.mjs)

| Engine | Số câu | WER / CER | Trùng hoàn toàn | Lần đầu / p95 sau lần đầu |
|---|---:|---:|---:|---:|
| Vosk VI | 8 | 50,0% / 49,4% | 2/8 | 2.485,7 / 7.342,3 ms |
| Zipformer VI INT8 | 8 | 16,7% / 9,9% | 4/8 | 3.967,2 / 131,9 ms |
| Vosk EN | 4 | 8,3% / 2,6% | 3/4 | 2.907,7 / 1.029,2 ms |

Zipformer nhận “Đau” thành “sau”, “Không muốn” thành “không bốn” và “Đi vệ sinh” thành “đưa vệ sinh”. Vosk bỏ trống “Đau” và nhận “Giúp con” thành “đức hoàn”. Vosk vẫn là mặc định trên Android. Thử nghiệm gửi WAV như nhau cho từng engine và giữ nguyên văn bản trả về, kể cả khác mẫu luyện. Cần bổ sung WAV người lớn đồng ý tham gia và đo trên ARM64 để quyết định có bật Zipformer hay không.

**Smart AAC.** Cùng tập giả lập chia theo thời gian 80 câu/32 câu, 78 tiền tố. Độ bao phủ của cả năm phương án là 78/78 tiền tố có ít nhất một gợi ý. Số bước qua chủ đề tính với giả định đang lọc theo chủ đề của thẻ trước. [Kịch bản](../scripts/benchmark_smart_aac.py)

| Phương án | Top-1 | Top-3 | Bước qua chủ đề có thể tránh |
|---|---:|---:|---:|
| Most Frequent | 0,0% | 37,2% | 9/41 |
| Bigram | 53,8% | 78,2% | 29/41 |
| Trigram | 60,3% | 78,2% | 29/41 |
| Smart AAC hiện tại | 60,3% | 78,2% | 29/41 |
| Thử cộng điểm theo chủ đề lịch giả lập | 52,6% | 78,2% | 29/41 |

Giữ xếp hạng hiện tại. Cả lời nói theo ngữ cảnh và thẻ thiết yếu luôn có thể chọn trực tiếp trên bảng, độc lập với hàng gợi ý.

**Smart Card.** Chrome PC chạy 48 ca từ 12 ảnh thẻ có sẵn với bốn điều kiện gồm ảnh gốc, tối, cắt quanh tâm và mờ. Gán đúng 8/12 ca trong phạm vi, từ chối 4/12, không gán nhãn sai trong nhóm này; từ chối 36/36 ca ngoài phạm vi. Lần đầu 4.476 ms, trung vị sau đó 2.785 ms, p95 4.056 ms, heap JS lấy mẫu tối đa 58 MiB. Ba ảnh nguồn thuộc ba nhóm trong phạm vi; các biến thể cùng ảnh có tương quan. Giữ ngưỡng 0,25 đến khi có tập ảnh kiểm tra độc lập và bấm duyệt từ phụ huynh. [Kịch bản](../scripts/benchmark_smart_card.mjs)

**Quyền riêng tư.** PostgreSQL cục bộ áp dụng đủ năm migration. Bài kiểm thử tách xóa thống kê khỏi xóa văn bản hội thoại, WAV và sở thích, kiểm tra các bản sao cũ không khôi phục hàng đã xóa và mốc thời gian tương lai bị từ chối. Python kiểm tra đổi tài khoản trong lúc còn mốc chờ, giữ mốc theo chủ cũ, và tải bản ghi xóa không kèm nội dung. Lượt đồng bộ hội thoại dùng phiên của chủ tài khoản đã khớp với dữ liệu. Các ca hai thiết bị xóa đồng thời và đồng hồ thiết bị lệch cần chạy trên Supabase demo. [RLS](../scripts/check_supabase_rls.mjs)

#### Hồ sơ kiểm thử 3.7

**APK bàn giao.** Đã đối chiếu SHA‑256 của APK cài đè trên AVD x86_64 API 34 RAM 4 GB trong chế độ máy bay. Nâng cấp từ 3.6 giữ hồ sơ, thẻ, lịch, quyền lưu và lượt AAC giả lập. APK truy xuất được mục về mưa khi offline. Kiểm thử WebView với PCM và STT giả lập xác nhận bỏ bản ghi không tạo lượt hội thoại. Sửa bản nháp rồi bấm Gửi chỉ gửi văn bản đã xác nhận. [Kịch bản nâng cấp](../scripts/check_android_upgrade.mjs) · [Ảnh AVD](evidence/eve-37-voice-avd.png)

**Smoke test giọng nói.** APK bàn giao kích hoạt phát clip ở cả 12 lượt chạm AAC. Với WAV Piper tổng hợp, Vosk VI đạt WER/CER 54,2%/51,9% trên 8 câu, Vosk EN 16,7%/7,7% trên 4 câu. Trùng khớp hoàn toàn ở nhóm câu thiết yếu là 0/4 tiếng Việt và 0/1 tiếng Anh. Đây là lượt đo riêng trên AVD với đầu vào tổng hợp, dùng để phát hiện lỗi luồng và ghi nhận sai lệch. [Kịch bản](../scripts/check_android_offline.mjs)

| Nghiên cứu | Kết quả | Quyết định |
|---|---|---|
| Custom Vision | 64 ảnh gốc từ ba thư viện emoji, chia theo nguồn (16/24/24). Test OpenMoji, đầu EVE đúng 5/16 và từ chối 6/8; MobileNet hiện tại đúng 2/16 và từ chối 7/8. Đã kiểm tra bộ trọng số TF.js Float32. | Giữ MobileNet. Chờ tập ảnh đối tượng thật, ngưỡng mục tiêu 85% đúng và 95% từ chối. |
| Knowledge Engine | 30 mục, 10 chủ đề và 120 câu hỏi mẫu Việt–Anh. Trên phép đo giữ riêng, truy xuất đúng 11/23 câu trong phạm vi và từ chối 12/12 câu ngoài phạm vi. | Triển khai kho giới hạn, mở rộng câu hỏi tương đương trước khi đánh giá lại mục tiêu 90%. |
| AAC nội suy | Tập giả lập 144 train/64 validation/64 test, 159 tiền tố test. Trọng số cho ngữ cảnh 1/2/3 thẻ là 0,3/0,1/0,6. Top‑1/Top‑3 từ 44,0%/88,1% (hiện tại) thành 42,8%/88,7%. Ước tính tránh bước chuyển chủ đề 46/62 so với 53/62, với giả định bộ lọc đang bật. Độ bao phủ 159/159 cho cả hai. | Giữ thuật toán hiện tại; ứng viên giảm Top‑1. Kết quả theo tập mới, có phân bố riêng so với bộ 3.6. |

Kho tri thức chạy trong Python. AI Router áp dụng phản hồi an toàn trước khi chuyển vào Offline Companion. Offline Companion ưu tiên phản hồi cho truyện/đố đang chạy, sau đó tra câu đã duyệt. Khớp chuẩn hóa dùng câu hỏi mẫu, có thêm TF‑IDF giới hạn cho câu hỏi kiến thức có từ khóa rõ, bỏ qua khi có từ phủ định ngoài mẫu hoặc ứng viên gần nhau. Mục được duyệt nội bộ trong dự án. [Kho tri thức](../model/knowledge.json) · [Benchmark](../scripts/benchmark_knowledge.py)

Trong **Nói chuyện với EVE**, lời từ STT luôn vào bản nháp vì chưa có ngưỡng tin cậy được hiệu chuẩn cho các engine. Trẻ chọn nghe lại, sửa, bỏ hoặc gửi. Khi sửa lời nhận dạng, chỉ văn bản đã xác nhận đi vào lượt hội thoại. Bản ghi chưa xác nhận rời bộ nhớ khi chuyển phiên, chuyển ngôn ngữ hoặc đưa ứng dụng xuống nền. Luyện nói theo mẫu vẫn dùng văn bản STT thật để đối sánh.

[Model Card và lưu ý Vision](../ai/vision/MODEL_CARD.md) · [Dataset Card và nguồn](../ai/vision/DATASET_CARD.md) · [Benchmark AAC](../scripts/benchmark_aac_interpolation.py)

Hồi quy 3.7 đạt 61 bài Python, hai bài Edge, TypeScript và Vite. Năm migration vẫn chạy được trên PostgreSQL cục bộ và qua kiểm tra dữ liệu theo tài khoản. [Nhật ký và SHA‑256](version.md#eve--version-37)

#### Hồ sơ kiểm thử 3.8

Đã cài đè từ 3.7, đối chiếu SHA-256 của APK đã cài và chạy ở chế độ máy bay trên AVD x86_64 API 34 RAM 4 GB. Hồ sơ, thẻ, lịch và lượt AAC của hồ sơ giả lập được giữ lại. Đã thử lưu nháp rồi duyệt, đổi thứ tự hai bước, dùng mẫu tình huống, chuyển từ hội thoại sang AAC và lưu CSV trong Downloads bằng hộp thoại Android. [Kịch bản UI](../scripts/check_android_parent.mjs) · [Ảnh AVD](evidence/eve-38-parent-avd.png)

| Hạng mục | Hiện trạng |
|---|---|
| Learning Planner | `GET/POST /api/v2/parent/week` yêu cầu phiên và PIN. SQLite lưu riêng nháp và đã duyệt theo thứ Hai, ngôn ngữ và phiên bản sửa. Xung đột phiên bản trả 409. Chỉ kế hoạch đã duyệt của ngày hiện tại và các thẻ còn hiển thị đi vào màn trẻ. Gợi ý dùng thẻ đến hạn và lượt đã lưu nếu phụ huynh bật lịch sử. |
| Smart Schedule | Tối đa tám bước Việt–Anh, có thẻ minh họa tùy chọn. Bước cùng thứ tự nằm trong dữ liệu lịch và đồng bộ theo quyền hồ sơ hiện hành. Trạng thái đang xem một bước thuộc phiên giao diện. Toàn bộ hoạt động vẫn có thể đánh dấu hoặc hoàn tác độc lập. |
| Insights và báo cáo | Góc phụ huynh so hai khoảng bảy ngày và tạo CSV theo khoảng đã chọn. Số lượt AAC có thể gồm thống kê tổng đã đồng bộ; chi tiết mã thẻ và ôn từ lấy từ SQLite của backend đang dùng. CSV tạo ngoài mạng và Android dùng hộp thoại chọn nơi lưu. Chỉ số mô tả mức độ sử dụng, không đánh giá năng lực ngôn ngữ. |
| Thư viện và giọng nói | Bốn tình huống Việt–Anh sao chép vào bản nháp để phụ huynh kiểm tra. Màn hội thoại cho nghe, sửa, nói lại, hủy hoặc mở AAC trước khi gửi. |
| Knowledge Engine | 30 mục, 182 câu mẫu. Bộ hồi quy 3.7 đã biết đạt 15/23 câu trong phạm vi và bỏ qua 12/12 ngoài phạm vi. Trên câu hỏi viết mới, hệ thống đúng 1/24 trong phạm vi (Việt 1/12, Anh 0/12), bỏ qua 23 câu còn lại và bỏ qua 12/12 ngoài phạm vi. Kết quả cho thấy phạm vi diễn đạt tương đương còn hẹp. [Kịch bản](../scripts/benchmark_knowledge.py) |

Bộ thử Vision mới có sáu ảnh đúng lớp và ba ảnh ngoài phạm vi lấy từ Wikimedia Commons. Cả chín ảnh được dành cho phép đo, ngoài dữ liệu huấn luyện trên hình minh họa. Còn thiếu ảnh đại diện đủ 16 lớp và WAV giọng người lớn đã đồng ý. Hồi quy Python 3.8 có 64 bài đạt. [Kịch bản UI Android](../scripts/check_android_parent.mjs) · [Danh mục ảnh](../ai/vision/photos_manifest.json) · [Nhật ký 3.8](version.md#eve--version-38)

#### Thao tác AAC và ảnh chụp

Chạy 12 câu (sáu Việt, sáu Anh) trên APK 3.8 trong AVD x86_64 ở chế độ máy bay, khung 412 × 842 CSS px. Thứ tự ba cách chọn thẻ được luân phiên. Kịch bản phát thao tác bấm qua WebView, kiểm tra câu hiển thị sau từng thẻ và bỏ qua bước đặt lại trước mỗi câu. Lượt cuộn là số lần vị trí dọc thay đổi khi đưa phần tử vào khung nhìn. [Kịch bản](../scripts/benchmark_aac_actions.mjs)

| Cách chọn thẻ | Lượt chạm | Lượt chạm chủ đề | Lượt dùng gợi ý | Lượt cuộn dọc | Quãng cuộn (CSS px) |
|---|---:|---:|---:|---:|---:|
| Danh sách tất cả | 42 | 0 | 0 | 32 | 28.866 |
| Lọc chủ đề | 70 | 28 | 0 | 22 | 6.119 |
| Lọc chủ đề và dùng gợi ý | 55 | 13 | 26 | 16 | 5.277 |

So với riêng bộ lọc, phần gợi ý tiết kiệm 15 lượt chạm và sáu lượt cuộn trong bộ câu này. Danh sách tất cả có ít lượt chạm nhất và quãng cuộn dài nhất. Kết quả đo thao tác mô phỏng trên AVD. Cần đo thời gian hoàn thành và trải nghiệm của người dùng trên thiết bị thật.

Trên Chrome PC, MobileNet ứng dụng gán đúng hai ảnh trong sáu ảnh thuộc ba lớp, bỏ qua bốn ảnh còn lại và ba ảnh ngoài phạm vi. Đầu phân lớp 16 lớp nghiên cứu bỏ qua cả chín ảnh ở ngưỡng đã chốt trên tập hình minh họa. Giữ MobileNet trong app và tiếp tục đánh giá với bộ ảnh vật thật lớn hơn. [Số liệu từng ảnh](../ai/vision/photos_metrics.json)

#### Thử truy xuất ngữ nghĩa

Qwen3-0.6B Q4_K_M trên llama.cpp CPU tạo embedding trung bình cho câu mẫu và câu hỏi giả lập. Xếp hạng theo cosine lớn nhất của từng mục trong cùng ngôn ngữ. Dùng bộ hồi quy 3.7 để chọn điểm tối thiểu 0,99 và chênh lệch giữa hai mục tốt nhất 0,025. Tập câu viết mới chỉ dùng để đo sau khi chốt ngưỡng. Model GGUF có SHA-256 `cd47557a67d7e8f2891d98b5e1dbf2988544569fdf4f1bdb30e92b71aa61b548`. [Kịch bản](../scripts/benchmark_knowledge_semantic.py)

| Phép đo | Đúng trong phạm vi | Bỏ qua trong phạm vi | Bỏ qua ngoài phạm vi |
|---|---:|---:|---:|
| Qwen, tập hồi quy dùng chọn ngưỡng | 3/23 | 20/23 | 12/12 |
| Kho tri thức 3.8, tập viết mới | 1/24 | 23/24 | 12/12 |
| Qwen, tập viết mới | 1/24 | 23/24 | 12/12 |

Hai cách đều chỉ tìm đúng câu tiếng Việt hỏi công dụng của thìa trên tập mới. Kết quả hiện tại chưa hỗ trợ đổi bộ truy xuất đang dùng.

## 9. Kế hoạch & Hạng mục Dự kiến Phát triển (Roadmap)

### 9.1 Nghiệm thu Version 3.8

| Hạng mục | Tình trạng |
|---|---|
| Cài sạch APK bàn giao, chế độ máy bay | Bản 3.8 đã chạy bằng cài đè trên AVD x86_64 và đối chiếu SHA-256. Chờ cài sạch trên Android ARM64 RAM 4 GB. |
| Nâng cấp từ bản cũ | Đã kiểm tra 3.7 → 3.8 trên AVD với hồ sơ, thẻ, lịch, quyền lưu và lịch sử AAC giả lập. Chờ nâng cấp trên thiết bị thật. |
| Độ trễ AAC | Mốc 3.6 đã đo 1 lượt đầu và 100 lượt sau tải trên AVD. Chờ tối thiểu 100 lượt sau tải trên ARM64. |
| RAM, CPU và pin | Có PSS/RSS tại một thời điểm trên AVD. Chờ ghi đỉnh RAM của app và WebView cùng thời gian CPU và pin khi chạy AAC, STT/TTS, Smart Card. |
| STT Việt–Anh | Có báo cáo riêng nhóm câu AAC thiết yếu và đầu vào WAV cục bộ cho bộ giọng người lớn có đồng ý. Chờ bản ghi người nói thật và quyền micro thực tế. |
| Smart Card | Có mô hình nghiên cứu 16 lớp huấn luyện trên ảnh minh họa và bộ thử chín ảnh vật thật bao phủ ba lớp. Chờ bộ ảnh đại diện, hiệu năng Android và đánh giá của phụ huynh. |
| Knowledge Engine | Hồi quy đã biết: 15/23 đúng trong phạm vi. Câu hỏi viết mới: 1/24 đúng trong phạm vi. Cả hai tập bỏ qua toàn bộ 12 câu ngoài phạm vi. |
| Smart AAC | Có phép đo thao tác thực hiện qua giao diện AVD trên 12 câu giả lập bằng Việt–Anh. Chờ đánh giá với người dùng và thiết bị thật. |
| TalkBack | Đã xác nhận dịch vụ kết nối trên AVD. Chờ duyệt thứ tự focus, nhãn đọc và thao tác ở các luồng trẻ và phụ huynh. |
| Năm migration | Đã chạy PostgreSQL cục bộ. Chờ dự án Supabase demo và dữ liệu giả lập. |
| Đồng bộ ba thiết bị | Chờ đo đồng bộ, đổi quyền, hai lượt xóa đồng thời và thiết bị mất mạng dài ngày trên Supabase demo. |
| An toàn Android | Kiểm thử quyền phiên API loopback và quyền chọn Zipformer. `allowBackup=false`, WebView chỉ cấp audio cho origin nội bộ. Chờ nghiệm thu quyền micro trên thiết bị. |
| Hồ sơ kết quả | Dùng SHA-256 để đối chiếu APK của từng phép đo. Chờ bằng chứng ARM64 và Supabase. |

### 9.2 Nghiệm thu và vận hành pilot 3.9

Chạy trên dự án Supabase demo riêng. Cài APK 3.9 ở cả hai máy Android và mở Web phụ huynh 3.9 trước khi bật tài khoản. Pilot giai đoạn này dùng tài khoản, hồ sơ, thẻ, lịch và lượt AAC giả lập. Dùng ảnh đồ vật và WAV tổng hợp cho các ca thử.

1. Áp dụng đủ sáu migration. Thiết lập URL và publishable key của dự án demo cho backend, APK và frontend. Tạo hai tài khoản dành riêng cho QA. Ghi UUID của chủ hồ sơ pilot và tài khoản thứ hai để kiểm tra quyền.
2. Trong SQL Editor của dự án demo, bật pilot cho UUID của tài khoản QA đã chọn. Tài khoản thứ hai giữ trạng thái mặc định. Trên Android, phụ huynh vẫn phải dùng PIN và bật **Đồng bộ hồ sơ** trong phần quyền riêng tư. Lưu lịch sử và đồng bộ hội thoại là các lựa chọn riêng.

   ```sql
   insert into public.eve_pilot_accounts (owner_id, enabled)
   values ('<uuid-tài-khoản-qa>', true)
   on conflict (owner_id) do update set enabled = excluded.enabled;
   ```

3. Chạy smoke test với hai tài khoản demo đã tạo. Đặt `EVE_SUPABASE_URL`, `EVE_SUPABASE_PUBLISHABLE_KEY`, và các biến `EVE_PILOT_OWNER_ID`, `EVE_PILOT_OWNER_EMAIL`, `EVE_PILOT_OWNER_PASSWORD`, `EVE_PILOT_OTHER_ID`, `EVE_PILOT_OTHER_EMAIL`, `EVE_PILOT_OTHER_PASSWORD` trong phiên terminal dùng để kiểm thử. Kịch bản chỉ nhận đúng project ref và UUID đã xác nhận, yêu cầu hồ sơ thử còn trống. Nó dọn ba hàng fixture đã tạo và để lại ảnh thử để quản trị viên dọn bằng Storage API.

   ```powershell
   node scripts/check_supabase_pilot.mjs --synthetic --demo-ref <project-ref> --object-jpeg <ảnh-vật-thử.jpg>
   ```

| Ca nghiệm thu | Điều kiện đạt | Hiện trạng |
|---|---|---|
| Realtime và REST | Trên Web phụ huynh, tiến độ và dấu hoàn thành xuất hiện sau khi thiết bị đồng bộ với Supabase. Chặn WebSocket, mở lại tab và xác nhận REST tự tải lại. Ghi độ trễ từ phản hồi ghi lên Supabase đến khi Web hiển thị. | Đã xác minh publication và cô lập quyền bằng PostgreSQL cục bộ. Chờ đo WebSocket thật. |
| Ảnh thẻ và phiên | Máy A tạo ảnh và Web xem bằng URL ký. Máy B tải ảnh về, bật chế độ máy bay và mở lại AAC. Phiên tài khoản khác và yêu cầu ẩn danh đều bị từ chối khi lấy ảnh riêng. | RLS cục bộ và ba phiên SQLite mô phỏng đạt. Chờ Storage và URL ký thật. |
| Kết nối lại và thay đổi đồng thời | Tắt mạng trên máy B, đổi lịch trên Web, tạo lượt trên máy A rồi nối lại. Kiểm tra đủ dữ liệu, thử lưu Web khi đã có phiên bản mới, xóa lịch sử từ hai máy và giả lập lệch đồng hồ. | Có kiểm thử chuyển ảnh, gửi lại, xóa và chặn dữ liệu cũ ở cục bộ. Chờ nghiệm thu kết hợp ba thiết bị. |
| Android | Cài sạch và nâng cấp trên ARM64 RAM 4 GB. Kiểm tra AAC thiết yếu, Vosk/Piper, quyền micro, TalkBack, độ trễ, RAM đỉnh và pin. | Đã xác minh nâng cấp 3.8 → 3.9 trên AVD x86_64 ở chế độ máy bay. Hồ sơ, thẻ, lịch, quyền lưu, lượt AAC và kho tri thức ngoại tuyến đều qua kiểm tra. Chờ điện thoại thật. |
| Kết thúc pilot | Ghi SHA-256 APK, thiết bị, bản migration, kịch bản, kết quả và lỗi theo ID thử. Rút quyền pilot bằng `enabled = false`, ngắt đồng bộ trên máy QA rồi dọn fixture và ảnh thử qua Storage API. | Có quyền thu hồi và quy trình. Chờ kết thúc đợt chạy demo. |

Realtime chỉ đưa `owner_id` và số phiên bản lên WebSocket. Mỗi lần báo thay đổi, Web nạp dữ liệu qua RLS. Khi mất socket, Web tải định kỳ 30 giây. Khi socket hoạt động, Web rà lại bằng REST mỗi 60 giây. App đồng bộ qua cơ chế tự động và nút **Đồng bộ từ xa** đã có.

Bucket `eve-card-photos` riêng tư, mỗi đối tượng JPEG tối đa 200.000 byte và dùng khóa `<owner-id>/<sha256>.jpg`. Phiên đã đăng nhập của chủ tài khoản đọc ảnh. Chỉ chủ tài khoản được bật pilot mới được tải lên. URL ký 180 giây dùng trong phiên Web. SQLite lưu JPEG đã đối chiếu SHA-256. Thẻ JPEG inline của 3.8 vẫn đọc được và đi vào Storage khi hồ sơ pilot được lưu hoặc đẩy từ thiết bị. Khi rút quyền, tải ảnh mới và đọc tín hiệu dừng theo RLS. Chủ tài khoản vẫn đọc được ảnh đã lưu.

Khi thay hoặc bỏ ảnh khỏi thẻ, hồ sơ bỏ tham chiếu cũ. Các đối tượng cũ hoặc đã tải lên trước khi ghi hồ sơ thất bại có thể còn trong bucket. Sau khi khóa ghi của dự án demo, quản trị đối chiếu tham chiếu và dọn ảnh thử bằng Storage API. Việc hạ về ứng dụng 3.8 yêu cầu khôi phục dữ liệu ảnh inline trước vì 3.8 chỉ đọc dạng inline.

### 9.3 Roadmap đề xuất

| Phiên bản | Trọng tâm |
|---|---|
| 3.7 | Nghiên cứu Custom Vision/AAC, kho tri thức ngoại tuyến, xác nhận lời nhận dạng. |
| 3.8 | Kế hoạch học theo tuần, lịch nhiều bước, báo cáo cho phụ huynh và đường chuyển từ lời nói sang AAC. |
| 3.9 | Web Realtime, Storage ảnh riêng tư và công cụ nghiệm thu pilot. |
| 4.0 · hiện tại | Đa hồ sơ, Web chuyên gia, đề xuất có duyệt và PWA AAC. |
| 4.0.x | Sửa lỗi, rà quyền và hiệu năng. |
| 4.1–4.2 | Đo và nâng chất lượng Speech, Vision, Knowledge Engine, rồi thử nghiệm có kiểm soát. |
| 5.0 | Hướng tới bản ổn định khi đạt tiêu chí nghiệm thu. |

### 9.4 Trung hạn (Tối ưu trải nghiệm thực tế cho phụ huynh & trẻ)
1. **Tối ưu STT/TTS trên Android.** Đo thời gian tải model, độ trễ và bộ nhớ của Vosk/Piper trên ARM64.
2. **Mở rộng kho tình huống và tri thức ngoại tuyến.** Bổ sung kịch bản sinh hoạt hằng ngày và đo lại trên câu hỏi viết riêng.

### 9.5 Dài hạn (Mở rộng quy mô & tính năng lâm sàng)
1. **Báo cáo xu hướng dài hạn.** Bổ sung biểu đồ tuần và tháng từ số lượt hoạt động, tần suất luyện nói và nhóm từ được dùng.
2. **iOS.** Đánh giá hỗ trợ micro, âm thanh, PWA trên Safari và nhu cầu ứng dụng native trước khi đóng gói.

### 9.6 EVE Ecosystem 4.0

Phụ huynh quản lý hồ sơ tại **Góc phụ huynh → Hồ sơ trẻ** sau khi nhập PIN. Mỗi tài khoản giữ tối đa 10 hồ sơ trên thiết bị và Supabase nhận tối đa chín hồ sơ bổ sung. Với hồ sơ 3.9 đã liên kết cloud, chủ tài khoản liên kết nhận hồ sơ chính. Hồ sơ 3.9 chưa liên kết được gắn với tài khoản thiết bị đã xác thực đầu tiên truy cập hồ sơ sau nâng cấp. Dữ liệu 3.9 tiếp tục dùng SQLite gốc. Hồ sơ bổ sung có file riêng và được chọn theo `X-Eve-Profile`, cookie phiên và kiểm tra chủ hồ sơ ở backend. Khi chuyển hồ sơ, giao diện đóng phiên mic và âm thanh, hủy yêu cầu đang chờ rồi nạp lại. Đợt đồng bộ cũ dừng trước các bước kế tiếp, còn yêu cầu đã đến máy chủ vẫn mang mã hồ sơ cũ.

```mermaid
flowchart LR
  UI["Android / Web EVE · phiên phụ huynh + PIN"] --> API["EveServer · chọn hồ sơ theo chủ"]
  API --> MAIN["SQLite gốc · hồ sơ chính từ 3.9"]
  API --> CHILD["SQLite riêng · mỗi hồ sơ bổ sung"]
  MAIN --> SQL["Supabase · bảng cũ cho hồ sơ chính"]
  CHILD --> SCOPED["Supabase · owner_id + profile_id"]
  SQL --> STORAGE["Storage riêng tư của phụ huynh"]
  SCOPED --> STORAGE
  SQL --> AGG["RPC tiến độ theo ngày · kiểm tra quyền"]
  SCOPED --> AGG
  AGG --> EXP["Web chuyên gia"]
  EXP --> REVIEW["Đề xuất chờ phụ huynh chấp thuận"]
  PWA["PWA khách"] --> STATIC["Thẻ và giọng đóng gói"]
```

Hồ sơ chính dùng bảng cloud có sẵn của 3.9. Hồ sơ bổ sung dùng bảng `eve_profile_*` với khóa theo tài khoản và hồ sơ, kể cả mốc xóa và hội thoại. Thẻ ảnh dùng đường dẫn `owner/profile/sha256.jpg` cho hồ sơ bổ sung. Phụ huynh bật đồng bộ riêng ở từng hồ sơ. Sau khi danh mục của một hồ sơ đã có trên Supabase, Web phụ huynh chọn hồ sơ để xem và chỉnh bộ thẻ hoặc lịch. Kế hoạch tuần và tình huống tự soạn được lưu trong kho cục bộ của hồ sơ trên thiết bị.

Chuyên gia đăng nhập tại `/?specialist=1` rồi gửi mã tài khoản cho phụ huynh. Sau khi được cấp quyền, chuyên gia thấy số lượt theo ngày, loại hoạt động, tối đa 30 ngày. Chuyên gia dùng RPC để đề xuất và dùng bảng quyền để thấy danh sách hồ sơ được chia sẻ. RLS giới hạn bảng hồ sơ, sự kiện thô, ảnh, hội thoại, WAV, sở thích và tín hiệu Realtime cho chủ tài khoản. Đề xuất đã được phụ huynh chấp thuận hiện trong trình soạn bản nháp tương ứng của ứng dụng. Phụ huynh tự nhập nội dung vào bản nháp, sau đó duyệt kế hoạch hoặc mở tình huống cho trẻ bằng luồng có sẵn.

Khi thu hồi quyền, các yêu cầu chia sẻ tiếp theo bị từ chối. Cổng chuyên gia làm mới danh sách mỗi 20 giây. Khi xóa hồ sơ đã đồng bộ, máy chủ ghi mốc xóa để chặn bản cũ gửi lại. Ảnh của hồ sơ đã xóa bị chặn qua quyền Storage, và URL do phụ huynh ký trước đó có thể dùng đến khi hết hạn 180 giây. Dọn đối tượng ảnh không còn tham chiếu qua Storage API theo quy trình quản trị. Để quay lại APK 3.9 phục vụ bàn giao, dùng bản đã lưu trên thiết bị thử riêng.

PWA tải app shell, ảnh mặc định và clip AAC khi mở `/?mode=pwa` trên origin an toàn. Service worker chỉ cache tài nguyên tĩnh trong danh sách build. Hai cổng cloud cần Internet. Hội thoại, mic, lịch, kế hoạch và hồ sơ cá nhân dùng ứng dụng EVE đầy đủ. iOS native và Windows Desktop thuộc phạm vi tương lai.

Đã tải lại PWA trên Chrome trong chế độ mô phỏng mất mạng, ghép được một thẻ AAC và đọc WAV tiếng Việt từ cache dài 1.691.692 byte. Cache có 63 tài nguyên tĩnh. Gọi API khi mất mạng thất bại theo thiết kế. [Kịch bản ngoại tuyến](../scripts/check_pwa_offline.mjs)

| Mục nghiệm thu 4.0 | Bằng chứng hoặc trạng thái |
|---|---|
| Giữ dữ liệu 3.9 | Cài đè 3.9 → 4.0 trên AVD x86_64 ở chế độ máy bay, xác minh SHA-256 và dữ liệu hồ sơ chính. |
| Tạo, sửa, chuyển và xóa hồ sơ | Đã chạy qua API cục bộ và APK trên AVD. Kiểm tra xác nhận tên, PIN và khóa phiên quản trị hồ sơ cũ. |
| Cô lập lịch sử, gợi ý, ảnh | Kho SQLite theo hồ sơ. Đã kiểm tra thẻ ảnh, lịch và hội thoại giữa hai hồ sơ trên APK. RLS kiểm tra ảnh tham chiếu và mốc xóa. |
| Tài khoản chuyên gia riêng | Có cổng đăng ký/đăng nhập Supabase. Chờ thử đăng nhập với tài khoản demo thật. |
| Cấp và thu hồi quyền theo hồ sơ | RPC và kiểm thử PostgreSQL cục bộ đạt. |
| Truy cập ngoài quyền qua API, RLS, Storage và Realtime | Đã kiểm thử quyền đọc bảng và RPC trên PostgreSQL cục bộ. Chờ kiểm tra URL ký và WebSocket thật. |
| Duyệt đề xuất | Đã kiểm tra chuyên gia bị từ chối khi duyệt. Phụ huynh chấp thuận rồi soạn bản nháp riêng. |
| Cài sạch máy ARM64 RAM 4 GB | Chờ thiết bị thật. |
| Micro và TalkBack | Chờ kiểm thử trên máy thật. |
| Supabase Realtime và Storage thật | Chờ cấu hình và tài khoản demo. |
| Hai Android cùng Web | Chờ dự án demo và hai thiết bị tham gia. |
| Mất mạng, đổi hồ sơ, xóa dữ liệu | Kiểm tra tại máy và mô phỏng từ chối bản cũ gửi lại. Chờ thử mất mạng dài ngày với Supabase demo. |
| APK và SHA-256 | APK 4.0 đã build và so với bản thực cài. Bản 3.9 đã giữ để bàn giao. [Nhật ký 4.0](version.md#eve--version-40) |
| Ba tài liệu | README, Draft và version cập nhật cho 4.0. |
