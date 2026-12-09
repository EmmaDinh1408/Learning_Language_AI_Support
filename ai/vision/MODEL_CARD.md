# EVE Custom Vision · Pilot 3.7

Đầu phân loại softmax 16 lớp được huấn luyện trong Chrome từ embedding MobileNet V2 đã chuẩn hóa L2. MobileNet V2 giữ nguyên trọng số. Đầu phân loại dùng 80 epoch với SGD xác định, tốc độ học 0,6. Ngưỡng chấp nhận 0,4092 được chọn bằng tổng tỷ lệ đúng trong phạm vi và tỷ lệ từ chối ngoài phạm vi trên validation. Test giữ riêng theo thư viện ảnh.

| Phương pháp trên OpenMoji test | Nhãn đúng trong phạm vi | Từ chối ngoài phạm vi |
|---|---:|---:|
| MobileNet V2 với ánh xạ Smart Card hiện có | 2/16 | 7/8 |
| MobileNet V2 và đầu phân loại EVE | 5/16 | 6/8 |

Hai chỉ số của đầu EVE đều thấp hơn mốc nghiên cứu 85% và 95%. Trong thử nghiệm này, đầu EVE gợi ý đúng nhiều vật hơn và cũng nhận nhầm nhiều đối chứng hơn. Ảnh emoji có mức đa dạng hạn chế và khác ảnh chụp. EVE giữ Smart Card MobileNet V2 mặc định.

Chạy `node ai/vision/export_model.mjs` sau bước train để xuất manifest và trọng số Float32. Kịch bản xác minh bằng TensorFlow.js rằng trọng số đọc lại cho cùng logits với đầu phân loại đã huấn luyện. Khi tái sử dụng, tính embedding MobileNet V2, chuẩn hóa L2, nhân ma trận kernel, cộng bias, tính softmax và đối chiếu ngưỡng. App và APK bàn giao hiện dùng pipeline MobileNet V2 ổn định cho phụ huynh. [Dataset Card](DATASET_CARD.md) · [Số liệu và checksum](metrics.json)

Ở phép đo 3.8 trên ảnh chụp, MobileNet V2 gán đúng 2/6 mẫu trong phạm vi, còn đầu EVE bỏ qua cả sáu ở ngưỡng 0,4092. Cả hai bỏ qua 3/3 đồ vật ngoài phạm vi. Bộ ảnh kiểm tra gồm ba lớp và dành riêng cho đánh giá. [Nguồn ảnh](photos_manifest.json) · [Số liệu từng ảnh](photos_metrics.json)
