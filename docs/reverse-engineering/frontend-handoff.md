# ToeicLab · Bàn giao FE-UI-02 ngày 18/12/2026

## ROUND 03

Proxy cần cho phép GET /api/subscriptions/me sau đăng nhập. Dùng [DTO và mã lỗi](subscription-proposal.md), [mã tính năng](entitlement-matrix.md) và [EP-18 Smart](personalized-learning-rules.md). 3102 trả enforcement=false, không tự khóa analytics hoặc chặn 30d/all trên FE. Khi bật, phân biệt 409 PLAN_LIMIT_EXCEEDED với stale revision, 403 FEATURE_NOT_AVAILABLE với CSRF và 429 QUOTA_EXCEEDED với rate limit. Luôn cho xem dữ liệu sau downgrade. Không suy ra gói từ role.

## BE-PROGRESS-02 · API đã mở trên Nest trial 3102

EP-01 trả streak, longestStreak, studiedToday, weeklyCalendar, weeklyActivities, daysStudiedThisWeek và lastQualifiedStudyDate. Kiểm tra availability.streaks. [Ví dụ tính ngày](study-streak.md). Không đổi EP-43.

GET /api/personalized/progress?include=metrics&range=7d trả thêm metrics.library, metrics.calendar và metrics.period. [Các khoảng hợp lệ](learning-progress.md). FE cần whitelist include, range, from và to trong proxy, không ghép wordId với metrics. Không truyền include giữ lịch sử cũ. HTTP Nest đã kiểm thử trực tiếp, chưa kiểm thử qua giao diện. Không biến null thành 0.

[FREE/PRO](subscription-proposal.md) tắt enforcement trên 3102. Chưa giới hạn lịch sử hoặc quota.

## BE-REVIEW-02 · FE-UI-04A

[EP-38–43](review-api-proposal.md) dùng lịch server. Mở proxy đúng route và bộ lọc, gửi cookie và CSRF. Giữ submissionId qua retry, tải lại khi 409. Không đồng thời chấm standalone và batch. Dùng revision từ danh sách tiến độ bộ hoặc hàng đợi. [Chuyển dữ liệu cũ](review-legacy.md) chờ duyệt.

## BE-ONBOARDING-02 · Đã mở trên trial

[GET và PATCH /api/personalized/onboarding](onboarding-proposal.md) qua HTTPS proxy. Sau login, F5 hoặc đổi thiết bị hãy GET lại, dùng persistenceMode server. PATCH gửi Origin, X-CSRF-Token, trường đã sửa và nên gửi expectedUpdatedAt bằng updatedAt lần đọc gần nhất, kể cả null. FE-UI-03 hiện chưa gửi trường này. Nếu nhận 409, giữ chỉnh sửa trên UI, tải lại hồ sơ và yêu cầu xác nhận trước khi gửi lại. Không tự ghi đè. Sau thành công đọc lại overview. availability.onboarding luôn true khi đọc được, onboardingComplete là boolean, learningGoal chỉ có khi hoàn tất.

Kiểm thử scripts/database/verify-trial.cjs --proxy đã xác nhận 84 kiểm tra HTTP trực tiếp, thêm 9 qua HTTPS gồm GET hồ sơ, PATCH 409, PATCH 200 và kiểm tra mục tiêu trên overview. Kiểm tra lưu bền bằng restart tiến trình Nest thử riêng cổng 3103. Không dùng trình duyệt tự động.

Bổ sung cho [danh mục API](api-contract.md) tại 88a33c2 và working tree có Auth, database và media chưa commit. [EP-01](dashboard-api-proposal.md) đã có trên Nest 3102. Xem [phân loại dữ liệu](dashboard-data-gap.md). Chưa xác nhận production readiness cho luồng nào dưới đây.

## API và bằng chứng

AppModule nạp PersonalizedModule, module này dùng AuthModule và RetrievalModule. GET / và /health nằm tại AppController. TypeORM synchronize false. Các đường dẫn nghiệp vụ bên dưới dùng prefix /api/personalized.

