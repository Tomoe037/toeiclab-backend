# BE-AUDIT-01 • 17/12/2026 • trạng thái thực tế

Workspace D:/TOEIC_WEB/toeic-backend. Git main chưa có HEAD, log không có commit. Source, test, tài liệu và cấu hình untracked. Không có diff tracked hay staged để quy tác giả hoặc chứng minh regression giữa phiên bản. Đối chiếu baseline do chủ dự án cung cấp với working tree. Không thấy báo cáo BE00–05 riêng trong repo. Tái sử dụng [audit trước](../reverse-engineering/backend-audit.md) và [quy tắc nghiệp vụ](../reverse-engineering/business-rules.md). README.md là mẫu Nest. AGENTS.md áp dụng toàn repo.

## Runtime và wiring

Node 24.11.1. package-lock.json và package.json của các package đã cài khớp Nest core 11.2.11, Express 5.2.1, TypeScript 5.9.3, @nestjs/typeorm 11.0.3, TypeORM 0.3.31, mysql2 3.24.6, ExcelJS 4.4.0, Jest 30.5.2. tsconfig.json dùng NodeNext, ES2023, strictNullChecks, noImplicitAny false. tsconfig.build loại test/spec. src/main.ts:6–17 tạo Express, JSON 1 MB, SELECT 1, PORT mặc định 3000, log console. Không global prefix. src/app.module.ts:8–30 nạp ConfigModule.forRoot và TypeORM async.

Ba module ứng dụng, bốn controller, 11 provider khai báo trong module ứng dụng ngoài các controller (AppService, 9 provider Personalized và RetrievalService). src/personalized/personalized.module.ts:29–56 đăng ký 6 entity, 3 controller và guard, service, repository, engine, provider. src/retrieval/retrieval.module.ts:4–8 export RetrievalService. AppModule đã khởi tạo, DI và 22 route Express xác nhận runtime. [Danh mục](04-api-inventory.md).

DevUserGuard:16–34 chỉ chấp nhận development, socket loopback và DEV_USER_ID hợp lệ. Không public qua proxy dùng chung identity. Không thấy middleware nghiệp vụ, auth production, CORS tùy chỉnh, interceptor log, filter lỗi hay pipe toàn cục. ValidationPipe ở personalized.controller.ts:31–44 và sessions/session.controller.ts:17–29, FileInterceptor:96–103. ContentController:29–44 tự kiểm tra query. Lỗi Nest mặc định, log startup thô. Không thấy Swagger runtime. OpenAPI trước chỉ đề xuất.

## Milestone

|Mốc và lịch sử|Kết luận hiện tại và bằng chứng dưới src/personalized nếu không ghi khác|Tái sử dụng và phần thiếu|
|---|---|---|
|BE00, 11 bảng và health 200|DONE RUNTIME_VERIFIED. src/app.controller.ts:12–15, src/app.module.ts:12–23, [DB](02-database-audit.md)|Dùng bootstrap, health chưa kiểm tra DB mỗi request|
|BE01, 10 API đã qua Postman theo chủ dự án|DONE trong phạm vi cũ. STATIC_VERIFIED CRUD, TEST_VERIFIED parser. personalized.controller.ts:47–143, vocabulary.dto.ts:18–119, vocabulary.repository.ts:152–271|Dùng lock và transaction chung. Chưa tái chạy rollback/race DB. Khác DTO WORD mới|
|BE02, 8 nguồn và 3 API|DONE phạm vi cũ. TEST_VERIFIED thuật toán. vocabulary-analysis.service.ts:60–190, ../retrieval/toeic-references.ts:29–161|Dùng lại keyword retrieval, thiếu rộng chủ đề và nguồn có cấu trúc cấp bộ|
|BE03, 4 API phiên|PARTIAL so với lộ trình dài hạn. TEST_VERIFIED engine, STATIC_VERIFIED persistence. sessions/session.service.ts:52–115,203–206|Dùng tạo phiên và target/review. Chưa học từ lịch sử|
|BE04, 3 API, MySQL với provider giả theo báo cáo|PARTIAL. TEST_VERIFIED validation và provider mock. contents/content.service.ts:25–96,124–177. [Sai lệch số lượng](03-ai-rag-personalization-audit.md)|Tái dùng content và owner, chưa xác minh LLM thật|
|BE05 chưa xác nhận|MISSING STATIC_VERIFIED. contents/content-response.ts:17–29 và danh sách route runtime|Có transcript, bản dịch và bảng, thiếu TTS, map giọng, timing, cache, storage, cleanup, quyền file và đọc media|
|Sau BE05|MISSING cho practice, reviews, analytics API. sessions/session.service.ts:203–206 và [gap](05-api-gap-analysis.md)|Bảng nền và đường đọc lịch có sẵn, chưa có vòng ghi. Không thấy module phát sinh khác|

## Khác biệt tài liệu

Báo cáo trước chưa thấy handoff. Nay ../toeic-frontend/docs/reverse-engineering/api-requirements.md có đề xuất, dòng 3–11 ghi rõ chưa phê duyệt. Dòng 7 phân biệt 36 endpoint sơ bộ, 43 EP và nhiều route/EP. FE services/personalized-service.ts:54 vẫn trỏ mock. Không coi 26 operation trong openapi-proposal.json là endpoint runtime. Xem [inventory](04-api-inventory.md) cho sai lệch. Không đề nghị sửa AGENTS ngay. Sau duyệt có thể thêm quy tắc count=0, đơn vị timestamp và kiểm tra replay.
