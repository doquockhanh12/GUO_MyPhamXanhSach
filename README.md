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
- Máy chủ tính lại số tiền và đọc lại giá, tình trạng bán cùng tồn khả dụng trước khi gửi yêu cầu. Chỉ những lựa chọn còn hàng mới được đặt.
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
| `ODOO_STOCK_MODE` | Mặc định `auto` đọc tồn cho các mã được theo dõi. `required` yêu cầu tồn hợp lệ trước khi nhận yêu cầu đặt hàng. `off` dùng trạng thái của danh mục |
| `ODOO_DB` | Tên cơ sở dữ liệu khi máy chủ yêu cầu chọn dữ liệu qua tiêu đề X-Odoo-Database |
| `ODOO_API_KEY` | Tùy chọn. Dùng JSON-2 để nhập cơ hội qua `crm.lead/load`, đồng thời đọc giá nếu không khai báo khóa giá riêng |

Biểu mẫu Odoo dùng các trường `contact_name`, `phone`, `name`, `description` và email tùy chọn `email_from`. Không đổi biểu mẫu sang gửi email. API kiểm tra đúng loại form trước khi ghi.

### Giá và tồn kho

Máy chủ đọc giá VND, quyền bán và số lượng khả dụng (`free_qty`) theo tham chiếu nội bộ từ Odoo. Với sản phẩm đã bật **Track Inventory**, số lượng khả dụng từ 1 trở lên hiển thị **Còn hàng**. Mã chưa bật theo dõi tồn dùng tình trạng trong danh mục. Số lượng tồn chi tiết chỉ dùng để kiểm tra giỏ hàng trên máy chủ.

Trong **Odoo → Trang web → Thương mại điện tử → Sản phẩm**, chế độ Kanban có nhãn cho mã được theo dõi. **Hết hàng** là dưới 1 đơn vị khả dụng, **Sắp hết hàng** là 1 đến 5 đơn vị nguyên và **Còn hàng** là từ 6 đơn vị. Nhãn được tính khi tải trang qua chế độ xem kế thừa **GUO · Tình trạng tồn kho**.

Để bắt đầu theo dõi một mã, mở đúng **Tham chiếu nội bộ**, bật **Track Inventory** và ghi nhận số lượng đã kiểm kê hoặc đã nhập kho có chứng từ. Dùng mã hiện tại khi nhập hàng loạt để tránh tạo bản ghi trùng. Yêu cầu từ cửa hàng được lưu vào CRM để xử lý. Tồn kho thay đổi theo nghiệp vụ trong Odoo, ví dụ khi nhân viên xác nhận đơn bán.

### Kiểm tra đồng bộ

Mỗi máy chủ Vercel dùng lại kết quả đọc Odoo trong 60 giây. Trang đang mở kiểm tra giá và tồn kho mỗi phút, khi người dùng quay lại trang hoặc khi kết nối mạng trở lại. Lượt làm mới cập nhật danh sách, quy cách đang chọn và giỏ hàng.

Mở [trạng thái và giá công khai](https://guo-my-pham-xanh-sach.vercel.app/api/prices) để kiểm tra. Trường `checkedAt` ghi thời điểm kiểm tra theo UTC, `synced` đếm mã khớp duy nhất có giá VND hợp lệ và `total` đếm toàn bộ mã. `stockReadable` cho biết Odoo có trả về dữ liệu kho, còn `stockSynced` đếm mã đang theo dõi và có số lượng hợp lệ.

| Giá trị `source` | Ý nghĩa |
| --- | --- |
| `odoo` | Tất cả mã đã được đối chiếu với Odoo |
| `partial` | Một phần mã bị thiếu, trùng hoặc chưa có giá hợp lệ. Đối chiếu tham chiếu nội bộ trong Odoo |
| `local` | Dùng bảng giá dự phòng. Nếu `checkedAt` trống, kiểm tra cấu hình. Nếu đã có thời điểm kiểm tra, xem nhật ký Vercel theo cụm `[GUO prices]` |

Khi cần thay khóa, tạo khóa mới trong **Odoo → Tùy chọn của tôi → Bảo mật**, cập nhật biến bí mật `ODOO_PRICES_API_KEY` cho Production và triển khai lại. Xác minh số mã đồng bộ rồi thu hồi khóa cũ.

### Tài khoản khách hàng

Mục **Tài khoản** mở trang đăng ký, đăng nhập, khôi phục mật khẩu và cổng khách hàng trên Odoo. Odoo quản lý mật khẩu, phiên đăng nhập và hồ sơ. Báo giá đã gửi hoặc đơn bán đã xác nhận xuất hiện trong cổng khi nhân viên gắn đúng khách hàng trên Odoo.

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
