# Ổn định API, tốc độ quét và gỡ thương hiệu — V5.3.2

## Ý định và lý do

Người dùng gặp đồng thời: sai đáp án, không tự gọi AI khi đổi câu, không có thông báo nổi, và tra cứu/phản hồi quá chậm. Mục tiêu ưu tiên là sửa luồng gọi API và độ trễ, sau đó gỡ toàn bộ phần thương hiệu và cho tắt menu tool không cần tải lại trang.

## Cách tiếp cận đã cân nhắc

1. Chỉ tăng số lần retry: làm chậm hơn, không sửa nguyên nhân. Loại.
2. Chỉ tắt Auto AI khi gặp lỗi: mất tính năngAuto. Loại.
3. **Chọn:** sửa trạng thái theo dõi (dùng trạng thái đang chạy thay vì công tắc), tối ưu quét DOM bằng cache theo chữ ký, siết đối khớp ngân hàng, rút ngắn prompt/phục hồi, rồi gỡ thương hiệu và thêm nút tắt. Phù hợp vì xử lý đúng gốc rễ từng triệu chứng.

## Quyết định thiết kế

- `following()` dùng `!bridge()?.running()`; công tắc Auto AI bật nhưng đã STOP vẫn tự tra và hiện toast. Tạm ngưng đúng trong lúc Auto đang chạy.
- Cache `findLiveBlocks`/`extractCurrentLive` theo `questionSignature` + pathname + số câu; invalidate trên mutation/scroll/kết thúc Auto. Debounce quét giảm còn ~20ms; bỏ giải nén ảnh khi prompt fast không dùng ảnh.
- Bank-first chỉ chấp nhận khớp gần chính xác (nâng ngưỡng tương đồng và yêu cầu cùng cấu trúc đáp án). Khi đối khớp mờ không chắc, gọi AI thay vì dùng đáp án nghi ngờ. Giữ cache đã xác minh.
- Phục hồi đáp án: một lần gọi bổ sung khi thiếu nội dung cuối, không chạy lại khi đã có đáp án rõ. Giữ quota/cooldown/AbortController hiện có.
- Gỡ thương hiệu: xoá lượt nạp `display.js` từ `toolbuffban`, xoá liên kết admin/demo khỏi `index.html`, bỏ nhãn QUOZZ/HTTP-Referer/X-Title khỏi tool và cập nhật README. Không xoá file nguồn V4 gốc.
- Nút “Tắt tool” trong bảng AI: đóng bảng AI và menu V4, hủy yêu cầu đang chờ, xóa toast; không reload trang. Phím tắt `Esc` làm cùng việc.

## Không làm

Không đổi `main` hay `legacy-v3/v3-new.js` trực tiếp; mọi hook nằm trong `tools/build-v5.mjs`. Không gửi API Key lên máy chủ trung gian. Không tự nộp bài ngoài luồng V4 đã duyệt.

## Phạm vi

Sửa `ai-core.js`, `ai-ui.js`, `auto-ai.js`, `index.html`, `tools/build-v5.mjs`, kiểm thử, tài liệu, bundle và bookmarklet. Phát hành tag `v5.3.2` trên `v5-ai`.
