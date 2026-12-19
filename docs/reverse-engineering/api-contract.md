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
|EP-34|Có · Practice v1|POST /attempts|Xem Practice v1 bên dưới|PracticeV1|Self-practice|
|EP-35|Có · Practice v1|GET /attempts/:id|Xem Practice v1 bên dưới|PracticeV1|Self-practice|
|EP-36|Có · Practice v1|POST /attempts/:id/submit|Xem Practice v1 bên dưới|PracticeV1|Self-practice|
|EP-37|Có · Practice v1|GET /attempts/:id/results|Xem Practice v1 bên dưới|PracticeV1|Self-practice|
|EP-38|Có|PATCH /words/:id/progress|{ rating, expectedRevision, submissionId }|VocabularyProgress|Server tính lịch, 409 nếu revision cũ|
|EP-39|Có|GET /reviews/due|?setId, topic, part, mastery, dueStatus, tz|ReviewQueueData|Lọc theo chủ, hạn tăng dần rồi ID|
|EP-40|Có|POST /reviews/sessions|{ title?: string; mode: 'flashcard' hoặc 'quiz'; wordIds: string[]; submissionId: string }|ReviewPracticeSession|Chỉ từ của chủ, không nhận danh sách rỗng|
|EP-41|Có|POST /reviews/:id/complete|{ items: ReviewRating[]; submissionId: string }|ReviewPracticeSession|Đúng tập từ trong phiên ôn, trả kết quả cũ khi lặp|
|EP-42|Có|GET /progress|?wordId,limit,cursor,tz,include,range,from,to|ReviewHistory + metrics tùy chọn|[Quy tắc lọc](learning-progress.md)|
|EP-43|Có|GET /sets/:id/progress|—|SetProgressReport hoặc null|Chỉ số riêng từng bộ, kiểm tra owner|
|EP-33|Đề xuất|GET /questions/:id|—|PracticeQuestionPublic|Ẩn đáp án và giải thích khi đang thi|
|EP-35|Có · Practice v1|PATCH /attempts/:id/progress|Xem Practice v1 bên dưới|PracticeV1|Self-practice|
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

## Practice v1 · ROUND 06
EP-34 POST /attempts (201) nhận sessionId và mode. Nếu có activityId, gửi cả activityType trùng activity của phiên. Chọn meaning, english, context hoặc typing cho quiz (tối đa 20 câu từ target/review, bốn lựa chọn cho trắc nghiệm). Dictation dùng dictation hoặc fill, bắt buộc contentId và mediaId của dialogue, maskPercent 30/50/100 mặc định 100 hoặc 50 cho fill, tùy chọn utteranceId. comprehension cần contentId, dữ liệu generated_questions loại comprehension-v1 với options gồm bốn chuỗi khác nhau, correct_answer.correctIndex 0–3 và explanation, hoặc body.questions cùng cấu trúc correctIndex trực tiếp. Đề xuất Content Generation chỉ xuất bản câu hỏi sau kiểm tra nguồn, đáp án và phiên bản. EP-32/33 cho Part 1–7 vẫn là đề xuất.

EP-35 GET /attempts/:id và PATCH /attempts/:id/progress (200). EP-36 POST /attempts/:id/submit (200). EP-37 GET /attempts/:id/results (200). GET /attempts trả tối đa 100 bản ghi mới nhất. POST /attempts/:id/retry (201) tạo bản mới với câu sai, giữ ID câu trong phạm vi attempt. Ví dụ tại frontend-handoff.md. DTO OpenAPI PracticeV1 thay thế proposal cho các route này.

Dữ liệu practice_attempts.answers version 1 chứa snapshot câu, khóa riêng, draft và kết quả. Với quiz, generated_contents.exercise giữ liên kết bắt buộc. submitted là trạng thái cuối. Không đổi schema. Lịch học tính mỗi bài submitted một lần vào ngày UTC+7, tách ratings. EP-42 metrics.objective gồm attempts, total, correct, accuracy, groups theo date/mode/setId. EP-01 dùng chung lịch. Accuracy theo câu, mỗi lượt thoại là một câu, sai một blank là sai câu. Thời lượng vẫn null. Không cộng XP hoặc suy điểm thi. Đề xuất chỉ gợi ý ôn câu sai, đợi người học tự đánh giá trước khi áp dụng fixed-v1.

## ROUND 07 · Exam v1
Root /api/exams, cookie SessionGuard, Origin và CSRF khi ghi. Các EP Practice giữ nguyên. Xem OpenAPI và frontend-handoff.md. GET /api/exams trả collection, plan, Parts và grammar kèm access chung FREE/PRO. Không giữ chỗ AI. GET /api/exams/:key chỉ metadata đã xuất bản. Dữ liệu kho độc lập với generated_contents, không có đường đọc lời thoại qua EP-26 hay EP-29.

