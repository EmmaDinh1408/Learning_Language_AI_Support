# EVE Vision · Bộ dữ liệu thử 3.7

Bộ thử đồ vật gồm 16 lớp với nhãn Việt–Anh. Dùng nguồn minh họa theo thư viện, tách trước mọi biến đổi. Mỗi hình có mã SHA‑256 và URL ghim commit trong [manifest](dataset_manifest.csv). Dữ liệu tải vào thư mục model cục bộ đã được Git bỏ qua.

| Tập | Nguồn | Trong phạm vi | Ngoài phạm vi |
|---|---|---:|---:|
| Train | Fluent Emoji · MIT | 16 | 0 |
| Validation | Twemoji · CC BY 4.0 | 16 | 8 |
| Test | OpenMoji · CC BY-SA 4.0 | 16 | 8 |

Fluent Emoji do Microsoft phát hành, Twemoji do Twitter và các cộng tác viên phát hành, OpenMoji do OpenMoji contributors phát triển. Kịch bản hiển thị SVG nguyên gốc vào bộ đệm Canvas để phân tích. Repo lưu manifest, mã và tham số mô hình. [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) · [Twemoji](https://github.com/jdecked/twemoji) · [OpenMoji](https://openmoji.org/about/)

Mỗi lớp chỉ có một ảnh gốc từ mỗi thư viện. Hai biến thể train của cùng hình luôn ở chung tập. Biểu tượng Nước, Cơm, Bát và một số lớp khác có hình biểu trưng theo thiết kế emoji. Kết quả phản ánh khả năng khái quát qua ba bộ hình minh họa. Cần ảnh vật thật đa nguồn và bộ ngoài phạm vi độc lập trước khi dùng với ảnh do phụ huynh chọn.

Từ thư mục gốc chạy `node ai/vision/dataset.mjs`. Tải dữ liệu nghiên cứu dùng Internet. Huấn luyện và suy luận dùng MobileNet và ảnh trong thư mục cục bộ. Bộ thử chỉ chứa ảnh minh họa công khai về đối tượng, không thu thập ảnh trẻ.

## Bộ thử ảnh chụp 3.8

Chín ảnh vật thật từ Wikimedia Commons gồm hai ảnh cho mỗi lớp táo, chuối và bánh mì, cùng ba ảnh ngoài phạm vi (búa, kéo, vợt bóng bàn). Tất cả ảnh được dành cho bộ thử và giữ mã SHA-256, tác giả và giấy phép. Có thể xem trang nguồn bằng cách mở tên tệp theo mẫu `https://commons.wikimedia.org/wiki/File:<file>` trong [manifest ảnh chụp](photos_manifest.json).

Chạy `node ai/vision/benchmark_photos.mjs --chrome <đường-dẫn-Chrome>` từ thư mục gốc. Kịch bản so MobileNet ứng dụng và đầu phân lớp nghiên cứu đã huấn luyện trên ảnh minh họa. Dữ liệu ảnh gốc lưu ở `backend/models/eve-vision-photos/`. Phép đo mới bao phủ ba trong 16 lớp và có ba mẫu dùng để kiểm tra việc bỏ qua ảnh ngoài phạm vi.
