# Biên bản kiểm thử VietCut Director

## Phạm vi và quy trình

Dựa trên bản Studio + Coach hợp nhất. Áp dụng quy trình viết kiểm thử trước, xác định tiêu chí đánh giá và rà soát sau thay đổi từ bộ ECC cục bộ (affaan-m/ECC, 40de59afeb0e345d880c9847ee7e4abaf77a918e). Bộ ECC gồm các tài liệu quy trình, không phải mô hình nhận dạng video. Phân tích chạy bằng FFmpeg và JavaScript. Mã Director không yêu cầu dịch vụ bên ngoài.

Bài thử ban đầu dừng ở bước nạp vì chưa có director-core. Sau khi bổ sung phần xử lý, 6/6 bài thử chuyên biệt đã đạt với Node.js 26.13.0 trên Windows, gồm cả phân tích tệp thật do FFmpeg sinh và xuất MP4 sau khi tách đoạn.

| Phép thử | Kết quả |
|---|---|
| Nhận diện chuyển động tăng trên chuỗi khung kiểm soát | Đạt |
| Lọc dữ liệu hồ sơ, nhịp trung vị và giới hạn thông số | Đạt |
| Điểm ưu tiên thay đổi theo phản hồi và giới hạn số mốc | Đạt |
| Cắt đoạn đã trim ở tốc độ 2×, giữ mối nối cuối và không dùng chung mảng hiệu ứng | Đạt |
| Khung hình tĩnh, không có tiếng, hủy tác vụ và từ chối đầu vào sai | Đạt |
| Đổi cảnh ở giây 3 và 6, khoảng lặng giây 4–5, cắt đầu 1 giây và xuất video 3,5 giây có tiếng ở tốc độ 2× | Đạt |
| 12 bộ hồi quy, gồm Studio, Coach, API, bản dựng, âm thanh, lớp và xuất đến 4K | Đạt qua bộ điều hợp kiểm thử trong bộ nhớ |
| Chrome với video gameplay 1080p, 62 giây | Đạt, 20 gợi ý mặc định. Bỏ 1 mốc, tách 19 mốc, giữ nguyên thời lượng V1, hoàn tác, làm lại, lưu, tải lại và xóa hồ sơ |
| Chrome với video mẫu | Đạt, không tự tạo mốc khi thiếu tín hiệu. Chia đều thủ công và hủy hoạt động đúng |
| Máy chủ qua TCP và mở bằng tệp CMD | Chưa xác minh trong môi trường thử nghiệm do kết nối 127.0.0.1 trả về EACCES |

## Điều chỉnh sau thử nghiệm

Ở lượt chạy đầu với video gameplay, 16/20 mốc do âm thanh chi phối. Sau khi giới hạn điểm tối đa của tín hiệu âm thanh, 20 mốc gồm 13 đổi cảnh, 6 lần tăng âm lượng và 1 thay đổi chuyển động. Đây là phân bố tín hiệu trên một video. Chưa đo độ chính xác với người dựng, mức tiết kiệm thời gian hoặc chất lượng nghệ thuật.

Kiểm tra độ phủ bằng Node trên director-scan.js và director-core.js đạt 99,27% dòng và 92,55% nhánh. Độ phủ ký tự của director-ui.js trong Chrome theo phạm vi thực thi V8 đạt 95,1% ở bài thử gameplay và 90,8% ở bài thử mẫu. Các số liệu chỉ áp dụng cho phần mã được nêu.

Kiểm tra cú pháp JavaScript đạt. Không có cấu hình build, TypeScript hay lint riêng trong bản gốc. Đã rà các tệp thay đổi với mẫu khóa thông dụng, không có kết quả khớp. Đây chỉ là kiểm tra giới hạn. Đã kiểm tra danh sách thay đổi so với mã nguồn gốc, không chép thư viện cá nhân, tệp xuất, cache hoặc mô hình dung lượng lớn.

Lần chạy hồi quy qua TCP đạt 10/12 bộ. Hai bộ kiểm tra máy chủ không kết nối được. Ở lần chạy lại, VD_OFFLINE=1 chuyển yêu cầu kiểm thử đến cùng hàm xử lý trong tiến trình Node, gồm kiểm tra quyền, đọc tệp, tải video, phân tích và xuất bằng FFmpeg. Chrome chạy thật qua Playwright với cùng bộ điều hợp. Bộ điều hợp chỉ được nạp trong tests. Ứng dụng bình thường vẫn mở máy chủ cục bộ như trước.
