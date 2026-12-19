# ToeicLab • Contract tích hợp • bản chờ duyệt

[BE-ONBOARDING-02](onboarding-proposal.md) đã kích hoạt. Hồ sơ học tập thuộc tài khoản đang đăng nhập.

Chi tiết [EP-38–43](review-api-proposal.md) ưu tiên cho lịch ôn.

Base /api/personalized. Cột DTO lấy tên theo ../toeic-frontend/src/features/personalized/types/index.ts và docs/personalized-api-contract.json v1.0.0, bổ sung biến thể từ Markdown. Cột cuối ưu tiên hơn DTO FE khi gọi BE hiện tại. “Có” chỉ xác nhận route. “Đề xuất” chưa gọi được. [OpenAPI](openapi-proposal.json) mô tả chi tiết lát cắt ưu tiên. Không phát sinh Swagger runtime.

|ID|BE|Method và path|Body FE và query|Response FE mong muốn|Quyết định tích hợp hoặc tiêu chí test|
|---|---|---|---|---|---|
|ONB-01|Có|GET /onboarding|—|OnboardingRecord|SessionGuard, không nhận query|
|ONB-02|Có|PATCH /onboarding|OnboardingPatch|OnboardingRecord|Origin + CSRF, expectedUpdatedAt tùy chọn, đọc lại khi 409|
|EP-01|Có|GET /overview|?tz|DashboardOverview|Streak và lịch tuần UTC+7, [DTO, availability và lỗi](dashboard-api-proposal.md), chỉ phiên hợp lệ, hồ sơ qua /api/auth/me|
|EP-02|Đề xuất|GET /standard-tracks|—|{ tracks: StandardTrack[]; completedLessonIds: string[] }|Đọc danh mục có bản quyền và completion của tôi|
|EP-03|Đề xuất|POST /standard-tracks/lessons/:lessonId/toggle|—|string[]|Toggle chỉ lesson hợp lệ, chống lặp bằng request key|
|EP-04|Có|GET /sets|?search, topic, part, page, limit|VocabularySetsCollectionResult|BE trả Set[] id giảm, chưa có stats/filter|
|EP-05|Có|POST /sets|CreateVocabularySetInput|VocabularySet|Chỉ {title,topic?}, source do server đặt|
|EP-06|Có|GET /sets/:id|—|VocabularySetDetailData hoặc null|Set đơn, ghép EP-09 và EP-16 ở adapter|
|EP-07|Có|PATCH /sets/:id|UpdateVocabularySetInput|VocabularySet|{title?,topic?}, không gửi description|
|EP-08|Có|DELETE /sets/:id|—|void|204 hoặc 409 khi còn từ hoặc bị tham chiếu|
|EP-09|Có|GET /sets/:id/words|—|VocabularyWordWithDetails[]|Word[] theo id tăng, map word_type|
|EP-10|Có|POST /sets/:id/words|{ inputs: ManualWordInput[]; options?: AddWordsToSetOptions }|ImportWordsResult|Một WordInput → Word, 201, trùng 409|
|EP-11|Có|POST /sets/:id/import|{ inputs: ManualWordInput[]; sourceType?: 'excel' hoặc 'existing_vault'; legacyRefs?: Record<string, SyncVaultWordItem> }|ImportWordsResult|Multipart file → ImportReport, 200|
|EP-12|Có|PATCH /words/:id|UpdateWordInput|VocabularyWordWithDetails|Partial WordInput → Word, trùng 409|
|EP-13|Có|DELETE /words/:id|—|void|204 hoặc FK 409|
|EP-14|Đề xuất|POST /sets/:id/words/batch|{ action: 'delete' hoặc 'set_mastery'; wordIds: string[]; mastery?: MasteryLevel }|void|Chọn JSON POST, 204, khóa bộ và kiểm tra toàn bộ ID|
|EP-15|Có|POST /sets/:id/analyze|—|SetAnalysisResult|200, chỉ lưu nguồn khớp|
|EP-16|Có|GET /sets/:id/analysis|—|SetAnalysisResult hoặc null|200 JSON null khác analyzed rỗng|
|EP-17|Có|POST /words/:id/enrich|—|WordEnrichSuggestion|200, unsupported hợp lệ, không tự ghi đè|
|EP-18|Có|POST /sessions|CreateSessionInput|LearningSession|201, kiểm tra cùng set và mode, tính lại plan|
|EP-19|Có|GET /sessions|—|LearningSession[]|200, chỉ phiên của tôi|
|EP-20|Có|GET /sessions/:id|—|SessionDetailData hoặc null|200, tiến độ và attempts còn placeholder|
|EP-21|Có|PATCH /sessions/:id|{ title?: string; currentActivityType?: LearningActivityType; status?: 'not_started' hoặc 'in_progress' hoặc 'completed'; activityUpdate?: { type: LearningActivityType; status: ActivityStatus } }|LearningSession|200, chỉ activity trong phiên|
|EP-22|Có|POST /sessions/:id/generate|—|{ job: GenerationJob; contents: GeneratedContent[] }|200 đồng bộ, không polling|
|EP-23|Đề xuất|GET /jobs/:id|—|GenerationJob hoặc null|Chờ bảng job, chỉ đọc job thuộc phiên|
|EP-24|Có|GET /sessions/:id/contents|?activityType|GeneratedContent[]|200, lọc reading hoặc listening|
|EP-25|Đề xuất|POST /sessions/:id/contents|{ activityType?: 'reading' hoặc 'listening' }|{ content: GeneratedContent hoặc null; note?: string }|Ưu tiên EP-22 + EP-24 trước khi sinh riêng|
|EP-26|Có|GET /contents/:id|—|GeneratedContent hoặc null|200, hiện chưa có media và câu hỏi|
|EP-27|Có (BE05 mock)|POST /contents/:id/audio|—|GeneratedMedia|Dialogue, cache/reuse, speaker voices, subtitle EN/VI, `timestampSource: estimated` cho mock|
|EP-28|Đề xuất|POST /contents/:id/video|—|GeneratedMedia hoặc null|MP4 phải decode được, chỉ sau audio hợp lệ|
|EP-29|Có (BE05)|GET /contents/:id/media|—|GeneratedMedia[]|Mảng rỗng khi chưa tạo, không lộ storage path; stream qua `GET /media/:mediaId/stream`|
|EP-30|Đề xuất|PATCH /sessions/:id/listening-progress|{ activeContentId?: string; completedContentId?: string }|ListeningProgressRecord|Ít nhất một ID cùng phiên, gộp completion|
|EP-31|Đề xuất|PATCH /sessions/:id/shadowing-progress|{ contentId: string; toggleLineId?: string; completedLineIds?: string[]; playbackSpeed?: number }|ShadowingProgressRecord|Line thuộc content, ưu tiên danh sách tuyệt đối khi retry|
|EP-32|Đề xuất|POST /sessions/:id/practice|CreateToeicPracticeInput|{ attempt: PracticeAttempt; note?: string }|Session path làm chuẩn, setId khớp, Part 1–7, không fixture|
|EP-33|Đề xuất|GET /sessions/:id/questions|?parts|{ questions: PracticeQuestion[]; note?: string }|Ẩn đáp án và giải thích khi đang thi|
|EP-34|Đề xuất|POST /attempts|{ sessionId: string; activityId: string; activityType: LearningActivityType; part?: ToeicPart }|PracticeAttempt|Activity và Part thuộc phiên, tạo một attempt|
|EP-35|Đề xuất|GET /attempts/:id|—|PracticeAttemptDetailData|Chỉ lưu nháp khi còn giờ và chưa submit|
|EP-36|Đề xuất|POST /attempts/:id/submit|SubmitAttemptPayload|PracticeAttempt|Server chấm lại, submit lặp không cộng đôi|
|EP-37|Đề xuất|GET /attempts/:id/results|—|PracticeAttempt hoặc null|Chỉ trả kết quả đã nộp, chưa nộp 409|
|EP-38|Có|PATCH /words/:id/progress|{ rating, expectedRevision, submissionId }|VocabularyProgress|Server tính lịch, 409 nếu revision cũ|
|EP-39|Có|GET /reviews/due|?setId, topic, part, mastery, dueStatus, tz|ReviewQueueData|Lọc theo chủ, hạn tăng dần rồi ID|
|EP-40|Có|POST /reviews/sessions|{ title?: string; mode: 'flashcard' hoặc 'quiz'; wordIds: string[]; submissionId: string }|ReviewPracticeSession|Chỉ từ của chủ, không nhận danh sách rỗng|
|EP-41|Có|POST /reviews/:id/complete|{ items: ReviewRating[]; submissionId: string }|ReviewPracticeSession|Đúng tập từ trong phiên ôn, trả kết quả cũ khi lặp|
|EP-42|Có|GET /progress|?wordId,limit,cursor,tz,include,range,from,to|ReviewHistory + metrics tùy chọn|[Quy tắc lọc](learning-progress.md)|
|EP-43|Có|GET /sets/:id/progress|—|SetProgressReport hoặc null|Chỉ số riêng từng bộ, kiểm tra owner|
|EP-33|Đề xuất|GET /questions/:id|—|PracticeQuestionPublic|Ẩn đáp án và giải thích khi đang thi|
|EP-35|Đề xuất|PATCH /attempts/:id/progress|{answers?:Record<string,string>,flaggedQuestionIds?:string[],currentQuestionIndex?:number,durationSeconds?:number}|PracticeAttempt|Chỉ lưu nháp khi còn giờ và chưa submit|
|EP-40|Có|GET /reviews/sessions/:id|—|ReviewPracticeSession|Chỉ từ của chủ, không nhận danh sách rỗng|

