# Tự Động Hóa Theo Dõi Biến Động Số Dư ACB ONE Với iPhone Shortcuts & Cloudflare Workers (D1)

Giải pháp xây dựng API cá nhân hoàn toàn miễn phí trên nền tảng **Cloudflare Workers** kết hợp **Cloudflare D1 (SQLite)** để tự động tiếp nhận, bóc tách và lưu trữ thông báo biến động số dư từ ứng dụng **ACB ONE** trên iPhone thông qua **Shortcuts**. Toàn bộ luồng vận hành chạy theo mô hình *serverless*, không cần thuê máy chủ riêng, tự động khởi tạo bảng cơ sở dữ liệu ngay ở lần gọi API đầu tiên và có cơ chế chống ghi trùng giao dịch.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/khoa95hg/ios-bank-noti-api)

[![Nhận Phím Tắt iOS](https://img.shields.io/badge/Nhận_Phím_Tắt_iOS-007AFF?style=for-the-badge&logo=apple&logoColor=white)](https://www.icloud.com/shortcuts/2aada5e0d0044376a72bfe3a7f8ca717)

[![Hướng dẫn cài setup Shortcuts cho iPhone](https://img.shields.io/badge/H%C6%B0%E1%BB%9Bng%20d%E1%BA%ABn%20c%C3%A0i%20setup%20Shortcuts%20cho%20iPhone-FF0000?style=flat&logo=youtube&logoColor=white&labelColor=FF0000)](https://www.youtube.com/@KhoaHG)

---

> **Lưu ý phạm vi:** Hiện tại mã nguồn này được thiết kế và kiểm thử chuẩn thực tế trên mẫu thông báo của **ACB ONE**. Anh em hoàn toàn có thể dựa theo kiến trúc và luồng xử lý này để tùy biến, phát triển mở rộng cho **tất cả các ngân hàng khác** (Vietcombank, MB Bank, Techcombank, BIDV, TPBank...) hoặc **ví điện tử** (**MoMo**, **ZaloPay**...).

---

## 1. Kiến Trúc & Cơ Chế Hoạt Động

1. **Bắt sự kiện trên thiết bị (iPhone Shortcuts):** Khi ứng dụng **ACB ONE** phát sinh thông báo biến động số dư, *Automation* tự động kích hoạt và gửi nguyên văn nội dung thông báo (`rawText`) tới endpoint `POST /api/transactions` kèm khóa xác thực `X-API-Key`.
2. **Xác thực & Bóc tách dữ liệu (Cloudflare Workers):**
   * Kiểm tra `BANK_API_KEY` qua header `X-API-Key`, `Authorization: Bearer ...`, hoặc tham số truy vấn `key` / `api_key`.
   * Chuẩn hóa văn bản thông báo và áp dụng biểu thức chính quy (*regex*) để trích xuất số tiền (`amount`), chiều giao dịch (`IN` / `OUT`), thời gian giao dịch (`transactionDate`) và nội dung chuyển khoản (`description`).
   * Sinh mã định danh giao dịch (`transactionNumber`) bằng thuật toán băm **MD5** (hoặc nhận từ payload nếu có) để đảm bảo tính toàn vẹn.
3. **Lưu trữ & Truy vấn dữ liệu (Cloudflare D1):**
   * Tự động khởi tạo bảng `transactions` và chỉ mục `idx_created_at` ngay trong lần gọi API đầu tiên (`ensureSchema`), không cần chạy SQL thủ công.
   * Ghi dữ liệu với câu lệnh `INSERT OR IGNORE` theo khóa chính `transaction_number`, giúp bỏ qua an toàn các bản ghi trùng lặp.
   * Cung cấp endpoint `GET /api/transactions` hỗ trợ giới hạn số lượng (`limit`) và lọc theo chiều giao dịch (`type=IN` hoặc `type=OUT`).

---

## 2. Mở Rộng Cho Ngân Hàng Khác & Ví Điện Tử (MoMo, ZaloPay...)

Vì mỗi ngân hàng và ví điện tử có mẫu câu thông báo biến động số dư khác nhau, bạn có thể mở rộng thêm dễ dàng theo 3 bước sau:

1. **Chọn ứng dụng nguồn trong iPhone Shortcuts:** Ở bước tạo *Automation* > **Notification**, chọn thêm hoặc đổi sang ứng dụng ngân hàng khác (VCB, MB, Techcombank, BIDV...) hoặc **MoMo**, **ZaloPay**, vẫn đẩy nội dung thông báo qua trường `rawText` tới `POST /api/transactions`.
2. **Bổ sung quy tắc parse trong `src/index.js`:** Viết thêm các mẫu *regex* hoặc hàm phân tích riêng cho từng định dạng thông báo (cách hiển thị tiền vào/ra, mốc thời gian, lời dẫn nội dung giao dịch) và chuẩn hóa đầu ra về thống nhất `IN` (tiền vào) / `OUT` (tiền ra).
3. **Tận dụng sẵn lớp lưu trữ & chống trùng:** Bảng `transactions` trong D1 và cơ chế tạo `transactionNumber` (MD5) có thể dùng chung cho nhiều nguồn giao dịch mà không cần thay đổi hạ tầng.

---

## 3. Cấu Trúc Mã Nguồn

```text
├── README.md
├── wrangler.jsonc
├── migrations/
│   └── 0001_init.sql
└── src/
    └── index.js
```

* `wrangler.jsonc`: Khai báo tên Worker, file entrypoint `src/index.js`, ngày tương thích và liên kết cơ sở dữ liệu D1 (`binding: "DB"`, `database_name: "bank-db"`).
* `migrations/0001_init.sql`: Định nghĩa bảng `transactions` và chỉ mục `idx_created_at` phục vụ truy vấn theo thời gian mới nhất.
* `src/index.js`: Xử lý xác thực, tự khởi tạo bảng D1 nếu chưa tồn tại (`ensureSchema`), phân tích thông báo ACB ONE, ghi dữ liệu chống trùng và trả về phản hồi JSON.

---

## 4. Quy Trình Triển Khai Chi Tiết

### Bước 1: Triển khai Worker & Database lên Cloudflare

Bạn có thể triển khai nhanh bằng cách bấm nút **Deploy to Cloudflare** ở đầu tài liệu (đăng nhập Cloudflare > kết nối GitHub > bấm **Deploy**), hoặc triển khai trực tiếp qua **Wrangler CLI**:

```bash
# 1. Tạo cơ sở dữ liệu D1
npx wrangler d1 create bank-db

# 2. Áp dụng migration khởi tạo bảng trên môi trường remote
npx wrangler d1 migrations apply bank-db --remote

# 3. Cấu hình biến bí mật xác thực API
npx wrangler secret put BANK_API_KEY

# 4. Triển khai Worker lên Cloudflare
npx wrangler deploy
```

### Bước 2: Các Bước Thao Tác Trên Cloudflare Dashboard

1. **Kiểm tra trạng thái Deploy (sau khi bấm Deploy hoặc Merge Pull Request):**
   * Đăng nhập **Cloudflare Dashboard** (`dash.cloudflare.com`), vào **Compute (Workers)** > **Workers & Pages** > chọn Worker (ví dụ `apibank`).
   * Mở tab **Deployments** để xác nhận bản triển khai mới nhất đã hoàn tất thành công.
2. **Thiết lập khóa bảo mật `BANK_API_KEY` và D1 Binding `DB`:**
   * Vào tab **Settings** của Worker > mục **Variables and Secrets** (hoặc **Runtime variables and secrets**): nhấn **+ Add** / **+ Add variable**, tạo biến tên **`BANK_API_KEY`** với giá trị chuỗi mật khẩu bí mật do bạn tự đặt và lưu lại.
   * Vào mục **Bindings**: đảm bảo đã có liên kết kiểu **D1 database** với **Variable name** chính xác là **`DB`** trỏ tới database **`bank-db`** (nếu chưa có, nhấn **+ Add binding** > **D1 database** > đặt tên `DB` > chọn `bank-db` > lưu/deploy lại).
3. **Kiểm tra Database D1 & bật Logs khi cần gỡ lỗi:**
   * Vào **Storage & Databases** > **D1 SQL Database** > chọn **`bank-db`**. Bảng `transactions` sẽ tự động được tạo ngay ở lần gọi API hợp lệ đầu tiên, và bạn có thể xem dữ liệu trực tiếp trong tab **Tables**.
   * Nếu muốn theo dõi nhật ký chạy thực tế khi kiểm thử, vào tab **Settings** của Worker > mục **Observability** và bật **Logs**.

### Bước 3: Thiết lập tự động hóa trên iPhone Shortcuts

1. Mở ứng dụng **Phím tắt (Shortcuts)** > chọn tab **Tự động hóa (Automation)** > nhấn biểu tượng **`+`**.
2. Chọn trình kích hoạt **Thông báo (Notification)** > chọn ứng dụng **ACB ONE** (hoặc ngân hàng / ví điện tử bạn muốn mở rộng).
3. Thiết lập chế độ **Chạy ngay lập tức (Run Immediately)** và tắt **Thông báo khi chạy** (để chạy ngầm gọn gàng) > nhấn **Tiếp**.
4. Tạo **Phím tắt trống mới** và thêm tác vụ **Lấy nội dung của URL (Get Contents of URL)**:
   * **URL:** `https://<ten-worker>.<subdomain>.workers.dev/api/transactions`
   * **Method:** `POST`
   * **Headers:**
     * `X-API-Key`: `<GIA_TRI_BANK_API_KEY>`
     * `Content-Type`: `application/json`
   * **Request Body (JSON):** Thêm trường `rawText` và gán giá trị là biến **Thông báo (Notification)**.
5. Nhấn **Xong** để kích hoạt tự động hóa.

---

## 5. Đặc Tả API & Kiểm Thử

### 1. Gửi dữ liệu giao dịch (`POST /api/transactions`)

```bash
curl -X POST "https://<ten-worker>.<subdomain>.workers.dev/api/transactions" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: <GIA_TRI_BANK_API_KEY>" \
  -d '{
    "rawText": "ACB: TK 6529871(VND) + 2,000 luc 22:19 01/12/2026. So du 74,611. GD: 159677377228-NGUYEN DUY KHOA chuyen tien"
  }'
```

* **`201 Created` (`created`):** Giao dịch mới được bóc tách và lưu thành công vào D1.
* **`200 OK` (`duplicate_ignored`):** Giao dịch đã tồn tại trong hệ thống nên được bỏ qua an toàn.
* **`422 Unprocessable Entity` (`unparseable_notification`):** Nội dung `rawText` không khớp mẫu nhận diện thông báo.

### 2. Truy vấn danh sách giao dịch (`GET /api/transactions`)

```http
GET https://<ten-worker>.<subdomain>.workers.dev/api/transactions?key=<GIA_TRI_BANK_API_KEY>&limit=10&type=IN
```

| Tham số | Kiểu | Bắt buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `key` / `api_key` | Query / Header | Có (nếu không dùng Header) | Khóa xác thực khớp với `BANK_API_KEY` |
| `limit` | Number | Không | Số bản ghi tối đa trả về (`1`–`200`, mặc định `10`) |
| `type` | String | Không | Lọc theo `IN` (tiền vào) hoặc `OUT` (tiền ra) |

**Ví dụ phản hồi JSON (`200 OK` / `201 Created`):**

```json
{
  "time": "2026-12-01T22:19:05+07:00",
  "codeStatus": 200,
  "messageStatus": "success",
  "data": [
    {
      "transactionNumber": "8b2fd7a1980765c8a9e2a64e091e9268",
      "amount": 2000,
      "description": "159677377228-NGUYEN DUY KHOA chuyen tien",
      "transactionDate": "01/12/2026 22:19:00",
      "type": "IN"
    }
  ]
}
```

### 3. Các mã phản hồi lỗi thường gặp

| Mã HTTP | `messageStatus` | Nguyên nhân & Cách xử lý |
| :--- | :--- | :--- |
| `401` | `unauthorized` | Thiếu hoặc sai `BANK_API_KEY` ở Header / Query. |
| `422` | `unparseable_notification` | Chuỗi `rawText` rỗng hoặc không đúng định dạng mẫu thông báo. |
| `500` | `missing_api_key_config` | Chưa cấu hình biến/secret `BANK_API_KEY` trên Worker. |
| `500` | `missing_db_binding` | Chưa gắn D1 binding tên `DB` cho Worker. |
| `500` | `internal_error` | Lỗi phát sinh khi truy vấn D1; kiểm tra tab **Observability > Logs** của Worker. |

---

## 6. Lưu Ý Vận Hành & Bảo Mật

* **Kiểm thử thực tế:** Không bấm nút chạy thủ công (`▶`) trong trình soạn thảo Shortcuts để giả lập thông báo vì khi đó biến **Thông báo** không có dữ liệu, dẫn đến phản hồi `422`. Nên kiểm thử bằng một giao dịch chuyển khoản thực tế giá trị nhỏ hoặc chạy lệnh `curl` ở mục 5.
* **Bảo mật thông tin:** Không công khai `BANK_API_KEY`, số tài khoản hoặc số dư thực tế khi quay video minh họa hay chia sẻ ảnh chụp màn hình cấu hình.
* **Tính tuân thủ & quyền riêng tư:** Giải pháp phục vụ mục đích quản lý tài chính cá nhân; hãy cân nhắc giới hạn quyền truy cập và bảo vệ endpoint nếu tích hợp vào các hệ thống khác.
