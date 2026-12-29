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
- GUO gửi trực tiếp tới Odoo qua `POST /api/request` trên máy chủ GUO. Việc gửi yêu cầu, tra cứu giá và kiểm tra kho hoạt động độc lập với WordPress và WooCommerce. Các đơn cũ có mã `WC-` vẫn giữ nguyên nguồn gốc trong Odoo.
- **Tư vấn** tạo Lead trong CRM. Họ tên, email, điện thoại và lời nhắn lần lượt vào `contact_name`, `email_from`, `phone` và `description`. Yêu cầu tư vấn có dòng đặt hàng bị từ chối trước khi gửi đi.
- **Đặt hàng** gửi thêm `x_guo_buyer_name`, `x_guo_buyer_email`, `x_guo_ship_to` và `x_guo_items`. Mỗi dòng hàng gồm mã SKU, số lượng, đơn giá, phân cách bằng dấu `|`. Nếu một dòng sai giá hoặc thiếu hàng, GUO từ chối cả đơn. Khi tiếp nhận đơn, Odoo cấp mã đơn bán dạng `S00001`. Web đọc đúng mã này theo khóa gửi đơn và email đã xác minh. Lịch sử đơn, lịch sử Lá, email và phiếu giao GUO cùng dùng mã đơn bán. Khóa `GUO-…` vẫn dùng để đối soát và chống trùng. Nếu việc đọc mã bị gián đoạn sau khi nhận đơn, khách xem trong Đơn hàng, không gửi lại. API phân công hỗ trợ cả mã ngắn và khóa cũ.
- Trong **CRM → Đơn website GUO**, tìm theo mã yêu cầu. Kiểm tra tên khách, email, địa chỉ, SKU, số lượng và giá đã chuyển sang Odoo. Quản trị viên phân công đơn, sau đó nhân viên được giao xác nhận. Khi kiểm thử, đối chiếu cơ hội với trạng thái Won sau xác nhận, rồi kiểm tra tồn kho và lịch sử Lá sau khi hoàn tất giao hàng.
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

Trong **Odoo → Trang web → Thương mại điện tử → Sản phẩm**, mở đúng **Tham chiếu nội bộ** để chỉnh hai ngưỡng cho từng mã. Nhập số nguyên không âm và đặt ngưỡng sắp hết hàng cao hơn ngưỡng hết hàng.

| Trường trên sản phẩm | Mặc định | Cách sử dụng |
| --- | --- | --- |
| Ngưỡng hết hàng (`x_guo_stock_stop`) | 0 | Số đơn vị giữ lại khi nhận yêu cầu đặt hàng trên website GUO |
| Ngưỡng sắp hết hàng (`available_threshold`) | 5 | Mức cảnh báo trên Kanban Odoo. Giữ tắt **Show Available Qty** nếu dùng thêm cửa hàng Odoo |

Khi bật **Track Inventory**, Odoo tính trường `product.template.x_guo_stock_state` tại thời điểm đọc từ số đơn vị nguyên khả dụng (`free_qty`) và hai ngưỡng do người quản lý đặt. Ngưỡng hết hàng được xét trước, kể cả khi hai ngưỡng bằng nhau hoặc nhập ngược. Nếu ngưỡng cảnh báo không cao hơn ngưỡng hết hàng thì mã đó không có khoảng **Sắp hết hàng**.

| Giá trị API Odoo | Trạng thái nội bộ | Điều kiện |
| --- | --- | --- |
| `out` | Hết hàng | Khả dụng bằng hoặc dưới ngưỡng hết hàng |
| `low` | Sắp hết hàng | Khả dụng trên ngưỡng hết hàng và không vượt ngưỡng cảnh báo |
| `in` | Còn hàng | Khả dụng vượt cả hai ngưỡng |
| `false` | Chưa theo dõi | Chưa bật **Track Inventory** cho mã này |

Để đọc trạng thái riêng của một mã, hệ thống nội bộ có quyền đọc sản phẩm gửi `POST /json/2/product.template/search_read` đến Odoo với khóa Bearer chỉ lưu trên máy chủ. Yêu cầu dưới đây tra cứu chai Body Oil 50 ml.

```json
{
  "domain": [["default_code", "=", "42129-V42386"]],
  "fields": ["default_code", "is_storable", "x_guo_stock_state"]
}
```

