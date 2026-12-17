# BE-AUDIT-01 • kiểm chứng ngày 17/12/2026

Đã đọc package scripts, test/jest-e2e.json, test/app.e2e-spec.ts:7–29, các spec unit, src/main.ts:6–17 và app.module.ts:8–30. Không thấy seed, migration startup, scheduler, hook ghi hay synchronize. Jest unit dùng dữ liệu trong bộ nhớ và spy fetch. E2E chỉ GET / và đóng app. Không dùng npm run lint vì script kèm --fix. Không chạy build có emit. Không ghi row, không gọi provider thật.

|Command hoặc harness|Điều kiện|Exit|Pass|Fail|Skip|
|---|---|---|---|---|---|
|node node_modules/typescript/bin/tsc --noEmit --incremental false|tsconfig hiện tại|0|1 check|0|0|
|node node_modules/eslint/bin/eslint.js "{src,test}/**/*.ts"|không fix|0|1 check|0|0|
|node node_modules/jest/bin/jest.js --runInBand --no-cache|7 suite unit|0|15|0|0|
|node node_modules/jest/bin/jest.js --config test/jest-e2e.json --runInBand --no-cache|AppModule, GET /|0|1|0|0|
|node -r ts-node/register/transpile-only qua stdin, NestFactory.create(AppModule), listen(0,127.0.0.1), fetch GET /health, app.close|port tạm, không chạy main.ts, dùng DataSource đọc metadata|0|HTTP 200 {"status":"ok"}, SELECT 1 và 11 DDL|0|0|
|Cùng harness, NODE_ENV=test trong process con, đọc Express router.stack và GET 8 route protected, :id=1|guard chặn trước handler|0|8/8 HTTP 401, 22 method/path|0|0|
|Cùng Node runner, ContentService.generationInput với retrieval.search trả [], config passageCount=dialogCount=0|fixture bộ nhớ, không DB/LLM|0|tái hiện G02|2 giá trị khác 0 nếu hiểu 0 là tắt|0|
|POST/PATCH/DELETE, replay DB và cross-owner với dữ liệu thật|không thay đổi dữ liệu hay xem bản ghi|—|—|—|bỏ qua|
|LLM/TTS và trình phát|không gọi dịch vụ phí, chưa có BE05|—|—|—|bỏ qua|

Exit 0 của probe G02 chỉ là lệnh chạy xong, không khẳng định đúng nghiệp vụ. Không đo % coverage. E2E không kiểm tra payload nghiệp vụ. Các harness chạy qua stdin, không thêm test/config. Không thu bản ghi học viên.

## Đối chiếu baseline từ yêu cầu BE-AUDIT-01 phần X

- 2 Reading + 1 Listening, coverage 100% ngưỡng 75%, restart MySQL, hai request không tạo trùng, invalid output HTTP 502 và cross-owner 404 đều HISTORICAL_ONLY cho ca HTTP đầy đủ. Hiện chỉ có test validation cục bộ và kiểm tra logic khóa. Không có log mới tái hiện kết quả trên.
- Thiếu identity 401 RUNTIME_VERIFIED ở 8 GET trong môi trường test, không khẳng định đã thử mọi method. 15 unit pass được xác minh lại. BE01–03 có parser, retrieval, analysis và engine trong unit, không tái chạy toàn bộ regression HTTP.
- Xem [test plan trước](../reverse-engineering/testing-strategy.md) cho test DB tách biệt. Không dùng kết quả trước làm bằng chứng runtime hiện tại.

## Git

main chưa có commit, git diff --stat và git diff --cached --stat trống không bao gồm untracked. Kiểm tra riêng hash SHA-256 của source, test, cấu hình root và docs/reverse-engineering trước/sau. Chỉ bổ sung 7 Markdown trong docs/audit. Không commit.