| Nhóm | Hiện trạng | Bằng chứng và giới hạn |
|---|---|---|
| AuthModule | POST /api/auth/register, login, logout và GET /api/auth/me | auth.entities.ts ánh xạ users, auth_identities. auth.repository.spec.ts và auth.http.spec.ts kiểm thử với mock, gồm hết hạn, idle 30 phút, đổi phiên, role, Origin, CSRF và quyền đọc bộ. HTTP MySQL cô lập đã qua |
| BE01 | CRUD sets, words và import | vocabulary.entities.ts, VocabularyRepository. Unit Excel, HTTP mock đọc bộ, người dùng đã xác nhận Postman trước Auth. CRUD với phiên thật đã qua |
| BE02 | POST sets/:id/analyze, GET sets/:id/analysis, POST words/:id/enrich | vocabulary_part_mappings, unit phân tích và retrieval |
| BE03 | GET/POST sessions, GET/PATCH sessions/:id | learning_sessions, learning_session_words. Unit LearningPlanEngine. Dùng danh sách và chi tiết cho liên kết tiếp tục học |
| BE04 | POST sessions/:id/generate, GET sessions/:id/contents, GET contents/:id | generated_contents. Unit service, validation và provider. Người dùng đã xác nhận MySQL thật với LLM giả lập trước Auth |
| Media | POST contents/:id/audio, GET contents/:id/media, GET media/:mediaId/stream | generated_media, unit mock. Chưa xác minh TTS thật |
| Progress và reviews | BE03 đọc từ đến hạn bằng SQL | Có bảng trong baseline, chưa có entity riêng hoặc API ghi tiến độ, submit attempt, tạo lịch và hoàn tất ôn. Không dùng placeholder trong detail làm metric |

## BE-AUTH-01C và BE-DASH-02

- MySQL 127.0.0.1:3307, toeiclab_migration_test, UUID khác 3306. Đã kiểm tra 14 FK, InitialToeicSchema và AuthAccounts trong lịch sử, không chạy migration. Auth draft vẫn ngoài glob. Không áp dụng kết quả cho DB nguồn.
- Sau npm run build, chạy node scripts/database/trial-backend.cjs hoặc scripts/database/start-trial-backend.ps1 trên máy trial có runtime.json được bảo vệ ngoài repo. Script xác minh UUID, datadir, host, port và database. Nest dùng HTTP loopback 3102, AUTH_MODE=session, AUTH_ORIGIN=https://localhost:3001. Không dùng root. Giữ cấu hình CSRF ổn định qua restart.
- FE dùng NEXT_PUBLIC_VOCABULARY_SOURCE=api, PERSONALIZED_BACKEND_URL=http://127.0.0.1:3102/api/personalized, AUTH_ORIGIN=https://localhost:3001. Dùng src/lib/session.ts qua HTTPS cùng origin, X-ToeicLab: session. Cookie __Host-toeiclab Secure HttpOnly SameSite=Lax. Đọc GET /api/auth/me lấy user và csrfToken, chỉ giữ token trong bộ nhớ. POST Auth kiểm tra Origin. Khi logout và ghi dữ liệu cá nhân gửi cả Origin và X-CSRF-Token. Thiếu phiên 401, sai CSRF 403, ngoài quyền 404.
- [GET /api/personalized/overview](dashboard-api-proposal.md) chạy trực tiếp trên backend. FE src/app/api/backend.ts đã cho phép GET overview và chuyển tiếp tz. src/features/personalized/services/dashboard-service.ts đọc các trường tương ứng. Hiển thị trạng thái chưa có dữ liệu theo availability. dueNow khác totalDueToday. Dùng activeSessionId mở chi tiết phiên. Hồ sơ lấy từ /api/auth/me.

## Bằng chứng

Ngày 18/12/2026, node scripts/database/verify-trial.cjs --proxy với NODE_EXTRA_CA_CERTS trỏ tới chứng chỉ công khai của FE. 53 kiểm tra HTTP trên Nest 3102 và tiến trình kiểm thử 3103 dùng cùng MySQL thật. Bao gồm register 201, trùng 409, login 200, sai mật khẩu 401, me 200, hết hạn 401, logout 204, CSRF 403, USER 403 và ADMIN 200 trên route thử chỉ có ở 3103. Restart tiến trình thử vẫn đọc được phiên và dữ liệu.