Website GUO chỉ hiển thị **Còn hàng** và **Hết hàng**. Máy chủ làm tròn xuống số lượng khả dụng và ngưỡng giữ lại, tính phần được đặt bằng số khả dụng trừ phần giữ lại, tối thiểu bằng 0. Ví dụ, nếu còn 7 đơn vị, giữ lại 2 và cảnh báo ở 10, Kanban ghi **Sắp hết hàng**, website ghi **Còn hàng** và nhận yêu cầu tối đa 5 đơn vị. Khi còn đúng 2 đơn vị, website chuyển sang **Hết hàng**. Ví dụ này chỉ minh họa cách tính.

Máy chủ đọc lại giá, quyền bán và tồn khả dụng trước khi gửi yêu cầu. Trạng thái `out` luôn chặn đặt hàng. Với `low` hoặc `in`, website vẫn từ chối số lượng vượt phần được đặt. Số lượng, hai ngưỡng và mã trạng thái nội bộ không xuất hiện trong phản hồi công khai. Việc gửi yêu cầu tạo cơ hội CRM. Nhân viên xác nhận đơn bán và xử lý tồn trong Odoo. Quy tắc giữ lại trên website không tạo phiếu giữ hàng trong kho.

Chỉ bật theo dõi khi đã có số lượng kiểm kê hoặc chứng từ nhập kho. Trước khi nhập hàng loạt, đối chiếu tệp Excel với từng mã và ID ngoài đã có trong Odoo. Mã chưa theo dõi ở chế độ `auto` dùng trạng thái danh mục. Việc chỉnh ngưỡng không thay đổi số lượng kiểm kê.

### Kiểm tra đồng bộ

Mỗi máy chủ Vercel dùng lại kết quả đọc Odoo trong 60 giây để hiển thị. Trang đang mở kiểm tra giá và tồn kho mỗi phút, khi người dùng quay lại trang hoặc khi kết nối mạng trở lại. Lượt làm mới cập nhật danh sách, quy cách đang chọn và giỏ hàng.

Mỗi lần đồng bộ thường chỉ cần một lần đọc `product.template/search_read`. Nếu Odoo từ chối trường trạng thái, máy chủ thử lại với tồn khả dụng và ngưỡng giữ lại. Nếu cần, máy chủ thử các trường tồn kho gốc rồi mới thử riêng các trường giá. Cơ sở dữ liệu chưa có `x_guo_stock_stop` dùng ngưỡng 0. Nếu một máy chủ đã đọc được ngưỡng giữ lại dương rồi mất quyền đọc trường đó, máy chủ này tạm ngừng nhận yêu cầu cho mã liên quan. Khi Odoo gián đoạn, website có thể hiển thị kết quả gần nhất trên cùng máy chủ trong 15 phút rồi chuyển sang danh mục dự phòng. Khi đã cấu hình kết nối, yêu cầu đặt hàng cần xác minh lại thành công trước khi vào CRM.