Định dạng import Admin dự kiến là JSON theo Exam trong src/personalized/exam/bank.ts. ID ổn định, version tăng khi sửa. status draft/published/retired, source manual/reviewed/ai/licensed/fixture. Duyệt quyền và chất lượng trước xuất bản. Mỗi group chứa part, passages hoặc tham chiếu media dùng chung, transcript riêng và questions gồm id, prompt, options, key A–D, explanation, topic, kind. validateBank kiểm tra cấu trúc. Không có endpoint nhập hoặc chỉnh sửa công khai. Demo kỹ thuật tự viết 14 câu, 8 nhóm. Part 1 chỉ có nhãn placeholder. Các nhóm nghe dùng WAV im lặng 2 giây. Không phải đề chuẩn. mode full đòi ngân hàng full đã duyệt và timing riêng.

Round 08: migration ExamAttempts1797710000000 đã áp dụng trên MySQL cô lập 3307 (backup và restore verification trước đó). Bảng exam_attempts: id CHAR(36), user_id FK users(id) ON DELETE RESTRICT, started_ms, snapshot_version, revision, status, snapshot JSON; index user_id và (user_id, started_ms). Rollback chỉ khi bảng rỗng. EXAM_STORE=mysql (dev:isolated) lưu bền qua restart; EXAM_STORE=fixture giữ bộ nhớ cho test. Không cấu hình trả 503. Không áp dụng cho database nguồn 3306.


## ROUND 08 · Question Bank, Grammar, Results
Ngân hàng tự biên soạn (source manual, official=false, provenance ghi rõ không phải đề TOEIC chính thức): lab-mini-01 (mini test Part 1–7, có timer) và lab-practice-01 (luyện từng Part, từng chủ đề ngữ pháp). Part 3,4,6,7 có nhóm câu; Part 7 có single và multiple passages. Mỗi câu có difficulty, topic, kind và giải thích tiếng Việt. Phần nghe là kịch bản văn bản (audio="script-only", trường group.script, listening="script-only"), chưa có audio thật, không dùng WAV im lặng. FE hiển thị script thay cho trình phát.

Grammar (SessionGuard): GET /api/grammar (17 chủ đề: topic,title,titleVi,priority,summary,access,practice), GET /api/grammar/:topic (theory[], formulas[], examples[{en,vi}], mistakes[], tips[], related[], practice), POST /api/grammar/:topic/practice (không body, 201, trả player như POST /api/exams/:key/attempts với mode topic). 404 chủ đề không tồn tại, 403 thiếu CSRF.

Catalogue GET /api/exams: parts[7] gồm part, access, examId, count, listening. Luyện Part: POST /api/exams/lab-practice-01/attempts {"mode":"part","part":5}.
Kết quả chấm phía server (scaledScore luôn null, chưa có chính sách quy đổi TOEIC 990): total, correct, incorrect, unanswered, accuracy, sections{listening,reading}, parts{1..7}, topics, items[].
Lịch sử GET /api/exams/attempts có thêm title, submittedAt, total, correct, incorrect, unanswered. Dashboard: GET /api/personalized/progress?include=metrics trả thêm metrics.exam {attempts,correct,total,accuracy}; overview tính lượt thi đã nộp vào lịch học. Tính một lần/lượt, không cộng vào practiceAttempts.


## ROUND 09 · Writing & Speaking foundation
Root /api/writing và /api/speaking, SessionGuard, CSRF khi ghi, Cache-Control no-store cho attempt. Nội dung tự biên soạn (official=false, provenance). Cấu trúc theo ETS: Writing Q1–5 viết câu theo hình (8 phút), Q6–7 trả lời email (10 phút/câu), Q8 bài luận (30 phút, tối thiểu 300 từ); Speaking Q1–2 read aloud (45s chuẩn bị/45s nói), Q3–4 describe picture (45/30), Q5–7 respond to questions (3s; 15/15/30), Q8–10 respond using information (đọc 45s, 3s; 15/15/30), Q11 express an opinion (45/60). Đề Q10 Propose a solution đã được thay bằng cấu trúc mới của ETS (3 câu info).

Lưu trữ: tái sử dụng bảng exam_attempts (JSON snapshot có kind='writing'|'speaking'); không có migration mới. Exam/Dashboard lọc kind IS NULL nên không đếm lẫn. Cần EXAM_STORE=mysql (hoặc fixture trong test).

Ranh giới dữ liệu: bài làm học viên (text) tách khỏi reference/sample. Hai trường này là null cho đến khi nộp hoặc hoàn thành. Server tính wordCount. Nộp lặp với cùng submissionId và nội dung trả 200 không đổi; khác nội dung trả 409 SUBMITTED. Lỗi: 400 INVALID_FIELDS | INVALID_TEXT | EMPTY_RESPONSE | INVALID_RECORDING | INVALID_SUBMISSION, 409 STALE_REVISION | SUBMITTED | NOT_SUBMITTED | NOT_COMPLETED.

