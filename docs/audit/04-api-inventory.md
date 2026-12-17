# Inventory • route runtime, DTO tĩnh

Không có Swagger runtime. A = AppModule src/app.controller.ts. V, L, C thuộc PersonalizedModule dưới src/personalized, lần lượt personalized.controller.ts, sessions/session.controller.ts, contents/content.controller.ts. Sau dấu chấm là handler và dòng. Mỗi dòng dùng quy tắc chung bên dưới. EP theo FE. H = HISTORICAL_ONLY cho luồng HTTP theo mốc do chủ dự án cung cấp, không có log chi tiết từng route. Hậu tố Excel, Analysis, Plan, LLM là unit test thành phần, 401 là GET kiểm tra guard hiện tại. REUSE_AS_IS ở cấp nghiệp vụ local, chưa chứng minh FE binding thật.

|EP|Method và full path|Handler|Body hoặc query|HTTP và response|Owner + DB|Binding|Test|
|---|---|---|---|---|---|---|---|
|—|GET /|A.getHello:9|—|200:text_Hello_World!|public|REUSE_AS_IS|e2e|
|—|GET /health|A.getHealth:13|—|200:{status:ok}|public|REUSE_AS_IS|HTTP|
|04|GET /api/personalized/sets|V.listSets:47|—|200:Set[]↓id|S|CONTRACT_MISMATCH|H+401|
|05|POST /api/personalized/sets|V.createSet:52|CreateVocabularySetDto|201:Set,400|S|EXTEND_EXISTING|H|
|06|GET /api/personalized/sets/:id|V.getSet:60|—|200:Set|S|CONTRACT_MISMATCH|H+401|
|07|PATCH /api/personalized/sets/:id|V.updateSet:65|UpdateVocabularySetDto|200:Set,400|S|EXTEND_EXISTING|H|
|08|DELETE /api/personalized/sets/:id|V.deleteSet:75|—|204:void,409|SW|REUSE_AS_IS|H|
|09|GET /api/personalized/sets/:id/words|V.listWords:80|—|200:Word[]↑id|SW|CONTRACT_MISMATCH|H+401|
|10|POST /api/personalized/sets/:id/words|V.addWord:85|CreateVocabularyWordDto|201:Word,400,409|SW|CONTRACT_MISMATCH|H|
|11|POST /api/personalized/sets/:id/import|V.importExcel:100|file|200:Report,400,413|SW|CONTRACT_MISMATCH|H+Excel|
|15|POST /api/personalized/sets/:id/analyze|V.analyzeSet:110|—|200:Analysis,400|SWM|REUSE_AS_IS|H+Analysis|
|16|GET /api/personalized/sets/:id/analysis|V.getSetAnalysis:115|—|200:Analysis/null|SWM|REUSE_AS_IS|H+Analysis+401|
|17|POST /api/personalized/words/:id/enrich|V.enrichWord:126|—|200:Suggestion|SW|REUSE_AS_IS|H+Analysis|
|12|PATCH /api/personalized/words/:id|V.updateWord:131|UpdateVocabularyWordDto|200:Word,400,409|SW|EXTEND_EXISTING|H|
|13|DELETE /api/personalized/words/:id|V.deleteWord:141|—|204:void,409|SW|REUSE_AS_IS|H|
|18|POST /api/personalized/sessions|L.create:32|CreateSessionDto|201:Session,400|SWMLTR|EXTEND_EXISTING|H+Plan|
|19|GET /api/personalized/sessions|L.list:37|—|200:Session[]↓lastStudiedAt|SL|REUSE_AS_IS|H+401|
|20|GET /api/personalized/sessions/:id|L.detail:42|—|200:Detail|SLTWC|EXTEND_EXISTING|H+401|
|21|PATCH /api/personalized/sessions/:id|L.update:47|UpdateSessionDto|200:Session,400|SL|REUSE_AS_IS|H|
|22|POST /api/personalized/sessions/:id/generate|C.generate:24|—|200:{job,contents},502|SLTWC|PENDING_CONFIRMATION|H+LLM|
|24|GET /api/personalized/sessions/:id/contents|C.list:29|?activityType|200:Content[]↑id,400|SLC|REUSE_AS_IS|H+401|
|26|GET /api/personalized/contents/:id|C.get:47|—|200:Content|SLC|EXTEND_EXISTING|H+401|

## Quy tắc từng cột

