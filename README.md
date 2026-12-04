# Tự Động Hóa Theo Dõi Biến Động Số Dư ACB ONE Với iPhone Shortcuts & Cloudflare Workers (D1)

Giải pháp xây dựng API cá nhân hoàn toàn miễn phí trên nền tảng **Cloudflare Workers** kết hợp **Cloudflare D1 (SQLite)** để tự động tiếp nhận, bóc tách và lưu trữ thông báo biến động số dư từ ứng dụng **ACB ONE** trên iPhone thông qua **Shortcuts**. Toàn bộ luồng vận hành chạy theo mô hình *serverless*, không cần thuê máy chủ riêng và có cơ chế chống ghi trùng giao dịch.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/khoa95hg/ios-bank-noti-api)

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

## 2. Cấu Trúc Mã Nguồn

```text
├── README.md
├── wrangler.jsonc
├── migrations/
│   └── 0001_init.sql
└── src/
    └── index.js