EP-04 đến EP-13 đã qua, gồm hai import đồng thời, lexical_details.extra_columns.Collocations, 404 khác chủ, 409 xóa bộ còn từ và 204 khi đủ điều kiện. EP-01 đã kiểm tra bộ trống, từ và lịch trùng, phiên đang học và hoàn tất bằng fixture MySQL. Không có scheduler hoặc luồng tiến độ mới.

Thêm 6 request HTTPS qua proxy 3001 đạt login 200, me 200, tạo bộ 201, overview?tz=UTC 200 với đúng một bộ và dueNow null, xóa bộ 204, logout 204. Client Node dùng chứng chỉ được tin cậy riêng, chưa kiểm thử giao diện trình duyệt.

## ROUND 04 · Học liệu
Giữ nguyên trial 3102 của ROUND 03. Chạy node scripts/database/trial-backend.cjs --content sau build để thử mock tại 127.0.0.1:3105 với enforcement tắt. Không chuyển proxy dùng chung tự động. Chỉ dùng tài khoản và phiên thử riêng vì mock được lưu vào cùng DB 3307. Mở lại phiên mock vẫn trả mock ngay cả khi đổi provider.

Dùng cookie phiên, Origin được duyệt và X-CSRF-Token cho POST. Dưới /api/personalized dùng POST /sets/:id/analyze, POST /sessions theo EP-18 và GET /sessions/:id để xem kế hoạch. Chỉ khi người dùng yêu cầu mới POST /sessions/:id/generate không body. HTTP 200 trả job completed và contents, không polling. Khi F5 gọi GET /sessions/:id/contents?activityType=listening (bỏ query để lấy cả hai) hoặc GET /contents/:id. Hai GET trả mảng hoặc một GeneratedContent.

Ví dụ rút gọn cho phiên thử
~~~json
{"job":{"id":"gen-12-34","status":"completed","sessionId":"12"},"contents":[{"id":"34","sessionId":"12","activityType":"reading","genre":"message","passage":"For meeting 1, please review these terms: invoice.","translation":"Hãy ôn các từ sau cho cuộc họp 1: invoice.","isMockContent":true,"coverageWords":["invoice"],"references":[],"quality":{"coveragePercent":100,"generation":{"version":"toeic-v2","provider":"mock","retrieval":"unused"}}}]}
~~~
quality có thể null với bản cũ. Kiểm tra isMockContent và quality.generation.provider nếu có. Listening có listeningKind dialogue, transcriptLines theo order với id, speakerId, speaker, text, translation. Có ít nhất hai người nói và đầy đủ bản dịch thì có thể chuyển sang bước TTS. hasVerifiedTimestamps false cho đến khi đối chiếu media riêng. Không suy ra thời lượng. questions rỗng, ReadingQuestionDraft chỉ dùng để bàn giao Practice.

400 khi cả hai count bằng 0, 401 phiên sai, 403 Origin/CSRF, 404 sai chủ, 409 giữ chỗ thì đọc lại, 413 AI_CONTEXT_LIMIT thì giảm số từ, 429 QUOTA_EXCEEDED thì xem /api/subscriptions/me. 502 AI_CONFIGURATION, AI_PROVIDER_REJECTED hoặc AI_GENERATION_FAILED. Ví dụ {"statusCode":502,"code":"AI_GENERATION_FAILED","message":"Generation failed after retry"}. Với lỗi cũ thiếu code, dùng HTTP status. Khi bật enforcement mỗi passage và dialogue mới lưu tính một đơn vị riêng, FREE 2/1, PRO 20/10 mỗi ngày theo giờ Việt Nam. Lỗi giải phóng chỗ, cache hit miễn phí.

D1 thử trên 3102 với thông tin ngoài repo tại D:/ToeicLabTrial01/review-d1.json. node scripts/database/review-d1.cjs setup tạo tài khoản mới nếu chưa có. GET /reviews/due, POST /reviews/sessions, GET /reviews/sessions/:id, POST /reviews/:id/complete theo review-api-proposal.md. Gửi lại cùng submissionId và payload, kiểm tra /overview. Sau khi FE xong dùng node scripts/database/review-d1.cjs cleanup chỉ cho tài khoản D1 này.

