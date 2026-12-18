# GUO · Mỹ phẩm xanh sạch

[Website GUO](https://guo-my-pham-xanh-sach.vercel.app/) là cửa hàng thực hành của đồ án EC213. Giao diện Next.js và API chạy trên Vercel. Odoo quản lý danh mục đã nhập và tiếp nhận yêu cầu của khách. Google Analytics 4 (GA4) đo hành vi khi khách đồng ý.

## Chạy ứng dụng

Dùng Node.js 24 hoặc mới hơn. Chạy từ thư mục gốc.

```sh
npm ci
npm run dev
```

Mở http://localhost:3000. Sao chép `.env.example` thành `.env.local` nếu cần kết nối hệ thống thử nghiệm. Với cấu hình trống, có thể duyệt hàng và thao tác giỏ. Hệ thống không gửi dữ liệu cho GA4 hay CRM và không báo thành công giả khi gửi biểu mẫu.

| Lệnh | Chức năng |
| --- | --- |
| `npm test` | Kiểm tra danh mục, quyền riêng tư, thống kê, xác thực yêu cầu và hai cách kết nối Odoo bằng dữ liệu giả lập |
| `npm run typecheck` | Kiểm tra TypeScript |
| `npm run build` | Chạy kiểm thử trước khi dựng ứng dụng |
| `npm start` | Chạy bản đã dựng |

## Từ cửa hàng đến Odoo

- 73 sản phẩm gốc có 164 lựa chọn trong `data/catalog.json`. Mỗi lựa chọn tương ứng một bản ghi `product.template` ở Odoo. Tham chiếu nội bộ `default_code` trùng `variant.id` và `item_id` trên GA4. Ví dụ, Body Oil có mã phân tích GUO-42129, chai 50 ml là 42129-V42386 và chai 150 ml là 42129-V42387.
- Máy chủ tính lại số tiền, kiểm tra giá đã hiển thị, mã hàng, số lượng và trạng thái. Chỉ những lựa chọn còn hàng mới được đặt. Dữ liệu ban đầu gồm 105 lựa chọn còn hàng, 48 cần kiểm tra và 11 hết hàng.
- `POST /api/request` nhận yêu cầu tư vấn hoặc yêu cầu đặt hàng chờ xác nhận. Máy chủ chỉ trả mã GUO khi Odoo xác nhận đã ghi nhận. Từ **CRM → Quy trình**, bỏ bộ lọc **My Opportunities** nếu cần xem cơ hội chưa phân công, rồi tìm theo mã GUO. Đội phụ trách kiểm tra hàng, phí giao và thông tin khách trước khi lập báo giá hoặc đơn bán.
- Website không thu tiền. Một yêu cầu vào CRM chưa phải doanh thu. Khi không nhận được xác nhận sau khi đã gửi, đối chiếu mã trước khi gửi lại. Chế độ biểu mẫu gộp các lần gửi cùng mã trong 15 phút trên cùng phiên máy chủ. Chế độ JSON-2 dùng ID bên ngoài để nhận diện yêu cầu giữa các phiên.

## Cấu hình Vercel

Chỉ đặt các biến của cửa hàng thật trong môi trường Production. Sau khi thay đổi biến, triển khai lại. Nhánh triển khai là `main`. Không lưu khóa trong mã nguồn, nhật ký, hoặc biến bắt đầu bằng `NEXT_PUBLIC_`.

| Biến | Cách dùng |
| --- | --- |
| `NEXT_PUBLIC_GA_ID` | Mã đo lường công khai của luồng web GA4. Để trống khi không đo |
| `ODOO_URL` | Địa chỉ gốc HTTPS của cơ sở dữ liệu Odoo, không thêm đường dẫn quản trị |
| `ODOO_FORM_PATH` | Đường dẫn công khai của trang có biểu mẫu **Tạo cơ hội** cho `crm.lead`. Trang GUO dùng `/tư-vấn` |
| `ODOO_PRICES_API_KEY` | Tùy chọn. Khóa bí mật chỉ đọc sản phẩm qua JSON-2, vẫn dùng biểu mẫu để nhận yêu cầu |
| `ODOO_DB` | Tên cơ sở dữ liệu khi máy chủ yêu cầu chọn dữ liệu qua tiêu đề X-Odoo-Database |
| `ODOO_API_KEY` | Tùy chọn. Dùng JSON-2 để nhập cơ hội qua `crm.lead/load`, đồng thời đọc giá nếu không khai báo khóa giá riêng |

Biểu mẫu Odoo dùng các trường `contact_name`, `phone`, `name`, `description` và email tùy chọn `email_from`. Không đổi biểu mẫu sang gửi email. API kiểm tra đúng loại form trước khi ghi.

**Giá và tồn kho.** Khi có quyền API, máy chủ gọi `product.template/search_read` theo mã hàng và lưu kết quả 60 giây. Giá VND, trạng thái lưu trữ và cho phép bán được kiểm tra ở cả trang hiển thị lẫn lúc gửi. Không đọc số lượng kho. Nếu chưa cấp quyền hoặc máy chủ không phản hồi, ứng dụng dùng bảng giá trong mã nguồn. Cần xác nhận lại giá và hàng trong Odoo khi tiếp nhận yêu cầu. Không tự nhập lại tệp dữ liệu dưới mã ngoài khác vì sẽ tạo bản ghi trùng.

### Kiểm tra đồng bộ giá

Mỗi máy chủ Vercel dùng lại kết quả đọc Odoo trong 60 giây. Trang đang mở kiểm tra bảng giá mỗi phút và khi người dùng quay lại sau thời gian dài. Khi đồng bộ đầy đủ, trang cập nhật danh sách, quy cách đang chọn và giỏ hàng. Lượt làm mới tự động không tạo sự kiện xem sản phẩm mới.

Mở [trạng thái và giá công khai](https://guo-my-pham-xanh-sach.vercel.app/api/prices) để kiểm tra. Trường `checkedAt` ghi thời điểm kiểm tra theo UTC, `synced` đếm mã khớp duy nhất có giá VND hợp lệ, `total` đếm toàn bộ mã. Dữ liệu chỉ chứa các trường dành cho cửa hàng.

| Giá trị `source` | Ý nghĩa |
| --- | --- |
| `odoo` | Tất cả mã đã được đối chiếu với Odoo |
| `partial` | Một phần mã bị thiếu, trùng hoặc chưa có giá hợp lệ. Đối chiếu tham chiếu nội bộ trong Odoo |
| `local` | Dùng bảng giá dự phòng. Nếu `checkedAt` trống, kiểm tra cấu hình. Nếu đã có thời điểm kiểm tra, xem nhật ký Vercel theo cụm `[GUO prices]` |

Khóa chỉ đọc có thời hạn. Trước khi khóa hết hạn, tạo khóa chỉ đọc mới trong **Odoo → Tùy chọn của tôi → Bảo mật**, cập nhật biến bí mật `ODOO_PRICES_API_KEY` cho Production và triển khai lại. Xác minh số mã đồng bộ rồi thu hồi khóa cũ. Không dùng biến có tiền tố `NEXT_PUBLIC_` cho khóa.

## Đọc hành vi trong Google Analytics

Trong **Khám phá → GUO | Sản phẩm và mối quan tâm**, dùng cùng một khoảng thời gian khi so sánh các thẻ. Mặc định là 28 ngày trọn vẹn gần nhất. Dùng **Thời gian thực** nếu kiểm tra dữ liệu vừa gửi.

| Thẻ | Sự kiện | Cách đọc |
| --- | --- | --- |
| Sản phẩm được xem | `guo_product_view` | Xếp theo Tổng số người dùng để hạn chế ảnh hưởng của lượt xem lặp. Đổi dung tích không làm tăng lượt xem sản phẩm gốc |
| Chủ đề đã mở | `guo_interest` | Đếm lần đầu mở mỗi mục trong một lần xem sản phẩm, gồm giá, thành phần, công dụng, ưu đãi và giao hàng khi có |
| Ưu tiên tự chọn | `guo_priority` | Tỷ trọng câu trả lời theo chủ đề trong số người tự nguyện trả lời cho sản phẩm. Mỗi thẻ trình duyệt chỉ trả lời một lần cho mỗi sản phẩm trong phiên |
| Lọc và sắp xếp giá | `guo_price_tool` | Xem khoảng ngân sách hoặc thứ tự sắp xếp áp dụng cho cả danh mục |
| Yêu cầu về CRM | `generate_lead` | Tách `consultation` và `order`. Kiểm tra lại trên CRM vì người từ chối đo lường vẫn gửi được yêu cầu |

Ba chiều tùy chỉnh ở phạm vi sự kiện là `guo_product`, `guo_name` và `guo_topic`. Các mã `price`, `ingredients`, `benefits`, `reviews`, `promotion`, `shipping` và `other` mô tả chủ đề. Các mức giá tính bằng VND dùng `range_under_150k`, `range_150k_300k`, `range_300k_500k` và `range_from_500k`. Khoảng có hai đầu bao gồm mức thấp và loại trừ mức cao. Sắp xếp tăng và giảm dùng `sort_asc` và `sort_desc`.

Báo cáo thương mại điện tử sử dụng `select_item`, `view_item`, `add_to_cart`, `remove_from_cart` và `begin_checkout`. Đổi lựa chọn tạo `guo_variant_change` và một lần xem biến thể. Frontend không phát `purchase` khi gửi yêu cầu.

Việc mở mục giá cho thấy khách muốn đọc giá. Khi đánh giá yếu tố quyết định, so sánh với câu trả lời tự nguyện và tỷ lệ thêm giỏ của cùng nhóm sản phẩm. Chỉ so sánh mục có hiển thị cho nhóm đó. Không suy rộng từ một phiên kiểm thử.

## Dữ liệu và quyền riêng tư

Google Analytics chỉ khởi chạy sau khi đồng ý. Có thể thay đổi ở **Quyền riêng tư** cuối trang. Tên, email, điện thoại, địa chỉ, lời nhắn và chuỗi tìm kiếm không được đưa vào sự kiện phân tích. Giỏ hàng được lưu tại trình duyệt bằng mã và số lượng.

## Ảnh sản phẩm

Thư mục `public/products` chứa 156 ảnh từ [danh mục GUO](https://guo.vn/san-pham). Ảnh bìa của 73 sản phẩm có chiều rộng từ 960 đến 2.000 px. Danh sách, kết quả tìm kiếm và giỏ hàng dùng Next.js Image để chọn kích thước theo màn hình. Trang chi tiết và trình phóng to dùng trực tiếp ảnh gốc lưu cùng website. Hình minh họa Body Oil chỉ dùng ở banner trang chủ.

Khi thay ảnh, lưu tệp mới vào `public/products` và ghi nguồn vào `data/photo-sources.json`. Trong `data/catalog.json`, dùng `images[0]` cho ảnh bìa, các ảnh kế tiếp cho thư viện và `variants[].image` cho từng lựa chọn. Có thể dùng chung ảnh bìa cho những mã không có ảnh riêng. Ưu tiên ảnh không in giá vì giá bán được đọc từ Odoo. Chạy `npm test` để kiểm tra đường dẫn của mọi lựa chọn.
