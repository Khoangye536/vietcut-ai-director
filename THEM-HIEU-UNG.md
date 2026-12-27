# Thêm hiệu ứng vào VietCut Studio 1.0 RC1

Các đường dẫn dưới đây tính từ thư mục chứa server.js. Sao lưu các tệp trước khi sửa và lưu bằng UTF-8. Ví dụ dưới đây chưa được bật trong ứng dụng.

## Nếu chỉ muốn thêm màu

Mở Kho hiệu ứng và nhập LUT .cube 3D có lưới từ 2 đến 65, miền 0 đến 1, tối đa 12 MB. Không cần sửa mã.

## Ví dụ tạo hiệu ứng Bạc màu

Dùng cùng mã desaturate ở cả ba bước. Không đổi mã cũ vì dự án đã lưu tham chiếu theo mã.

### 1. Đăng ký thẻ

Trong public/effects.js, tìm dòng chứa id:'vignette' trong EFFECTS. Chèn dòng này ngay phía trên.

~~~js
{id:'desaturate',name:'Bạc màu',cat:'retro',capcut:'Desaturate',defIntensity:.65,defSpeed:1,hasSpeed:false,badge:'Bạc màu'},
~~~

Kho hiệu ứng lấy danh sách qua public/fx-plan.js. Không cần viết thêm HTML cho thẻ này.

### 2. Xem trước bằng Canvas

Trong public/canvas-fx.js, hàm applySingleFx, tìm dòng chứa }else if(fx==='vignette'){. Chèn đoạn sau ngay phía trên. Giữ dòng cũ để đóng nhánh mới.

~~~js
  }else if(fx==='desaturate'){
   syncSize(scratch,w,h)
   ctxS.clearRect(0,0,w,h)
   ctxS.drawImage(targetCanv,0,0)
   ctx.save()
   ctx.clearRect(0,0,w,h)
   ctx.filter='grayscale('+inten+')'
   ctx.drawImage(scratch,0,0)
   ctx.restore()
~~~

inten là cường độ từ 0 đến 1. Với hiệu ứng động, dùng localT tính theo giây và spd là tốc độ.

### 3. Xuất MP4 bằng FFmpeg

Trong public/effects.js, hàm buildFFmpegClipGraph, tìm dòng chứa }else if(fx==='vignette'){. Chèn đoạn này ngay phía trên và giữ nguyên dòng cũ.

~~~js
   }else if(fx==='desaturate'){
    pushLinear(['eq=saturation='+dec(1-inten)])
~~~

engine.js và draft-render.js đều dùng hàm này. Chỉ dùng tên bộ lọc cố định và tham số số đã kiểm tra. Không ghép văn bản từ AI vào lệnh FFmpeg.

### 4. Cho AI nhận lệnh

Trong public/app.js, hàm promptEdit, chèn sau dòng const fxHits=[].

~~~js
 if(s.includes('bac mau'))fxHits.push('desaturate')
~~~

Trong server.js, tìm localPrompt và thêm 'bạc màu' vào mảng allowed. Không cần huấn luyện lại Qwen. Thử Lệnh nhanh trước rồi thử Gợi ý AI trên máy.

### 5. Kiểm thử

Chạy trong PowerShell ở thư mục VietCut-Hop-Nhat.

~~~powershell
node --check public/effects.js
node --check public/canvas-fx.js
node --check public/app.js
node --check server.js
node tests/manager.js
node tests/editor.js
node tests/fx.js
~~~

Đợi xuất video xong, dừng máy chủ cũ bằng Ctrl+C trong cửa sổ máy chủ. Mở Mo-VietCut.cmd và tải lại trang bằng Ctrl+F5.

1. Chọn Hoàng hôn trong dự án mẫu rồi tìm Bạc màu ở Kho hiệu ứng.
2. Kiểm tra 0% giữ màu gốc, 50% giảm màu và 100% đen trắng. Dùng Xem bản gốc để đối chiếu.
3. Thử Hủy, Áp dụng và Hoàn tác. Thử trên V1, lớp phụ và khi ghép với Viền tối.
4. Xuất 5 giây ở 720p. So cùng khung hình với bản xem. Canvas và FFmpeg có thể khác nhẹ về độ sáng.
5. Nếu chỉ thấy khi xem, kiểm tra bước 3. Nếu chỉ thấy khi xuất, kiểm tra bước 2. Các kiểm thử chung không thay thế việc xem thử hiệu ứng mới.

## Tạo chuyển cảnh

Lấy Trượt xuống làm mẫu. Tìm id:'slidedown' trong TRANSITIONS của public/effects.js và trans==='slidedown' trong public/canvas-fx.js.

- Đặt mã mới, tên, xfade và defDur. Tra bộ lọc trên máy bằng ffmpeg -hide_banner -h filter=xfade.
- Trong Canvas, ghép ảnh a và b theo tiến độ p từ 0 đến 1. Kiểm tra đầu, giữa và cuối.
- Thử hai đoạn dài ít nhất 3 giây trên V1. computeOverlap có thể rút ngắn chuyển cảnh nếu đoạn nguồn quá ngắn.
- Để nhận diện tên khác khi đọc dự án CapCut, thêm tên tương ứng trong suggest ở draft.js rồi chạy node tests/draft.js.

## Mẫu yêu cầu để nhờ AI viết thêm

Tên hiệu ứng …
Dùng cho một đoạn, lớp phụ hay điểm nối …
Hình ảnh lúc bắt đầu, giữa và kết thúc …
Cường độ, tốc độ và thời lượng mặc định …
Ảnh hoặc video tham khảo …
Cần xem trước, xuất MP4, hoàn tác và kiểm thử đối chiếu hai bản.