## ROUND 05 · Listening, Dictation, Shadowing
Cổng mock 3105. Dùng tài khoản thử riêng. GET /api/personalized/contents/34/media trước, POST /api/personalized/contents/34/audio khi cần (cookie, Origin, X-CSRF-Token, không body). 201 trả trực tiếp object, kể cả cache. Ví dụ rút gọn
~~~json
{"id":"81","contentId":"34","url":"/api/personalized/media/81/stream","isMock":true,"hasVerifiedTimestamps":false,"subtitles":[{"order":1,"speakerId":"34-speaker-1","utteranceId":"34-line-1","text":"Please confirm.","translation":"Vui lòng xác nhận.","startMs":0,"endMs":800,"durationMs":800}]}
~~~
Proxy cùng origin chuyển tiếp cookie, Range và query format=vtt. Giữ nguyên status 200/206/416, Content-Type, Content-Length, Content-Range, Accept-Ranges, Cache-Control private/no-store, không chuyển binary thành JSON. Chỉ hiển thị mốc ước tính để thử player mock. Với giọng tổng hợp cần thông báo giọng do AI tạo. Dùng currentTime theo giây, khoảng [startMs,endMs), playbackRate, lặp và chuyển câu tại browser, lọc theo speakerId. Dùng subtitles JSON để bật tắt EN/VI riêng.
Một asset mới tính một TTS, FREE 2 PRO 20 mỗi ngày khi bật quota. Không tính lại khi nghe hoặc đổi chế độ. Mock 3105 tắt enforcement. Cấu hình ngoài trial dùng TTS_PROVIDER=openai, OPENAI_API_KEY, TTS_MODEL, TTS_VOICES (danh sách giọng có sẵn phân cách dấu phẩy), TTS_TIMEOUT_MS mặc định 15000 mỗi câu, MEDIA_STORAGE_DIR ngoài Git. Mock dùng TTS_PROVIDER=mock. Không dùng dữ liệu nhạy cảm trong lời thoại.
ROUND 06 đề xuất PracticeMediaDraft chọn media và utterance, dictation che 30/50/100% phía server, chỉ trả prompt đã che và audio, không trả transcript hay đáp án trước khi nộp. Stream hiện tại phục vụ tự học và có WebVTT nên cần tách quyền khi thi. ShadowingAttemptDraft chỉ là kiểu đề xuất, chưa lưu ghi âm, lịch sử hoặc điểm.

## ROUND 06 · Practice v1
Trial riêng http://127.0.0.1:3106, prefix /api/personalized. 3105 giữ ROUND 05. Dùng cookie đăng nhập, Origin và X-CSRF-Token với POST/PATCH. Self-practice cho phép mở lại bộ từ, transcript, VTT và học liệu gốc. Không dùng luồng này làm kỳ thi bảo mật.

Ví dụ phiên 12 có một từ phù hợp. POST /attempts (201)
~~~json
{"sessionId":"12","mode":"typing"}
~~~
~~~json
{"id":"81","sessionId":"12","contentId":"90","status":"in_progress","version":1,"mode":"typing","revision":0,"answers":{},"questions":[{"id":"q1","prompt":"hóa đơn"}]}
~~~
PATCH /attempts/81/progress thay toàn bộ draft, không gửi tăng dần. GET /attempts/81 sau F5 trả cùng DTO 200.
~~~json
{"revision":0,"answers":{"q1":"invoce"}}
~~~
~~~json
{"id":"81","sessionId":"12","contentId":"90","status":"in_progress","version":1,"mode":"typing","revision":1,"answers":{"q1":"invoce"},"questions":[{"id":"q1","prompt":"hóa đơn"}]}
~~~
POST /attempts/81/submit gửi toàn bộ đáp án, ít nhất một câu khác rỗng. Dùng lại submissionId khi retry mạng. GET /attempts/81/results trả cùng DTO 200.
~~~json
{"revision":1,"submissionId":"try-81","answers":{"q1":"invoce"}}
~~~
~~~json
{"id":"81","sessionId":"12","contentId":"90","status":"submitted","version":1,"mode":"typing","revision":2,"answers":{"q1":"invoce"},"questions":[{"id":"q1","prompt":"hóa đơn"}],"submissionId":"try-81","result":{"total":1,"correct":0,"incorrect":1,"accuracy":0,"items":[{"id":"q1","answer":"invoce","expected":"invoice","status":"incorrect"}]}}
~~~
POST /attempts/81/retry không body trả 201 với id mới, parentId 81 dạng chuỗi, revision 0 và answers rỗng. GET /attempts trả mảng lịch sử với setId, studyDate, mode, total, correct và accuracy (ngày và điểm null nếu chưa nộp). Trắc nghiệm gửi nguyên chuỗi option. Typing dùng NFKC, bỏ phân biệt hoa thường, chuẩn hóa khoảng trắng, dấu nháy và gạch nối tương đương, giữ khác biệt check-in và check in.

