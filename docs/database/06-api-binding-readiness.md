# Bàn giao FE • 20 route không cần DDL

R = READY_FOR_LOCAL_BINDING (10), A = ADAPTER_REQUIRED (10). Phân loại cho luồng hiện có, không cam kết triển khai toàn bộ DTO mong muốn. FE audit tại ../toeic-frontend/docs/audit/frontend-api-contract-audit.md:56–69 ghi 47 cặp method/path, 20 khớp, 27 chưa thấy. Khác 26 operation trong OpenAPI đề xuất vì FE đếm thêm alias EP32. Chưa thấy HTTP adapter theo audit này. Không dùng OpenAPI đề xuất làm bằng chứng runtime.

[Danh mục chi tiết](../audit/04-api-inventory.md) cung cấp body, response, ownership và handler cho từng EP. Khi chạy dev cũ cần NODE_ENV development, DEV_USER_ID hợp lệ và loopback. Với AUTH_MODE=session cần cookie và CSRF theo mục Auth. Thiếu danh tính 401, ngoài quyền 404, ID chuỗi, không gửi user_id. S sets, W words, M mappings, L sessions, T session words, R trong cột DB là progress và schedules, C contents. H = HTTP lịch sử, hậu tố 401 là GET đã kiểm tra guard, các tên còn lại là unit thành phần, FIX = BE04-FIX-01 đã kiểm thử mock. Không chạy HTTP trong BE-DB-01.

|EP|Method + path|Request → HTTP và DTO|DB|Nối|Điều kiện|Test cũ|
|---|---|---|---|---|---|---|
|04|GET /api/personalized/sets|— → 200:Set[]↓id|S|A|Map Set[] sang UI, chưa cursor, wordCount hoặc stats.|H+401|
|05|POST /api/personalized/sets|CreateVocabularySetDto → 201:Set,400|S|A|Chỉ title, topic tùy chọn, bỏ source/description. Map created_at.|H|
|06|GET /api/personalized/sets/:id|— → 200:Set|S|A|Ghép set với EP09 + EP16.|H+401|
|07|PATCH /api/personalized/sets/:id|UpdateVocabularySetDto → 200:Set,400|S|A|Chỉ title/topic, bỏ trường vắng, null để xóa topic.|H|
|08|DELETE /api/personalized/sets/:id|— → 204:void,409|SW|R|204 không parse, 409 nếu còn từ hoặc FK.|H|
|09|GET /api/personalized/sets/:id/words|— → 200:Word[]↑id|SW|A|word→term, word_type→partOfSpeech, ipa→phonetic. Chưa phân trang.|H+401|
|10|POST /api/personalized/sets/:id/words|CreateVocabularyWordDto → 201:Word,400,409|SW|A|Một Word mỗi lần, 409 khi trùng. Chưa có inputs[], nghĩa riêng và sourceContentId.|H|
|11|POST /api/personalized/sets/:id/import|file → 200:Report,400,413|SW|A|multipart file .xlsx ≤3.000.000 byte. Map số đếm và issues. Không gửi legacyRefs.|H+Excel|
|15|POST /api/personalized/sets/:id/analyze|— → 200:Analysis,400|SWM|R|POST không body, bộ trống 400.|H+Analysis|
|16|GET /api/personalized/sets/:id/analysis|— → 200:Analysis/null|SWM|R|JSON null khác analyzed rỗng kể cả analyzedAt rỗng.|H+Analysis+401|
|17|POST /api/personalized/words/:id/enrich|— → 200:Suggestion|SW|R|unsupported hợp lệ. Muốn lưu gợi ý gọi EP12.|H+Analysis|
|12|PATCH /api/personalized/words/:id|UpdateVocabularyWordDto → 200:Word,400,409|SW|A|Map ngược tên field, PATCH partial, 409 khi trùng.|H|
|13|DELETE /api/personalized/words/:id|— → 204:void,409|SW|R|204 không parse, 409 nếu FK.|H|
|18|POST /api/personalized/sessions|CreateSessionDto → 201:Session,400|SWMLTR|A|Gửi config, proposal cùng mode/setId và reviewWordIds thuộc bộ. Server tính lại.|H+Plan|
|19|GET /api/personalized/sessions|— → 200:Session[]↓lastStudiedAt|SL|R|Array theo lastStudiedAt giảm dần.|H+401|
|20|GET /api/personalized/sessions/:id|— → 200:Detail|SLTWC|A|Chưa có attempts/progress thật, không tính KPI từ placeholder.|H+401|
|21|PATCH /api/personalized/sessions/:id|UpdateSessionDto → 200:Session,400|SL|R|Chỉ gửi title, currentActivityType, status hoặc activityUpdate theo DTO.|H|
|22|POST /api/personalized/sessions/:id/generate|— → 200:{job,contents},502|SLTWC|R|Nối được HTTP đồng bộ 200, không polling. Cần cấu hình provider nếu thiếu bài. 0/0 trả 400, lỗi upstream 502.|H+LLM+FIX|
|24|GET /api/personalized/sessions/:id/contents|?activityType → 200:Content[]↑id,400|SLC|R|activityType tùy chọn reading/listening. Mảng có thể rỗng.|H+401|
|26|GET /api/personalized/contents/:id|— → 200:Content|SLC|R|Hiển thị passage/transcriptLines, chưa có media hay mốc verified.|H+401|

## Handoff cho Frontend Codex

