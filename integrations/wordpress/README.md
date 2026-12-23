# GUO – WordPress / WooCommerce ↔ Odoo CRM (EC213)

Prototype dùng cho báo cáo môn học, không phải cửa hàng GUO chính thức.

## Kiến trúc

- Website Vercel hiện có và API /api/prices giữ nguyên.
- WooCommerce: tài khoản khách, giỏ hàng, checkout COD giả lập, danh mục theo snapshot SKU/giá của Vercel–Odoo.
- Odoo: Contacts, Sales, GUO Customer Care (Studio). WordPress gửi JSON-2 bằng API key chỉ lưu ở cấu hình máy chủ, không commit key.
- Bộ phận sales: ID 1 trên database demo. Plugin v0.1.2 xác minh model và các field trước khi dùng.

## Cài và cấu hình

1. Nén thư mục guo-crm-bridge, cài plugin cùng WooCommerce.
2. Import danh mục CSV từ snapshot API giá hiện có (không tự tạo giá hoặc số lượng tồn).
3. Bật tài khoản khách hàng; COD thử nghiệm, VND, không thuế/phí ship; không bán thật.
4. WooCommerce → GUO CRM Bridge: nhập API key ngắn hạn, ID team, tên model kỹ thuật, SKU dự đoán, chu kỳ mặc định; kiểm tra kết nối.
5. Chỉ sử dụng email thuộc example.com. Không dùng khách thật. Không lưu key, backup DB, thông tin đăng nhập hoặc link chia sẻ bí mật vào Git.
6. Khi di chuyển WordPress, phục hồi bản sao đầy đủ (có ID đơn) và tạo key mới, thu hồi key cũ. Kiểm thử lại các luồng.

## Hai chức năng CRM

- Tích Lá: mỗi 300.000 đồng của đơn Odoo giao đầy đủ được 1 Lá, làm tròn xuống; 5 Lá đổi voucher demo 100.000đ cho đơn từ 300.000đ. Sự kiện duy nhất theo ID đơn Woo để tránh cộng trùng.
- Nhắc mua lại: thử nghiệm SKU 42129-V42386 (Body Oil 50ml); nếu có ít nhất ba ngày giao độc lập thì dùng trung vị khoảng cách ngày giao, nếu thiếu thì dùng chu kỳ giả định 30 ngày. Chỉ phát mã khi khách đồng ý và đến trong cửa sổ 5 ngày trước/7 ngày sau ngày dự đoán, không có đơn mới đang xử lý. Voucher 20.000đ cho đơn tối thiểu 250.000đ, hạn 7 ngày, một lần, hạn chế theo email. Đây là dự đoán theo quy tắc, không phải ML đã huấn luyện.

## Kết quả kiểm thử 23/12/2026

- JSON-2: thành công với team #1, product #199, model đủ trường.
- Tài khoản đăng ký mới phía WooCommerce xuất hiện trong Odoo Contacts.
- Checkout COD giả lập 825.000₫, đơn Woo #180, Odoo báo giá S00001 (WC-180), khớp SKU và tổng tiền.
- Bản 0.1.2 sửa lỗi hiển thị thông báo khi lưu opt-in/đổi Lá/gửi tư vấn; cần kiểm tra lại thao tác sau cập nhật.
- Chưa xác nhận giao hàng; chưa kiểm thử hoàn chỉnh tích Lá, cấp voucher sau giao, webhook form A7. Các kết quả đó không được trình bày là đã chạy nếu chưa kiểm chứng.

Nhánh riêng để bảo toàn main và website Vercel đã triển khai. Không merge nếu chưa xác nhận.