Ví dụ POST /attempts cho một câu
~~~json
{"sessionId":"12","mode":"dictation","mediaId":"51","contentId":"34","maskPercent":50,"utteranceId":"34-line-1"}
~~~
Nghe /media/51/stream theo startMs và endMs. Gửi các từ bị che theo thứ tự, nối bằng khoảng trắng trong một answer cho mỗi question.id. Khi 100% gửi cả câu. Bỏ dấu câu ngoài token, giữ contraction và từ ghép. Bỏ utteranceId để luyện cả bài. isMock true là WAV im lặng chỉ để thử giao diện. Không tính quota AI hoặc TTS.

Đọc message trong lỗi Nest. 400 INVALID_FIELDS, INVALID_ANSWER, EMPTY_SUBMISSION, INVALID_ACTIVITY hoặc INVALID_MASK. 401 đăng nhập lại, 403 kiểm tra Origin/CSRF, 404 thiếu hoặc sai chủ. 409 STALE_REVISION tải lại draft trước khi sửa, ALREADY_SUBMITTED đọc results, NOT_SUBMITTED hoặc NO_MISTAKES thì ẩn thao tác chưa phù hợp. 422 INSUFFICIENT_VOCABULARY, NO_AUDIO, NO_QUESTIONS hoặc INVALID_QUESTION thì đổi nguồn.

## ROUND 07 · Trial thống nhất
3105 và 3106 đang chạy các bản trước. Chỉ chạy lệnh đầu sau khi người phụ trách đã giải phóng 3106 trong cửa sổ bảo trì. Giữ MySQL 127.0.0.1:3307 toeiclab_migration_test và cấu hình ngoài Git D:/ToeicLabTrial01/runtime.json. Không dùng npm start cho trial.
~~~powershell
Set-Location D:\TOEIC_WEB\toeic-backend
npm.cmd run dev:isolated
~~~
Cửa sổ PowerShell thứ hai sau khi server sẵn sàng
~~~powershell
Set-Location D:\TOEIC_WEB\toeic-backend
Invoke-RestMethod http://127.0.0.1:3106/health
npm.cmd run test:isolated
~~~
Script test dùng thêm hai process tạm 3103/3104. Trial dùng Auth thật và MySQL cô lập, mock LLM/TTS, enforcement tắt. Exam lưu MySQL ở dev:isolated (storage=mysql), F5, đăng nhập lại và restart backend vẫn giữ bài. Chỉ chế độ fixture của test chạy RAM. Dùng proxy cookie cùng origin. Không cache player. Mọi POST/PATCH gửi Origin và X-CSRF-Token.

GET /api/exams cho catalogue kèm parts và grammar. GET /api/exams/lab-practice-01 cho metadata. POST /api/exams/lab-practice-01/attempts trả 201 (demo chỉ có khi storage=fixture). Ví dụ chọn một chủ đề
~~~json
{"mode":"topic","topic":"adverbs"}
~~~
Ví dụ player rút gọn
~~~json
{"id":"e1","examId":"demo","version":1,"mode":"topic","source":"fixture","revision":0,"status":"in_progress","expiresAt":null,"remainingSeconds":null,"current":"p5b","answers":{},"flags":[],"groups":[{"id":"sentence","part":5,"questions":[{"id":"p5b","prompt":"Please reply ___.","options":["prompt","promptness","promptly","prompts"]}]}]}
~~~
Các lựa chọn khác gồm {"mode":"part","part":5}, {"mode":"type","kind":"grammar"}, {"mode":"mini"}. Mini chia Listening 180 giây và Reading 300 giây theo cấu hình thử. full chưa có đề. Chỉ hiển thị section hiện hành, lưu trước switchAt. GET /api/exams/attempts/e1 khi F5, chuyển section hoặc trở lại mạng. Dùng serverNow, switchAt, expiresAt, remainingSeconds, progress. GET /api/exams/attempts/e1/media/photo chỉ cho group nghe khả dụng, Range 206/416, không VTT.

