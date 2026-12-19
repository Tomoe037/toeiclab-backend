# BE-REVIEW-02 · EP-38 đến EP-43 trên trial

Base /api/personalized. Cookie phiên, Origin và X-CSRF-Token khi ghi. ID chuỗi số dương BIGINT. Không gửi userId, số ngày, mastery hoặc thời gian chấm. Xem [OpenAPI](openapi-proposal.json), [fixed-v1](review-algorithm.md) và [Review1797659600000](review-database-gap.md).

| API | Dữ liệu |
|---|---|
| PATCH /words/:id/progress | ID từ. Gửi {submissionId,rating,expectedRevision}. 200 trả Outcome |
| GET /reviews/due | Queue đã đến hạn, lọc setId, topic, part 1–7, mastery số 0–100 theo cột cũ, dueStatus overdue hoặc due_today. items gồm wordId,setId,word,meaning,revision,stage,nextReviewAt. summary gồm dueNow và overdue trước phân trang |
| POST /reviews/sessions | {submissionId,mode,title?,wordIds} với 1–100 ID riêng biệt đến hạn. 201 trả phiên |
| GET /reviews/sessions/:id | ID phiên ôn. {id,title,mode,status,items,outcomes}. items có wordId,word,meaning,revision. in_progress có outcomes null |
| POST /reviews/:id/complete | ID phiên ôn. {submissionId,items:[{wordId,rating,expectedRevision}]}. Đúng toàn bộ snapshot, 200 {id,status:completed,outcomes}. Chỉ đóng phiên ôn đó |
| GET /progress | wordId tùy chọn. items gồm eventId và outcome theo thời gian giảm |
| GET /sets/:id/progress | ID bộ. items gồm wordId,revision,correct,incorrect,stage,nextReviewAt. summary gồm totalWords,reviewedWords,dueNow |

Outcome gồm wordId,revision,rating,stage,anchorDay,lastReviewedAt,nextReviewAt,correct,incorrect,version. anchorDay là ngày gốc dạng số ngày từ epoch. UTC ISO, mốc 30 là duy trì. Ba API danh sách có limit 1–100 mặc định 20, cursor offset số nguyên không âm, nextCursor chuỗi hoặc null. Sau mutation tải lại từ đầu vì offset có thể thay đổi. tz chỉ Asia/Ho_Chi_Minh. Không coi số từ đã ôn là số từ đã thuộc.

Ví dụ EP-38 {"submissionId":"card-123","rating":"GOOD","expectedRevision":0}. Rating AGAIN, HARD, GOOD, EASY. Lấy revision ban đầu 0 từ tiến độ bộ. EP-38 và EP-41 cùng transaction nghiệp vụ, chỉ chọn một cho một kết quả. mode flashcard hoặc quiz hiện cùng ghi tự đánh giá. Không dùng làm điểm quiz chính thức. EP-32–37 và chấm đáp án tự động chưa triển khai.

Khóa submissionId 1–128 ký tự chữ số ASCII hoặc _ . : - theo chủ, riêng cho mỗi thao tác. Gửi lại cùng payload nhận snapshot cũ, dùng GET để đọc hiện tại. Lỗi Nest {statusCode,message,error?}. 400 sai DTO, 401 thiếu phiên, 403 CSRF, 404 ngoài quyền, 409 khác payload cùng khóa, lệch revision, chưa tới hạn hoặc phiên đã đóng. Khi xung đột đọc lại, không tự chấm lại.

BE03 chọn các từ pending đến hạn trong bộ, tránh trùng target. BE04 dùng vai trò review đã lưu trong learning_session_words. Không chấm điểm từ hoạt động sinh hoặc phát học liệu. EP-01 giữ null khi thiếu lịch. Không tạo XP, streak, thời lượng.
