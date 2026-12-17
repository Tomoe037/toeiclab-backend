# ToeicLab Backend

ToeicLab dùng NestJS, TypeORM và MySQL để quản lý kho từ vựng, phân tích độ phù hợp với từng Part TOEIC, lập phiên học cá nhân hóa và sinh bài đọc, hội thoại.

## Chạy trên máy cá nhân

1. Cài dependency bằng `npm ci`.
2. Nếu chưa có `.env`, sao chép [mẫu cấu hình](.env.example) và điền thông tin kết nối MySQL. Database `toeic_db` cần có sẵn schema vì TypeORM giữ `synchronize: false`.
3. Để thử API cá nhân hóa trên loopback, đặt `NODE_ENV=development` và `DEV_USER_ID` hợp lệ. Chỉ cần `OPENAI_API_KEY` và `OPENAI_MODEL` khi sinh học liệu mới.
4. Chạy `npm run start:dev` rồi kiểm tra [GET /health](http://localhost:3000/health) nếu dùng cổng mặc định.

## API

Các route cá nhân hóa dùng tiền tố `/api/personalized`. [Danh mục API](docs/audit/04-api-inventory.md) ghi nhận các route tại thời điểm audit. [Contract tích hợp](docs/reverse-engineering/api-contract.md) và [OpenAPI đề xuất](docs/reverse-engineering/openapi-proposal.json) gồm cả những API chưa triển khai.

## Kiểm thử và build

```bash
npm test
npm run test:e2e
npm run build
```

E2E khởi tạo ứng dụng với kết nối MySQL. Xem [quy ước backend](AGENTS.md) trước khi thay đổi nghiệp vụ.