PATCH /api/exams/attempts/e1/progress trả player revision mới, gộp answers, chuỗi rỗng để xóa, flags thay cả danh sách nếu gửi.
~~~json
{"revision":0,"answers":{"p5b":"C"},"current":"p5b","flags":["p5b"]}
~~~
POST /api/exams/attempts/e1/submit gửi phần thay đổi cuối. Dùng lại cùng submissionId và answers khi mất mạng.
~~~json
{"revision":1,"submissionId":"submit-01","answers":{}}
~~~
GET /api/exams/attempts/e1/results trả player kèm result. Ví dụ trích kết quả
~~~json
{"status":"submitted","revision":2,"result":{"policy":"raw-v1","correct":1,"incorrect":0,"unanswered":0,"total":1,"accuracy":100,"scaledScore":null,"items":[{"id":"p5b","answer":"C","expected":"C","status":"correct","explanation":"The adverb modifies reply."}]}}
~~~
GET /api/exams/attempts trả tối đa 100 lượt. POST /api/exams/attempts/e1/retry không body tạo lượt không giới hạn giờ từ câu sai và bỏ trống. Hết giờ chấm bản nháp đã lưu khi truy cập tiếp, không có worker. 400 INVALID_ANSWER_OR_SECTION, 401 đăng nhập, 403 CSRF, 404 sai chủ hoặc không công bố. 409 STALE_REVISION tải lại trước khi sửa, EXPIRED hoặc SUBMITTED đọc kết quả, NOT_FINISHED hoặc NO_MISTAKES ẩn thao tác tương ứng. FULL_UNAVAILABLE khi chưa có đề full. Không suy điểm TOEIC từ accuracy.


## ROUND 08 · FE tích hợp Exam, Part Practice, Grammar
Entry point backend: npm.cmd run dev:isolated (3106, MySQL 3307, exam=mysql, mock LLM/TTS). Mọi POST/PATCH gửi Origin và X-CSRF-Token như các EP khác.

| Việc | Endpoint |
|---|---|
| Catalogue | GET /api/exams → exams[], parts[7], grammar[17] |
| Chi tiết đề | GET /api/exams/{key} (lab-mini-01, lab-practice-01) |
| Mini test có timer | POST /api/exams/lab-mini-01/attempts {"mode":"mini"} |
| Luyện theo Part | POST /api/exams/lab-practice-01/attempts {"mode":"part","part":1..7} |
| Luyện theo chủ đề | POST /api/exams/lab-practice-01/attempts {"mode":"topic","topic":"prepositions"} |
| Resume/F5 | GET /api/exams/attempts/{id} |
| Lưu nháp | PATCH /api/exams/attempts/{id}/progress {revision,answers,flags,current} |
| Nộp bài | POST /api/exams/attempts/{id}/submit {revision,submissionId,answers} (gửi lại cùng submissionId khi mất mạng) |
| Kết quả | GET /api/exams/attempts/{id}/results |
| Lịch sử | GET /api/exams/attempts |
| Làm lại câu sai | POST /api/exams/attempts/{id}/retry (body rỗng) |
| Grammar | GET /api/grammar, GET /api/grammar/{topic}, POST /api/grammar/{topic}/practice |

Player group có thêm script (kịch bản phần nghe, khi audio="script-only"), passages (Part 6/7, Part 7 đa đoạn có 2–3 phần tử), questions[{id,prompt,options}]. Không có đáp án hay giải thích trước khi nộp. Sau nộp result.items[] có expected, explanation, status (correct|incorrect|unanswered). scaledScore luôn null: không tự quy đổi 990. Nội dung là bài tự biên soạn, hiển thị nhãn "Bài luyện ToeicLab, không phải đề chính thức". Lỗi: 400 INVALID_ANSWER_OR_SECTION, 409 STALE_REVISION | SUBMITTED | EXPIRED | NOT_FINISHED | NO_MISTAKES, 404 sai chủ.