Speaking MVP: ghi âm và nghe lại cục bộ ở FE. Backend không nhận hoặc lưu audio (serverStoresAudio=false). complete chỉ nhận metadata recording. pronunciationVerified luôn false.

Assessment: interface AssessmentProvider (src/personalized/skills/assessment.ts), tiêu chí Writing grammar/vocabulary/coherence/taskCompletion, Speaking pronunciation/fluency/grammar/relevance. Chưa có provider thật: API trả assessment {status:'assessmentUnavailable',available:false,graded:false,scores:null,estimatedToeicScore:null}. Không điểm giả. Mock chỉ nằm trong unit test.


## ROUND 10 · Admin & Content Management
Root /api/admin, bảo vệ bởi SessionGuard (cookie, CSRF cho ghi) rồi AdminGuard (role ADMIN lấy từ DB theo session, không từ client). USER nhận 403, chưa đăng nhập 401. ADMIN độc lập với FREE/PRO (plan=null). Không có route nào cấp ADMIN: tài khoản ADMIN đầu tiên do DBA đặt role ngoài ứng dụng (xem docs/deployment-readiness.md). Cache-Control no-store.

Dashboard: số liệu đếm trực tiếp từ DB. Mục thiếu cơ sở trả null (revenue). Exam, Writing, Speaking đếm tách theo snapshot.kind nên không trùng.
Users: phân trang page/pageSize (≤100), tìm q, lọc role/status. Không trả hash, token hay session. Subscription: grant {days,reason,requestId} và revoke {reason,requestId} dùng SubscriptionService.change (idempotent theo requestId). Khóa/mở: POST users/:id/status {status}, chỉ khóa mềm (xóa phiên, giữ dữ liệu). Tài khoản ADMIN và chính mình trả 409 ADMIN_PROTECTED. Tài khoản đã khóa không cấp/thu hồi PRO được (404).
Content: Grammar, Exam bank, Writing và Speaking là dữ liệu tĩnh trong mã nguồn nên API chỉ đọc (list/detail/q), editable=false. POST content/exams/validate kiểm tra JSON bằng validateBank, không lưu. Muốn CRUD bền vững cần migration content_items (bản nháp src/database/drafts/1797720000000-ContentItems.ts, chưa áp dụng, cần duyệt). Vocabulary sets chỉ liệt kê metadata, không đọc nội dung học viên.
Sửa lỗi: SubscriptionService.run settle khóa hàng user trước, tránh ER_LOCK_DEADLOCK khi hai yêu cầu đồng thời (bằng chứng 4/30 lượt hai bên cùng thất bại, sau sửa 0/60).
GET /health/ready (công khai): ping DB và cờ chế độ (mock/real), 503 khi DB lỗi.


## ROUND 11 · Content management, audit, deploy
Content CRUD (/api/admin/content/:type, type = exams|grammar|writing|speaking) chỉ bật khi CONTENT_STORE=mysql và bảng content_items đã được duyệt/áp dụng; nếu không, ghi trả 503 CONTENT_PERSISTENCE_UNAVAILABLE còn đọc và học viên không đổi. Bank tĩnh vẫn hoạt động. Mục managed trạng thái draft/published/archived, mỗi lần đổi tăng revision (409 STALE_REVISION khi sửa đồng thời). Learner chỉ thấy published; published trùng slug với bank tĩnh sẽ ghi đè mục tĩnh (cần override:true khi tạo), archive thì trở về mục tĩnh hoặc ẩn. Exam published muốn sửa phải tăng version. Bài Exam đã làm giữ snapshot đề; attempt Writing/Speaking giữ snapshot task nên sửa/archive học liệu không đổi lịch sử. Không bao giờ trả đáp án/bài mẫu trước khi nộp. Import: preview (không ghi, trả digest) rồi confirm kèm digest, tất cả hợp lệ mới ghi (draft, một transaction).
Audit: GET /api/admin/audit (503 khi chưa có bảng). Ghi: subscription.grant/revoke, user.disable/enable, content.create/update/publish/unpublish/archive/import, admin.bootstrap. Chỉ lưu khóa trong danh sách cho phép (days, reason, requestId, status, type, slug, revision, count, from, to), không password/token/cookie/nội dung.
Triển khai: DB_SSL/DB_SSL_CA (TLS), TRUST_PROXY, migration cho DB mới (Initial, AuthAccounts, Review, Plan, ExamAttempts) với MIGRATION_TARGET + MIGRATION_APPROVED=deploy. Xem docs/deployment-readiness.md và docs/database/round11-migration-review.md.
