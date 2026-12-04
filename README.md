# Bank Notification API (iPhone Shortcuts + Cloudflare Workers & D1)

Tu dong bat thong bao bien dong so du ngan hang (**ACB ONE**) tren iPhone va luu tru thanh API JSON mien phi tren **Cloudflare Workers + D1 Database**.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/khoa95hg/ios-bank-noti-api)

## Huong dan cai dat
1. Bam nut **Deploy to Cloudflare** o tren, dang nhap Cloudflare va bam **Deploy**.
2. Vao Worker > **Settings** > **Variables and Secrets** > them Secret `BANK_API_KEY`.
3. Neu chua co bang `transactions`, vao D1 `bank-db` > **Console** va chay file `migrations/0001_init.sql`.
4. Tren iPhone **Shortcuts**, tao Automation khi nhan thong bao **ACB ONE** -> **Get Contents of URL** (`POST` toi `/api/transactions`, header `X-API-Key`, body JSON `rawText` = bien **Thong bao**).