## ROUND 09 · Writing & Speaking (FE tích hợp)
Backend 3106 cần khởi động lại sau khi nhận bản build mới (npm.cmd run dev:isolated). Mọi POST/PATCH gửi Origin và X-CSRF-Token.

| Việc | Endpoint |
|---|---|
| Catalogue | GET /api/writing, GET /api/speaking |
| Chi tiết đề | GET /api/writing/{taskId}, GET /api/speaking/{taskId} |
| Bắt đầu | POST /api/{writing\|speaking}/{taskId}/attempts với {} (201) |
| Resume/F5 | GET /api/{kind}/attempts/{id} |
| Lưu nháp (Writing) | PATCH /api/writing/attempts/{id}/draft {"revision":0,"text":"..."} |
| Nộp (Writing) | POST /api/writing/attempts/{id}/submit {"revision":1,"submissionId":"s-1","text":"..."} |
| Hoàn thành (Speaking) | POST /api/speaking/attempts/{id}/complete {"revision":0,"submissionId":"s-1","recording":{"mode":"client-local","durationMs":21000}} |
| Lịch sử | GET /api/{kind}/attempts |
| Xem lại + bài mẫu | GET /api/{kind}/attempts/{id}/review (409 nếu chưa nộp) |

Task id mẫu: writing wp-01..03 (hình), we-01..02 (email), wo-01..02 (luận); speaking sr-01..02, sd-01..02, sq-01..03, si-01..02, so-01.
Attempt Writing rút gọn:
~~~json
{"id":"u1","kind":"writing","taskId":"we-01","status":"in_progress","revision":1,"text":"Dear Ms. Kim...","wordCount":8,"meetsMinimum":false,"task":{"timeLimitSeconds":600,"minWords":40,"timer":"advisory"},"assessment":null,"reference":null}
~~~
Sau nộp: status "submitted", reference {text,notes}, assessment {"status":"assessmentUnavailable","available":false,"graded":false,"scores":null,"estimatedToeicScore":null,"criteria":["grammar","vocabulary","coherence","taskCompletion"]}. Hiển thị "Chưa có chấm điểm AI", không tự hiện điểm. Timer chỉ mang tính gợi ý, FE tự đếm theo timeLimitSeconds/prepSeconds/responseSeconds.
Speaking: detail có prepSeconds, readSeconds, responseSeconds, text (read aloud), picture.description, script (câu hỏi dạng văn bản, chưa có audio), information, recording {mode:"client-local",serverStoresAudio:false,uploadAccepted:false}. FE ghi bằng MediaRecorder và phát lại cục bộ, không gửi audio. complete trả audioStored:false, pronunciationVerified:false, sample (câu trả lời mẫu), assessment unavailable (kèm audioAnalyzed:false).


## ROUND 10 · Admin (FE)
Cần đăng nhập tài khoản role ADMIN (me.user.role==="ADMIN"); ẩn menu quản trị với USER, nhưng quyền thật do server (403). POST gửi Origin và X-CSRF-Token.

| Màn hình | Endpoint |
|---|---|
| Dashboard | GET /api/admin/dashboard |
| Người dùng | GET /api/admin/users?page=1&pageSize=20&q=&role=&status= |
| Chi tiết | GET /api/admin/users/{id} |
| Cấp PRO | POST /api/admin/users/{id}/subscription/grant {"days":30,"reason":"...","requestId":"uuid"} |
| Thu hồi PRO | POST /api/admin/users/{id}/subscription/revoke {"reason":"...","requestId":"uuid"} |
| Khóa/mở | POST /api/admin/users/{id}/status {"status":"DISABLED"\|"ACTIVE"} |
| Học liệu | GET /api/admin/content, GET /api/admin/content/{grammar\|exams\|writing\|speaking\|vocabulary-sets}?q=, GET /api/admin/content/{type}/{id} |
| Kiểm tra JSON đề | POST /api/admin/content/exams/validate {"exam":{...}} |

