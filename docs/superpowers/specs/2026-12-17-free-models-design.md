# Model miễn phí trên mọi nhà cung cấp — V5.3.1

Mục tiêu: người dùng dán key rồi chủ động chọn model trước khi gửi chat, không vô tình dùng GPT trả phí. Áp dụng cho Groq, OpenRouter, xKiro, Gemini, OpenAI và OpenAI-compatible tự nhập.

## Approaches

Chỉ hiện miễn phí sẽ ẩn các model chưa rõ giá. Chỉ hiện toàn bộ khó tìm model phù hợp. Người dùng chọn kết hợp: mặc định hiện tất cả với nhóm Miễn phí ở đầu và bộ lọc Chỉ miễn phí. Các nhóm còn lại là Chưa rõ giá và Trả phí.

Tải danh sách khi nhập xong key, cho tải lại thủ công. Đổi key, nhà cung cấp hoặc Base URL làm mất hiệu lực kết quả cũ. Không gửi key khi đang sửa URL. Không tự lưu key hay thử từng model. Chọn từ danh sách hoặc nhập tay; giữ model đã lưu rõ ràng. Không ngầm dùng model mặc định cho chat khi bỏ trống.

Phân loại theo thông tin giá hoặc nhóm truy cập của API; thiếu thông tin là chưa rõ. Danh mục chung không bảo đảm quyền của key hay hạn mức. Chỉ dùng bookmarklet; lỗi CORS vẫn cần Base URL tương thích.
