# V5.2 — Auto AI trên câu đang xem

## Mục tiêu

Giảm thời gian chờ khi chuyển câu, cho phép tự chọn trên bài từng câu và bài cuộn, dùng lại kết quả ngay trong ngân hàng V4.

## Phương án

Người dùng chọn lưu ngay, gắn nhãn AI chưa xác minh. Đợi chấm đúng sẽ làm chậm việc dùng lại; tách kho sẽ cần thêm thao tác chuyển dữ liệu.

Đề xuất dùng luồng theo dõi câu của V5 thay vì vòng lặp V4 vốn có thể tự nộp. Bổ sung điểm kết nối trong bản build V5 cho menu, khóa và ngân hàng; giữ tệp V4 gốc.

## Hành vi

- AUTO → Chỉ hiện đáp án (mặc định) / Auto AI – tự chọn. Dùng khóa Auto hiện có. Khi bật, xử lý ngay câu đang xem và các câu tiếp theo; tạm ngưng Auto V4. Dừng hoặc khóa lại hủy thao tác đang chờ. Người dùng tự chuyển câu và nộp.
- Đọc riêng câu đang xem, giảm chờ ổn định, tra ngân hàng → cache → AI trả ngắn; xem lời giải theo yêu cầu. Giữ thông báo trong suốt.
- Kiểm tra lại câu và điều khiển trước khi chọn trắc nghiệm, đúng/sai hoặc điền câu ngắn. Bỏ qua nếu đã có bài làm, câu đã đổi hoặc đáp án không rõ.
- Chỉ lưu kết quả AI sau khi xác nhận đã chọn/điền thành công. Gắn nhãn AI chưa xác minh, không ghi đè hoặc nhân đôi. Khi Azota cho biết đáp án đó sai, loại bản AI và cache tương ứng. Câu có kết quả chính thức khớp được xác minh.
- Kiểm thử độ trễ cục bộ, đổi câu nhanh, tương tác, lưu, đối chiếu và hồi quy V4. Phát hành trên `v5-ai` và kiểm tra bookmarklet qua CDN.