Users trả {page,pageSize,total,items[{id,email,displayName,role,status,createdAt,lastSeenAt,plan,proExpiresAt}]}; plan null với ADMIN. Dùng cùng requestId khi thử lại grant/revoke. Lỗi 409 ADMIN_PROTECTED, 409 đã là PRO. Học liệu hiện chỉ xem (editable=false). Dashboard.revenue luôn null.


## ROUND 11 · Admin Content (FE)
Đọc GET /api/admin/content: nếu writable=false thì chỉ hiển thị chế độ xem (ghi trả 503). Khi writable=true:

| Việc | Endpoint |
|---|---|
| Danh sách | GET /api/admin/content/{type}?status=&q=&page=&pageSize= (type: exams, grammar, writing, speaking) |
| Chi tiết (kèm đáp án) | GET /api/admin/content/{type}/{id} -> {origin,status,revision,editable,item} |
| Tạo nháp | POST /api/admin/content/{type} {"payload":{...},"override":false} |
| Sửa | PATCH /api/admin/content/{type}/{id} {"revision":1,"payload":{...}} |
| Đổi trạng thái | POST /api/admin/content/{type}/{id}/status {"revision":2,"status":"published"} |
| Import xem trước | POST /api/admin/content/{type}/import/preview {"items":[...]} -> digest |
| Import xác nhận | POST /api/admin/content/{type}/import/confirm {"items":[...],"digest":"..."} |
| Audit | GET /api/admin/audit?page=&pageSize=&action= |

Luôn gửi lại revision mới nhất sau mỗi thao tác (409 STALE_REVISION: tải lại). Trạng thái hợp lệ: draft->published|archived, published->draft|archived, archived->draft. Mục origin=static không sửa trực tiếp: tạo bản managed cùng id với override:true. payload của Exam/Writing/Speaking/Grammar có cùng cấu trúc với phần detail (xem item của mục static làm mẫu). Lỗi 400 INVALID_CONTENT kèm message, hiển thị cho admin. Học viên không đổi API.

### Round 11B cập nhật
- Môi trường dev:isolated (3106) bật `CONTENT_STORE=mysql` sau khi áp dụng migration `AdminContentAudit1797720000000` trên `toeiclab_migration_test`: `GET /api/admin/content` trả `writable:true`, `GET /api/admin/audit` trả 200.
- JSON mẫu để tải/import thử: `docs/samples/content/{writing,speaking,exams,grammar}.import.json` (body của `import/preview`; gửi lại đúng `items` + `digest` ở `import/confirm`). Grammar chỉ ghi đè bài có sẵn nên có `"override": true`.
- ID (users, attempts, audit `actorId`/`targetId`) là BIGINT, luôn là **string** và có thể lớn hơn `Number.MAX_SAFE_INTEGER`: FE không được `Number()`/`parseInt` các id này.
- Production: FE `https://toeiclab.tomoe046.com` phải proxy cùng origin `/api/*` -> `https://api-toeiclab.tomoe046.com/api/*` và giữ nguyên header `Origin` của trình duyệt (BE chỉ chấp nhận đúng `AUTH_ORIGIN`). Cookie `__Host-toeiclab` (Secure, không Domain) nên không dùng gọi cross-origin trực tiếp.

### Round 13A — Demo pack
- `GET /api/grammar` trả 27 chủ đề khi gói demo đã được seed (17 tĩnh + 10 managed). 10 chủ đề mới (articles, quantifiers, modal-verbs, reported-speech, causative-verbs, subjunctive, conjunctive-adverbs, noun-clauses, parallel-structure, phrasal-verbs) chỉ xuất hiện khi mục tương ứng đã `published`; chi tiết `GET /api/grammar/{topic}` như các bài khác.
- Exam `demo-reading-01` (Part 5-7) xuất hiện trong `GET /api/exams` khi published; chế độ làm theo part (`mode:"part", part:5|6|7`). Đáp án và giải thích chỉ có sau khi nộp.
- Admin: ở danh sách `GET /api/admin/content/grammar`, 10 chủ đề mới có `origin:"managed"` (không có bản tĩnh để ghi đè).