Mở [trạng thái và giá công khai](https://guo-my-pham-xanh-sach.vercel.app/api/prices) để kiểm tra. Trường `checkedAt` ghi thời điểm kiểm tra theo UTC, `synced` đếm mã khớp duy nhất có giá VND hợp lệ và `total` đếm toàn bộ mã. `stockReadable` cho biết Odoo có trả về dữ liệu kho, còn `stockSynced` đếm mã đang theo dõi và có số lượng hợp lệ. `stockStateReadable` bằng `true` khi đọc được trường trạng thái hợp lệ của ít nhất một mã, kể cả giá trị `false` của mã chưa theo dõi.

| Giá trị `source` | Ý nghĩa |
| --- | --- |
| `odoo` | Tất cả mã đã được đối chiếu với Odoo |
| `partial` | Một phần mã bị thiếu, trùng hoặc chưa có giá hợp lệ. Đối chiếu tham chiếu nội bộ trong Odoo |
| `local` | Dùng bảng giá dự phòng. Nếu `checkedAt` trống, kiểm tra cấu hình. Nếu đã có thời điểm kiểm tra, xem nhật ký Vercel theo cụm `[GUO prices]` |

Khi cần thay khóa, tạo khóa mới trong **Odoo → Tùy chọn của tôi → Bảo mật**, cập nhật biến bí mật `ODOO_PRICES_API_KEY` cho Production và triển khai lại. Xác minh số mã đồng bộ rồi thu hồi khóa cũ.

### Tài khoản khách hàng

Mục **Tài khoản** trên máy tính và điện thoại mở `/tai-khoan`. Hai giao diện đăng nhập và đăng ký ở `/tai-khoan#dang-nhap` và `/tai-khoan#dang-ky`, không chuyển đến trang quản trị Odoo. Khách dùng email và mật khẩu riêng của GUO. Đăng ký không tạo người dùng Odoo và đăng xuất chỉ thu hồi phiên mua hàng. Quản trị viên có thể mua hàng bằng cùng địa chỉ email. Hồ sơ lưu trên GUO điền sẵn khi đặt hàng. Khách có thể đổi tên, điện thoại và địa chỉ người nhận từng lần. Email của đơn luôn là email đã xác minh của tài khoản đang đăng nhập.

- Khách có thể xem hàng, thêm vào giỏ hoặc gửi tư vấn trước khi đăng nhập. Khi bấm **Mua ngay** hoặc **Thanh toán**, website giữ riêng lựa chọn của tab đang dùng. Sau đăng nhập và xác minh, khách kiểm tra lại sản phẩm rồi tự bấm gửi đơn. Chỉ xóa các dòng đã mua sau khi Odoo nhận đơn thành công.
- Máy chủ `/api/request` đọc phiên GUO cho mọi đơn, kể cả khi gửi lại cùng mã. Thiếu phiên trả 401. Email chưa xác minh hoặc khách đổi tài khoản trả 403. Lỗi đọc phiên trả 503. Những trường hợp này dừng trước khi kiểm tra tồn và gửi dữ liệu đến CRM.
- Trong **CRM → Khách hàng GUO**, mục **Khách hàng thân thiết** gồm các tài khoản web, cả khi chưa có đơn. Cách gọi này độc lập với hạng thành viên theo số Lá. Khách có tài khoản mua ở cả hai kênh vẫn thuộc một nhóm.
- **Khách hàng vãng lai** dành cho người chưa có tài khoản đã mua tại quầy. Bộ lọc chờ đơn đã xác nhận do admin tạo có thẻ `GUO · Tại cửa hàng`, không có mã đơn web. Đơn tư vấn, đơn web cũ và các bài thực hành bán hàng không tự trở thành đơn tại quầy.
- Phần nhập đơn tại quầy và ghi Lá theo số điện thoại chưa kích hoạt. Khi triển khai, khách có thể cung cấp số để tích Lá mà không cần email. Số dạng 0 và +84 được chuẩn hóa để đối chiếu. Chỉ dùng số làm gợi ý, cần xác nhận chủ số trước khi gắn lịch sử vào tài khoản. Một đơn đủ điều kiện chỉ phát sinh một lần tích Lá khi đã giao đủ.

- Kết nối kho Vercel Blob **private** bằng `BLOB_READ_WRITE_TOKEN` trên máy chủ. Phân vùng thử nghiệm tách khỏi dữ liệu chính. Mật khẩu lưu dưới dạng băm scrypt có salt. Cookie phiên GUO có thời hạn 7 ngày và chỉ được gửi qua HTTPS.
- Để mở lịch sử đơn, Lá và voucher, khách phải xác minh email trên cùng trình duyệt trong 2 phút. Cả mã xác minh và mã khôi phục có thể gửi lại sau 60 giây. Mã mới thay thế mã cũ. Chỉ đọc dữ liệu khi có đúng một liên hệ cá nhân phù hợp, loại tài khoản nội bộ. Mã khôi phục mật khẩu là luồng riêng. Đổi mật khẩu vô hiệu hóa các phiên cũ.
- Trên Vercel, đặt `ODOO_CUSTOMER_API_KEY` dạng Secret riêng cho Production, sau đó triển khai lại. Dùng khóa RPC có thể ghi để gửi email, chỉ cấp các quyền cần thiết cho dữ liệu khách hàng, đơn hàng, Lá, công ty và thư xác minh. Nếu có cấu hình chung `ODOO_API_KEY` thì đó là phương án dự phòng khi thiếu khóa khách hàng. Không dùng `ODOO_PRICES_API_KEY` cho dữ liệu khách hoặc OTP. Khóa trong Runtime Doc chỉ dùng để kiểm thử tại Odoo.
- Luồng xác minh và quên mật khẩu dùng mẫu Odoo `GUO Website OTP - API only` (áp dụng cho Công ty). Giữ đúng một mẫu đang hoạt động, bật tự động xóa, tắt người nhận mặc định, không điền người nhận, CC hay tệp đính kèm. Backend chỉ truyền địa chỉ khách và mã khi gửi. Thay khóa trước khi hết hạn và kiểm tra bằng tài khoản thử. Nếu log báo `read-only-transaction`, cần kiểm tra chế độ chỉ đọc của khóa, kể cả khi tài khoản có quyền tạo thư.
- Chạy `npm test` với các dịch vụ giả lập. Để kiểm thử thủ công, giữ nguyên phiên Odoo, đăng ký tại `/tai-khoan#dang-ky`, lưu thông tin, quay lại cửa hàng, kiểm tra biểu mẫu nhận hàng và đăng xuất GUO. Kiểm tra Odoo vẫn giữ phiên ban đầu.

### Giỏ hàng và đặt hàng

- **Thêm vào giỏ** chỉ cập nhật số lượng và thông báo; mở giỏ bằng biểu tượng ở thanh điều hướng. **Đặt hàng** mở biểu mẫu cho đúng biến thể/số lượng đang xem, không thay đổi giỏ.
- Giỏ hàng nhóm theo ngày thêm (giờ Việt Nam) và danh mục. Các biến thể giống nhau gộp số lượng, giữ ngày thêm đầu tiên. Dữ liệu cũ chưa có ngày được nhóm riêng, không tự suy đoán.
- Chọn tất cả, chọn theo danh mục hoặc từng dòng; tạm tính và yêu cầu đặt hàng chỉ bao gồm các dòng đã chọn. Sau khi gửi thành công, giữ lại các sản phẩm chưa chọn; giỏ được lưu trên trình duyệt.
- Nút **Thanh toán** đưa tới biểu mẫu đặt hàng hiện có. Đây chưa phải cổng thanh toán trực tuyến; GUO xác nhận đơn và phí giao hàng qua Odoo trước khi thu tiền.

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

Google Analytics chỉ khởi chạy sau khi đồng ý. Khách có thể thay đổi lựa chọn tại **Tài khoản → Quyền riêng tư** (`/tai-khoan#quyen-rieng-tu`), trong thông báo hoặc ở cuối cửa hàng. Mục này dùng được cả khi chưa đăng nhập. Lựa chọn được lưu trên trình duyệt và đồng bộ giữa các thẻ cùng website. Nếu trình duyệt chặn lưu trữ, lựa chọn chỉ áp dụng cho lần mở trang hiện tại. Tên, email, điện thoại, địa chỉ, lời nhắn và chuỗi tìm kiếm không được đưa vào sự kiện phân tích. Giỏ hàng được lưu tại trình duyệt bằng mã và số lượng.

## Ảnh sản phẩm

Thư mục `public/products` chứa 156 ảnh từ [danh mục GUO](https://guo.vn/san-pham). Ảnh bìa của 73 sản phẩm có chiều rộng từ 960 đến 2.000 px. Danh sách, kết quả tìm kiếm và giỏ hàng dùng Next.js Image để chọn kích thước theo màn hình. Trang chi tiết và trình phóng to dùng trực tiếp ảnh gốc lưu cùng website. Hình minh họa Body Oil chỉ dùng ở banner trang chủ. Trang tài khoản dùng [banner thương hiệu GUO chính thức](https://guo.vn/wp-content/uploads/2026/10/GUO-Cosmetics-%E2%80%94-The-Organic-Natural-Skincare.webp), lưu tại `public/guo-brand-banner.webp` và căn khung bằng CSS.

Khi thay ảnh, lưu tệp mới vào `public/products` và ghi nguồn vào `data/photo-sources.json`. Trong `data/catalog.json`, dùng `images[0]` cho ảnh bìa, các ảnh kế tiếp cho thư viện và `variants[].image` cho từng lựa chọn. Có thể dùng chung ảnh bìa cho những mã không có ảnh riêng. Ưu tiên ảnh không in giá vì giá bán được đọc từ Odoo. Chạy `npm test` để kiểm tra đường dẫn của mọi lựa chọn.
