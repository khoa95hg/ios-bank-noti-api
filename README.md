# Tự Động Hóa Theo Dõi Biến Động Số Dư ACB ONE Với iPhone Shortcuts & Cloudflare Workers (D1)

Giải pháp xây dựng API cá nhân hoàn toàn miễn phí trên nền tảng **Cloudflare Workers** kết hợp **Cloudflare D1 (SQLite)** để tự động tiếp nhận, bóc tách và lưu trữ thông báo biến động số dư từ ứng dụng **ACB ONE** trên iPhone thông qua **Shortcuts**. Toàn bộ luồng vận hành chạy theo mô hình *serverless*, không cần thuê máy chủ riêng và có cơ chế chống ghi trùng giao dịch.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/khoa95hg/ios-bank-noti-api)

> **Lưu ý phạm vi:** Hiện tại mình đang làm và test chuẩn trên thông báo của **ACB ONE**. Anh em hoàn toàn có thể dựa theo cấu trúc và luồng xử lý này để tự phát triển mở rộng cho **tất cả các ngân hàng khác** hoặc ví điện tử như **MoMo**, **ZaloPay**...

---

## 1. Kiến Trúc & Cơ Chế Hoạt Động

1. **Bắt sự kiện trên thiết bị (iPhone Shortcuts):** Khi ứng dụng **ACB ONE** phát sinh thông báo biến động số dư, *Automation* tự động kích hoạt và gửi nguyên văn nội dung thông báo (`rawText`) tới endpoint `POST /api/transactions` kèm khóa xác thực `X-API-Key`.
2. **Xác thực & Bóc tách dữ liệu (Cloudflare Workers):**
   * Kiểm tra `BANK_API_KEY` qua header `X-API-Key`, `Authorization: Bearer ...`, hoặc tham số truy vấn `key` / `api_key`.
   * Chuẩn hóa văn bản thông báo và áp dụng biểu thức chính quy (*regex*) để trích xuất số tiền (`amount`), chiều giao dịch (`IN` / `OUT`), thời gian giao dịch (`transactionDate`) và nội dung chuyển khoản (`description`).
   * Sinh mã định danh giao dịch (`transactionNumber`) bằng thuật toán băm **MD5** (hoặc nhận từ payload nếu có) để đảm bảo tính toàn vẹn.
3. **Lưu trữ & Truy vấn dữ liệu (Cloudflare D1):**
   * Ghi dữ liệu vào bảng `transactions` với câu lệnh `INSERT OR IGNORE` theo khóa chính `transaction_number`, giúp bỏ qua an toàn các bản ghi trùng lặp.
   * Cung cấp endpoint `GET /api/transactions` hỗ trợ phân trang/giới hạn số lượng (`limit`) và lọc theo chiều giao dịch (`type=IN` hoặc `type=OUT`).

---

## 2. Mở Rộng Cho Ngân Hàng Khác & Ví Điện Tử (MoMo, ZaloPay...)

Vì mỗi ngân hàng và ví điện tử có mẫu câu thông báo biến động số dư khác nhau, bạn có thể mở rộng thêm dễ dàng theo các bước sau:

1. **Chọn ứng dụng nguồn trong iPhone Shortcuts:** Ở bước tạo *Automation* > **Notification**, chọn thêm hoặc đổi sang ứng dụng ngân hàng khác (VCB, MB, Techcombank, BIDV...) hoặc **MoMo**, **ZaloPay**, vẫn đẩy nội dung thông báo qua trường `rawText` tới `POST /api/transactions`.
2. **Bổ sung quy tắc parse trong `src/index.js`:** Viết thêm các mẫu *regex* hoặc hàm phân tích riêng cho từng định dạng thông báo (ví dụ cách hiển thị tiền vào/ra, mốc thời gian, lời dẫn nội dung giao dịch) và chuẩn hóa đầu ra về thống nhất `IN` / `OUT`.
3. **Tận dụng sẵn lớp lưu trữ & chống trùng:** Bảng `transactions` trong D1 và cơ chế tạo `transactionNumber` (MD5) có thể dùng chung cho nhiều nguồn giao dịch mà không cần đổi hạ tầng.

---

## 3. Cấu Trúc Mã Nguồn

```text
├── README.md
├── wrangler.jsonc
├── migrations/
│   └── 0001_init.sql
└── src/
    └── index.js