## Wire format và tương thích

- ID DB là chuỗi số nguyên dương BIGINT UNSIGNED, giữ dạng string xuyên suốt. ID line và job tổng hợp là opaque string. Không dùng UUID fixture để gọi DB. Tất cả route yêu cầu danh tính server, EP-01 dùng SessionGuard, các route cá nhân hóa khác dùng DevUserGuard chuyển tiếp SessionGuard khi AUTH_MODE=session. Không gửi user_id. Owner theo chuỗi quan hệ trong database-design. Một ID ngoài quyền trả 404 kể cả trong batch. Không nhận URL storage tùy ý.
- Hiện Set gồm id,user_id,title,topic,source,created_at. Word gồm id,set_id,word,meaning,ipa,word_type,example,lexical_details,analysis_status,created_at tùy projection. Adapter đổi snake_case sang camelCase theo từng DTO. Không ép đổi RagReference. EP-04 chưa phân trang, EP-06 không bọc detail. Không tự tạo thống kê giả. EP-05/07 bỏ trường ngoài whitelist trước khi gọi, báo UI nếu description chưa hỗ trợ.
- WordInput gồm word bắt buộc, meaning, ipa, word_type, example tùy chọn. Trim, title/word 1–200, topic 120, ipa 200, word_type 80, meaning/example tối đa 65535 byte UTF-8. PATCH thiếu giữ nguyên, null chỉ với cột nullable. EP-10 adapter có thể gửi tuần tự từng từ và hiển thị kết quả từng lần, không đảm bảo atomic batch. EP-11 dùng file .xlsx tối đa 3.000.000 byte. ImportReport gồm imported_count,duplicate_count,invalid_count,issues theo row và reason. Chưa có existing_vault.
- EP-14 MD dùng DELETE /sets/:id/words/batch và PATCH /sets/:id/words/bulk-mastery. Đề xuất chỉ dùng một POST như JSON, action set_mastery yêu cầu mastery. EP-03 chọn string[] như JSON. EP-32 hoãn alias POST /toeic-practice đến khi hỗ trợ không có session. EP-33 chọn envelope JSON cho list. EP-35 và EP-40 lấy thêm đường dẫn từ Markdown.
- EP-18 body thực tế {setId,title?,config,proposal,reviewWordIds?}. Xem src/personalized/sessions/session.dto.ts cho nested validation. EP-22 không body, trả job completed và contents ngay. EP-23 không dùng cho job tổng hợp. EP-25 nếu triển khai yêu cầu activityType để tránh nhầm sinh cả lô. EP-27/28 không body, đề xuất 201 mới, 200 cache hit. Sau đó GET EP-26 để lấy mốc. File private cần cookie cùng origin hoặc URL ký ngắn hạn, hỗ trợ Range 206 và 416.
- EP-32/33/35 dùng DTO public bỏ correctIndex, explanation, transcript và khóa đáp án trước submit cả ở nested objects. FE cần type riêng. EP-36 chỉ tin answers theo questionId, kiểm tra option thuộc câu, flaggedQuestionIds thuộc attempt, bỏ qua số đúng và wordResults của client. EP-38/41 cùng submissionId khác dữ liệu trả 409. EP-31 không gửi cả toggle và danh sách, toggle cần idempotency key.
- Đề xuất query timezone IANA mặc định Asia/Ho_Chi_Minh. Ngày YYYY-MM-DD, timestamp UTC ISO. Danh sách nhỏ giữ array. Mở rộng EP-04 bằng version mới khi cần search/topic/part/status/page/limit, mặc định page 1 limit 20 max 100, sort id DESC. Không đổi root response v1. EP-39 lọc trước phân trang, tổng tính trên cả tập. EP-42 trend 7/30 ngày theo tz.

