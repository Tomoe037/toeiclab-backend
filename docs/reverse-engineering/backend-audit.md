# Mạch TOEIC • Audit 17/12/2026

Phạm vi là snapshot local, controller và metadata MySQL. Git main chưa có commit, src, test, README, AGENTS và cấu hình đều untracked. Diff và staged diff rỗng không chứng minh repo đã được lưu. Không thể gán tác giả. README là mẫu Nest, không có tài liệu kiến trúc riêng trong backend. Đọc AGENTS.md và đối chiếu ../toeic-frontend/docs/personalized-api-contract.{md,json}, báo cáo FE01–05 và src/features/personalized/{services,types,components}. Không tìm thấy api-requirements.md. personalized-service.ts vẫn chọn mockPersonalizedAdapter.

## Bề mặt chạy được theo source

package.json và src/app.module.ts xác nhận NestJS 11, TypeScript 5, Express, TypeORM 0.3, mysql2, ConfigModule.forRoot() đọc môi trường và .env. DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME bắt buộc. autoLoadEntities bật, synchronize false. src/main.ts giới hạn JSON 1 MB, SELECT 1 lúc khởi động rồi listen PORT mặc định 3000. AppController có GET / (200 text Hello World!) và GET /health (200 {"status":"ok"}, liveness tĩnh). Không có GET/POST /questions ở root.

[Danh mục](api-contract.md) có 20 route nghiệp vụ, cộng 2 route trên thành 22. Không thấy SwaggerModule, middleware nghiệp vụ, global validation pipe, global exception filter, interceptor log hay CORS tùy chỉnh. Kiểm tra proxy cùng origin trước khi kết nối FE. Log console startup và lỗi thô cần thay bằng log có requestId, thời gian, mã lỗi, không ghi credential, prompt hoặc dữ liệu học viên.

|Khối và đường dẫn dưới src|Trạng thái và ranh giới|
|---|---|
|personalized/personalized.module.ts, personalized.controller.ts, vocabulary.{service,repository,entities,dto}.ts, vocabulary-excel.ts|BE01 CRUD và Excel có code, controller dùng ValidationPipe transform/whitelist/forbidNonWhitelisted và FileInterceptor. Khoá bộ khi ghi, 409 trùng hoặc FK cản xóa. Cần adapter FE.|
|retrieval/retrieval.{module,service}.ts, toeic-references.ts, personalized/vocabulary-analysis.service.ts|BE02 nội bộ, lọc Part/chủ đề, xếp từ khóa, lưu mapping và lý do. Enrich là gợi ý.|
|personalized/sessions/session.{controller,service,repository,entities,dto,types}.ts và learning-plan.engine.ts|BE03 tính lại proposal, phiên + liên kết từ cùng transaction. Đã có đọc lịch đến hạn. Detail trả attempts [], listeningProgress null, shadowingProgress [].|
|personalized/contents/content.{controller,service,repository,entity,types}.ts, content-validation.ts, content-response.ts, content-llm.provider.ts|BE04 dùng OpenAI Responses qua OPENAI_API_KEY và OPENAI_MODEL. Sinh đồng bộ, đọc lại kết quả. media và questions rỗng, hội thoại có hasVerifiedTimestamps false.|
|personalized/dev-user.guard.ts và unsigned-bigint-id.ts|Ba controller yêu cầu development, socket loopback và DEV_USER_ID hợp lệ, sai trả 401. Guard gắn userId phía server. Repository kiểm tra chủ bộ, phiên và học liệu. Không có login, refresh, role hoặc user profile production. Reverse proxy local không được công khai guard này.|

BE01 qua Postman và BE04 qua provider giả lập, MySQL thật, restart và đồng thời theo báo cáo người dùng. Chưa xác nhận LLM thật. [Kết quả chạy lần này](testing-strategy.md). BE05 trở đi chỉ có thiết kế và một số bảng nền.