1. Tạo adapter HTTP opt-in ở repo FE sau duyệt. Dùng proxy cùng origin chỉ local, không expose DevUserGuard. Nối EP04–13 theo bảng, giữ ID string, giữ lexical_details, không parse 204 hoặc fallback mock khi lỗi.
2. EP15–21 tiếp theo. Không tự gán Part khi thiếu căn cứ. Các ca EP22/24/26 có thể dựng fixture theo DTO nhưng phải phân biệt với kiểm thử thật. DB hiện không có phiên/học liệu. Không tự kích hoạt LLM từ màn đọc.
3. CONTRACT_DECISION_REQUIRED cho replay theo từ/nghĩa, canonicalWordId, cursor, 422, submissionId, revision, transcript ms/sec, polling và alias. Giữ 400 validation hiện tại. EP10/11 chỉ hỗ trợ nhập tay đơn và file gốc.
4. NOT_IMPLEMENTED cho EP01–03,14,23,25,27–43 ngoài luồng đã nêu. EP27/29 không bắt buộc đổi schema. DATABASE_CHANGE_REQUIRED cho identity bền vững, review xuyên bộ, autosave đa thiết bị và mock exam theo [thiết kế đích](04-schema-gap-analysis.md). Không dùng correctIndex/explanation trước nộp.

## BE-AUTH-01B • HTTP đã kiểm thử bằng repository giả lập

Theo [thiết kế phiên](04-schema-gap-analysis.md) và [DTO chỉ kiểu](../../src/auth/auth.contract.d.ts). Base /api/auth, giữ /api/personalized. [DTO validation](../../src/auth/auth.dto.ts). Chưa có bảng Auth trên DB hiện hành. Chỉ bật AUTH_MODE=session trên môi trường có schema đã duyệt. Dùng AUTH_ORIGIN đúng origin HTTPS gồm cổng, không slash cuối. AUTH_CSRF_SECRET ngẫu nhiên từ secret manager (ít nhất 32 byte entropy, mã hóa base64, runtime kiểm tra độ dài chuỗi tối thiểu 32). Thiếu cấu hình session trả 503 khi gọi login/register. Local dev cũ không có phiên vẫn chạy như trước. Không gửi cookie dev giả.

- JSON email hợp lệ ≤254 ký tự, trim và lowercase. Password 15–128 ký tự, giữ nguyên khoảng trắng. displayName nếu gửi phải là chuỗi trim còn 1–100 ký tự. Field ngoài DTO bị từ chối. CurrentUserDto có id string, email string, displayName string hoặc null và role USER hoặc ADMIN. Register luôn USER, không tự login.
- Mọi POST Auth phải có Origin trùng AUTH_ORIGIN. Cookie __Host-toeiclab, HttpOnly, Secure, SameSite=Lax, Path=/, không Domain. Login thay phiên trước. Không đọc cookie bằng JS. GET me sau reload lấy lại csrfToken. Gửi X-CSRF-Token cho logout và mọi POST/PATCH/DELETE personalized, kể cả Excel. Proxy HTTPS cùng origin chuyển tiếp Origin, Cookie, Set-Cookie và X-CSRF-Token. Không mở CORS wildcard. Nếu tách origin cần phê duyệt allowlist và credentials trước.
- Lỗi Nest {statusCode,message,error?}, message string hoặc mảng. 400 validation, 401 login sai/tài khoản khóa/phiên hết hạn, 403 sai Origin/CSRF/role, 409 email trùng, 429 giới hạn, 503 cấu hình hoặc DB chưa sẵn sàng. Giới hạn mỗi action trong cửa sổ 60 giây theo IP 20 (me 120), email 8. Tránh retry tự động. Đây là giới hạn từng process, proxy dùng chung IP cần xử lý trước rollout.

|Method và URL|Body|Kết quả|
|---|---|---|
|POST /api/auth/register|{email,password,displayName?}|201 CurrentUserDto {id,email,displayName,role}, sau đó login. 400 validation, 409 xung đột|
|POST /api/auth/login|{email,password}|200 {user,csrfToken} + Set-Cookie, 401 thông tin không hợp lệ, 429 giới hạn|
|GET /api/auth/me|không|200 {user,csrfToken}, 401 chưa có phiên|
|POST /api/auth/logout|không, kèm CSRF|204 xóa cookie và thu hồi, không parse JSON|

FE dùng proxy cùng origin, credentials include, giữ csrfToken trong bộ nhớ và gửi header cho mutation. Khi 401 bỏ state riêng và về đăng nhập, không retry ghi tự động. Khi 403 báo thiếu quyền, 404 không tải lại mock. Không gửi role/user_id, không tin role ở client.

## Checklist binding ngay

1. EP04 → EP06 + EP09 + EP16 theo setId chuỗi. Lỗi 404 khác empty. Không suy cursor, stats.
2. EP05/07 {title,topic?} hoặc PATCH một phần, EP10/12 {word,meaning?,ipa?,word_type?,example?}. Trim, title/word 1–200, topic ≤120, ipa ≤200, word_type ≤80. PATCH null chỉ trường nullable. EP08/13 xóa.
3. EP11 FormData.append('file', file), browser tự đặt boundary. Map imported_count, duplicate_count, invalid_count, issues[]. EP15–17 không body, refresh analysis trước tạo phiên.
4. EP18 {setId,title?,config,proposal,reviewWordIds?} theo [DTO](../../src/personalized/sessions/session.dto.ts). EP19/20 đọc, EP21 {title?,currentActivityType?,status?,activityUpdate?}. EP22 không body, chỉ gọi khi người học yêu cầu, nhận {job,contents}. EP24/26 đọc transcriptLines, references, coverageWords. Không tạo timestamp hoặc polling giả.
5. Cấu trúc chi tiết theo từng dòng ở [inventory](../audit/04-api-inventory.md) và [wire format](../reverse-engineering/api-contract.md). Lỗi Nest message string hoặc array, 400 validation, 409 trùng/FK, 413 upload, 502 provider. Tên API Auth trên là đề xuất riêng.