## HTTP

Đề xuất GET/PATCH và action 200, POST tạo resource 201, DELETE và batch void 204. Chưa dùng 202 khi chưa có durable job. 400 sai DTO, 401 thiếu identity, 404 không có hoặc ngoài quyền, 409 xung đột trạng thái/trùng/FK, 413 quá cỡ, 429 quota đề xuất, 502 output provider lỗi, 503 thiếu cấu hình, 500 lỗi nội bộ. Nest hiện trả message dạng chuỗi hoặc mảng, chưa đảm bảo code/timestamp. Adapter đọc được cả hai. Ví dụ lỗi mục tiêu và dữ liệu minh họa, không phải log thực tế:

~~~json
{"statusCode":409,"error":"Conflict","message":"Từ đã có trong bộ","code":"WORD_DUPLICATE","timestamp":"2026-12-17T08:00:00Z"}
~~~

~~~http
POST /api/personalized/sets/8/words
Content-Type: application/json

{"word":"confirm","word_type":"verb"}
~~~

~~~http
POST /api/personalized/contents/42/audio

HTTP/1.1 201 Created
Content-Type: application/json

{"id":"81","contentId":"42","kind":"audio","url":"/private/media/81","durationSeconds":4.82}
~~~

URL file chỉ minh họa. Chốt transport trước BE05. Điều kiện nghiệm thu chung và từng nhóm ở [ma trận](backend-gap-analysis.md).