- public không guard, không truy vấn DB trong handler. Còn lại DevUserGuard, thiếu danh tính 401. S vocabulary_sets theo user, W vocabulary_words qua S, M vocabulary_part_mappings qua W, L learning_sessions cùng chủ S, T learning_session_words, R vocabulary_progress và review_schedules qua W, C generated_contents qua L và S. Kể cả kiểm quyền bản ghi con. :id duy nhất theo tài nguyên ngay trước, BIGINT unsigned dạng chuỗi. Sai ID hoặc ngoài quyền 404. Không nhận user_id. Lỗi mặc định Nest {statusCode,message,error?}, message string hoặc mảng, lỗi nội bộ 500. Không đảm bảo requestId, code, fieldErrors. Không phân trang. Chỉ EP24 lọc activityType=reading hoặc listening, ánh xạ reading/dialogue. ↑ tăng, ↓ giảm. Dấu — không cần body/query.
- Set {id,user_id,title,topic,source,created_at}. Create {title,topic?}, Update partial, source tự đặt manual. Word {id,set_id,word,meaning,ipa,word_type,example,lexical_details,analysis_status,created_at} tùy projection. Create {word,meaning?,ipa?,word_type?,example?}, Update partial. Trim, title/word 1–200, topic 120, ipa 200, word_type 80, meaning/example 65535 byte. Whitelist, bỏ qua trường thiếu, null chỉ cột nullable. POST từng từ, 409 trùng theo bộ. DELETE 409 còn từ hoặc FK. Import multipart file .xlsx tối đa 3.000.000 byte, một file không field khác, Report {imported_count,duplicate_count,invalid_count,issues[{row,code,reason}]}. Xem vocabulary.dto.ts:18–119 và vocabulary.service.ts:71–105,144–177.
- Analysis {setId,status,mainTopic,recommendedParts,partBuckets,knowledgeFocus,summary,isStale,isDemoProposal,analyzedAt}, null khi chưa phân tích. POST bộ rỗng 400. Suggestion {wordId,status,supported,message?,phonetic?,meaning?,partOfSpeech?,example?,exampleTranslation?,topic?}. Xem vocabulary-analysis.service.ts:26–50.
- CreateSessionDto {setId,title?,config,proposal,reviewWordIds?}, nested DTO sessions/session.dto.ts:86–243, mode và set khớp, review thuộc bộ. Update {title?,currentActivityType?,status?,activityUpdate?:{type,status}}. Session gồm id,setId,title,status,priorityParts,currentActivityType,startedAt,lastStudiedAt và cấu hình theo session.service.ts. Detail {session,set,plan,words,activities,contents,attempts,job,listeningProgress,shadowingProgress}, ba placeholder ở dòng 203–206. Sort list ở dòng 125–129.
- Content {id,setId,sessionId,activityType,title,passage?,translation?,transcriptLines?,hasVerifiedTimestamps?,questions,media,references,coverageWords,createdAt,…}. Generation không body, trả 200 job completed, thiếu provider cũng 502. Xem [giới hạn replay](03-ai-rag-personalization-audit.md).

## Đối chiếu FE

Handoff ../toeic-frontend/docs/reverse-engineering/api-requirements.md:7–11,17–25,31–37 mới là đề xuất. So với [contract trước](../reverse-engineering/api-contract.md), FE muốn principal thật, 422 nghiệp vụ, cursor/limit thay page hoặc array, key khi tạo và submissionId bắt buộc. EP04/09 muốn items và nextCursor. EP05 chỉ title chạy được, thiếu wordCount. EP06 cần ghép detail. EP07/12 map field. EP10 có ba dạng single word BE, inputs[] FE cũ, term+meaning+sourceContentId/legacyWordId FE mới. BE trùng word trả 409, FE mới muốn replay cùng cặp và giữ khác nghĩa. EP11 JSON/vault khác multipart. EP18 cần kiểm tra proposal và key. EP20 thiếu progress. EP22 giữ 200 không polling, EP23 chỉ khi duyệt job bền vững. EP26 transcriptLines.text/translation khác transcript.en/vi và FE types/index.ts:266 startSec khác startMs. Không tạo API song song để đổi tên trường.

## Ngoài runtime

26 operation theo [đề xuất trước](../reverse-engineering/openapi-proposal.json), không phải số API cam kết MVP. NEW_REQUIRED nếu thực hiện luồng tương ứng. EP14 chọn POST trong JSON trước đây, Markdown có DELETE batch và PATCH bulk-mastery. EP32 alias POST /toeic-practice chờ duyệt. EP33/35/40 có nhiều path. EP32 mode smart/custom ở handoff khác mode study/test và strategy của FE cũ. EP35–36 cần revision, server chấm, EP41 dùng grade/answer thay vì tin correct. OpenAPI cũ chưa biểu diễn các thay đổi này.

|EP|Route đề xuất|Đánh giá|
|---|---|---|
|1|GET /api/personalized/overview|NEW_REQUIRED|
|2|GET /api/personalized/standard-tracks|PENDING_CONFIRMATION|
|3|POST /api/personalized/standard-tracks/lessons/:lessonId/toggle|PENDING_CONFIRMATION|
|14|POST /api/personalized/sets/:id/words/batch|PENDING_CONFIRMATION|
|23|GET /api/personalized/jobs/:id|PENDING_CONFIRMATION|
|25|POST /api/personalized/sessions/:id/contents|PENDING_CONFIRMATION|
|27|POST /api/personalized/contents/:id/audio|NEW_REQUIRED|
|28|POST /api/personalized/contents/:id/video|PENDING_CONFIRMATION|
|29|GET /api/personalized/contents/:id/media|NEW_REQUIRED|
|30|PATCH /api/personalized/sessions/:id/listening-progress|NEW_REQUIRED|
|31|PATCH /api/personalized/sessions/:id/shadowing-progress|NEW_REQUIRED|
|32|POST /api/personalized/sessions/:id/practice|NEW_REQUIRED|
|33|GET /api/personalized/sessions/:id/questions|NEW_REQUIRED|
|34|POST /api/personalized/attempts|NEW_REQUIRED|
|35|GET /api/personalized/attempts/:id|NEW_REQUIRED|
|36|POST /api/personalized/attempts/:id/submit|NEW_REQUIRED|
|37|GET /api/personalized/attempts/:id/results|NEW_REQUIRED|
|38|PATCH /api/personalized/words/:id/progress|NEW_REQUIRED|
|39|GET /api/personalized/reviews/due|NEW_REQUIRED|
|40|POST /api/personalized/reviews/sessions|NEW_REQUIRED|
|41|POST /api/personalized/reviews/:id/complete|NEW_REQUIRED|
|42|GET /api/personalized/progress|NEW_REQUIRED|
|43|GET /api/personalized/sets/:id/progress|NEW_REQUIRED|
|33|GET /api/personalized/questions/:id|NEW_REQUIRED|
|35|PATCH /api/personalized/attempts/:id/progress|NEW_REQUIRED|
|40|GET /api/personalized/reviews/sessions/:id|NEW_REQUIRED|
