# VietCut Director trên Windows

Bản Studio + Coach độc lập. Giải nén toàn bộ thư mục vào ổ đĩa còn trống rồi mở **Mo-VietCut.cmd**. Cần Node.js 20 trở lên, FFmpeg và FFprobe trong PATH. Giữ cửa sổ máy chủ mở. Bản này có thư viện và dự án riêng, không ghi đè bản cũ. Nhập tệp từ vị trí gốc để tránh tạo bản sao lớn khi kéo thả.

## Thử với một video

1. Chọn **Dự án → Dự án mới**. Nhập một video có nhiều cảnh, đưa vào hàng chính V1 rồi chọn đoạn.
2. Mở **Dựng tự động → Phân tích điểm cắt**. Chờ phân tích hình và tiếng. Bạn có thể hủy tác vụ.
3. Bấm thời gian để xem khoảng 1,25 giây trước và sau mốc ở tốc độ đã đặt. Đồng hồ trong danh sách chỉ thời gian trên V1. Bên dưới trình xem là thời gian tương ứng trong tệp gốc. Bản xem nguồn chưa có hiệu ứng, phụ đề hay lớp phủ.
4. Chọn nhịp và bộ lọc trước khi đánh dấu. Đổi một trong hai sẽ lập lại danh sách. **Chia đều theo nhịp** là lựa chọn thủ công khi ít tín hiệu. Với video mẫu ít đổi cảnh, thử nhịp nhanh 1,5 giây.
5. Bỏ chọn mốc không cần. Nếu muốn lưu phản hồi, bật **Ghi nhớ lựa chọn trên máy**. Bấm **Tách tại … điểm** để giữ toàn bộ nội dung và tạo các đoạn có thể chỉnh riêng. Ctrl+Z hoàn tác cả lần tách, Ctrl+Y làm lại. Đóng bằng dấu × để bỏ qua toàn bộ.
6. Nếu bỏ chọn tất cả mốc phân tích và bật ghi nhớ, dùng **Lưu phản hồi** để báo rằng các mốc này chưa phù hợp mà không tách đoạn.

## Dùng lại phong cách

- Chọn một đoạn V1 đã chỉnh màu, mở **Dựng tự động → Bộ nhớ phong cách → Lấy từ V1**. VietCut lấy độ sáng, tương phản, bão hòa, nhiệt độ màu, sắc thái và tối đa bốn hiệu ứng đã xếp. LUT riêng, chuyển cảnh, chữ, âm thanh và nội dung clip không nằm trong hồ sơ.
- Từ hai đoạn trở lên, độ dài trung vị trên V1 gợi ý nhịp mới. Sửa trong khoảng 1–12 giây và chọn **Lưu phong cách**. Một hồ sơ dùng chung cho bản cài này.
- Ở dự án khác, chọn đoạn V1 rồi bấm **Áp dụng cho đoạn** để thay các thông số màu và chồng hiệu ứng. Có thể hoàn tác. Tách đoạn và áp dụng màu là hai thao tác riêng.
- Khi bật học, xác nhận điểm cắt sẽ cộng số lần chọn và bỏ theo từng loại tín hiệu. Những lần sau, các loại thường được chọn có trọng số cao hơn. Mốc chia đều không tham gia học. Tắt học để ngừng ghi mới. Xóa bộ nhớ để xóa cả hồ sơ và đưa nhịp về 3 giây. Ctrl+Z chỉ hoàn tác thay đổi trên timeline.
- Hồ sơ ở data/director-style.json trong thư mục ứng dụng. Chỉ chứa thông số và thống kê. Video và đường dẫn nguồn vẫn do thư viện dự án thông thường quản lý. Nên dùng một cửa sổ để sửa hồ sơ.

## Giới hạn

Director dùng FFmpeg cục bộ và quy tắc xếp hạng thích nghi. Không cần API hay tải mô hình. Các mô hình Qwen, Whisper và dữ liệu cá nhân của bản cũ không nằm trong gói. Phân tích một đoạn V1 từ 0,5 giây đến 60 phút. Ảnh tĩnh, lớp phụ và nhạc nền ngoài đoạn không được phân tích. Mỗi dự án tối đa 60 đoạn V1 theo giới hạn hiện tại của bộ xuất.

Phân tích lấy 8 mẫu hình mỗi giây và đo mức tiếng mỗi 50 ms. Mốc làm tròn ở 30 fps. Đèn chớp, chuyển động camera và nhạc lớn có thể tạo gợi ý sai. Chưa nhận biết ý nghĩa câu thoại, tình huống hài hay cao trào. Xem lại các điểm cắt và kiểm tra bản xuất, nhất là với hiệu ứng chuyển động, mờ đầu/cuối hoặc âm thanh xử lý riêng vì chúng có thể khởi động lại ở đầu mỗi đoạn. Bộ lọc bảo vệ vùng chồng chuyển cảnh có thể loại bỏ các mốc gần biên.

## Kiểm thử lại

Trong thư mục này, chạy `node tests/director.js` để thử phần mới hoặc `node tests/run.js` để chạy bộ hồi quy. Bài thử Chrome tùy chọn cần Chrome và Playwright trong đường dẫn mô-đun Node. Chạy `node tests/director-browser.js` với mẫu có sẵn, hoặc thêm đường dẫn MP4 có âm thanh và nhiều lần đổi cảnh làm đối số. Dùng PowerShell `$env:VD_OFFLINE='1'` trước khi chạy thử để dùng trình xử lý yêu cầu trong bộ nhớ khi máy chặn kết nối vòng lặp. Chế độ này chỉ dành cho bài thử.