## ToeicLab Auth

POST /api/auth/register, POST /api/auth/login, GET /api/auth/me, POST /api/auth/logout đã có controller và test HTTP cô lập. [Contract, mã lỗi và hướng dẫn Next.js](../database/06-api-binding-readiness.md#be-auth-01b--http-đã-kiểm-thử-bằng-repository-giả-lập). Đã kiểm thử Auth và kho với MySQL cô lập, xem [handoff](frontend-handoff.md). Khi AUTH_MODE=session, dùng cookie và CSRF cho API cá nhân hóa, không dùng Bearer hay DEV_USER_ID.

## Round 03

GET /api/subscriptions/me yêu cầu session, không cần CSRF cho GET. [DTO và lỗi](subscription-proposal.md). [EP-18 Smart](personalized-learning-rules.md) bổ sung recommendation tùy chọn. EP-42 hạn 7 ngày cho FREE khi enforcement=true.

## ROUND 04 · EP-22, EP-24, EP-26
Giữ nguyên transport và cookie. GeneratedContent thêm quality nullable, gồm targetWordCount, coveredTargetWordIds, coveragePercent (null nếu không có target), minCoveragePercent nullable, sourceUses và generation tùy chọn. generation gồm version, provider, retrieval (cited, unused, no_match), coveredReviewWordIds và usage tùy chọn (inputTokens, outputTokens của lần trả kết quả hợp lệ cho cả batch cùng loại, không cộng theo từng item). Transcript thêm speakerId ổn định trong content. Xem frontend-handoff.md cho lỗi và cách đọc lại.

## ROUND 05 · EP-27/29
POST /api/personalized/contents/:id/audio không body, HTTP 201 cả khi tái sử dụng. GET /api/personalized/contents/:id/media trả 200 GeneratedMedia[]. Dùng url từ response để GET /api/personalized/media/:mediaId/stream, thêm ?format=vtt để lấy WebVTT song ngữ. Không polling. 400 sai loại hoặc transcript, 401 thiếu phiên, 403 Origin/CSRF, 404 sai chủ hoặc thiếu file, 409 reservation, 429 quota, 502 provider/format, 503 cấu hình/rate limit/file cache thiếu, 504 timeout.
GeneratedMedia bổ sung sessionId, provider và subtitles[].{segmentId,utteranceId,speakerId,startMs,endMs,durationMs,vocabulary} tùy phiên bản, giữ lineId, order, speaker, text, translation, startSec, endSec. vocabulary là các cụm từ coverage khớp nguyên từ trong câu. Mốc theo số mẫu PCM mono 24 kHz 16-bit, nối liền không thêm khoảng nghỉ. Mock im lặng luôn estimated và hasVerifiedTimestamps=false. Không có căn chỉnh từng từ.
