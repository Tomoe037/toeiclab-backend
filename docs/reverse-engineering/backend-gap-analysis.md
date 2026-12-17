# Ma trận khoảng cách

DONE xác nhận trong phạm vi hẹp của source. PARTIAL có đường chạy nhưng thiếu phần yêu cầu. BUG là xung đột có thể xác định từ contract khi nối trực tiếp, chưa phải lỗi quan sát được trên production. MISSING chưa có route. IMPROVE là gia cố. OUT_OF_SCOPE hoãn. S/M/L là độ phức tạp tương đối. P0 chặn tích hợp hoặc an toàn, P1 vòng học cốt lõi, P2 mở rộng, P3 hoãn. Ưu tiên này độc lập nhãn frontend. Mỗi EP liên kết method, DTO và test riêng tại [contract](api-contract.md).

Đường dẫn dưới src/personalized. V = personalized.controller.ts và vocabulary.repository.ts, A = vocabulary-analysis.service.ts và ../retrieval/retrieval.service.ts, S = sessions/session.service.ts và session.repository.ts trong cùng thư mục, C = contents/content.service.ts và content.repository.ts trong cùng thư mục. Với chức năng thiếu, file chỉ điểm tích hợp.

|FE / nhu cầu|Trạng thái, ưu tiên, độ khó|File và phụ thuộc|DB và API đề xuất|Rủi ro quyền và tiêu chí đạt|
|---|---|---|---|---|
|Chung • login/profile/preferences|MISSING P0 L|dev-user.guard.ts, chốt IdP|users/preferences, thay guard theo môi trường|Không tin header ID, token hết hạn 401, A không đọc B, production không dùng dev|
|Chung • hợp đồng lỗi và log|IMPROVE P0 M|../main.ts, adapter|Không DDL, requestId và error envelope bổ sung|Không log secret, FE đọc cả message[] cũ|
|FE01 EP-01 tổng quan|MISSING P1 M|S + V, cần progress|Aggregate từ sessions, review, attempts, GET overview|Chỉ số của owner, tài khoản mới có isEmpty và null|
|FE03 EP-02–03 tiêu chuẩn|MISSING P2 L|S, cần giáo trình|Track/lesson và unique user + lesson, GET/toggle|Không toggle bài lạ, replay không đảo hai lần|
|FE02 EP-04–07,09 CRUD|PARTIAL P0 M|V, vocabulary.dto.ts|Không đổi bảng, adapter ghép detail và map case|Lọc theo owner trước tổng hợp, bỏ field ngoài whitelist|
|FE02 EP-08,13 xóa|DONE P1 S|V, FK|Giữ nguyên|Xóa hợp lệ 204, FK 409, ngoài quyền 404|
|FE02 EP-10–11 thêm/import|BUG P0 M|V, vocabulary-excel.ts, adapter|Không DDL, chuyển single + multipart, hoãn vault|Không mất dòng, báo trùng và lỗi đúng số dòng, reject file quá giới hạn|
|FE02 EP-12 sửa từ|DONE P1 S|V, khóa set|Giữ PATCH hiện tại|Thiếu giữ nguyên, đổi tên trùng 409, tự sửa hợp lệ|
|FE02 EP-14 batch|MISSING P2 M|V, cần thống nhất MD/JSON|POST chung, transaction và progress|Một ID ngoài bộ thì rollback cả batch|
|FE02/03 EP-15–17 phân tích|DONE P1 M|A, V|Giữ mappings và reason, hoãn trường mới|Không có nguồn không gán Part, bảo toàn Excel|
|FE03 EP-18–21 phiên|PARTIAL P1 M|S, learning-plan.engine.ts|Giữ settings, nối attempt/progress khi có|Không vượt phút, không nhận reviewWordIds ngoài bộ, reload đúng|
|FE03/04 EP-22,24,26 sinh/đọc|PARTIAL P1 M|C, content-llm.provider.ts, A|Dùng lại contents, cần test provider thật|Sai coverage không ghi, request đồng thời trả cùng ID|
|FE03 EP-23 polling|MISSING P2 L|C, cần quyết định async|Chỉ thêm jobs khi cần, trước mắt nhận 200|Job không mất sau restart, ngoài quyền 404|
|FE04 EP-25 sinh từng loại|MISSING P2 M|C, cần chính sách regenerate|Ưu tiên lọc EP-24, nếu thiếu mới sinh theo loại|Không nhân đôi hoặc thay bài đang làm|
|FE04 EP-27–29 media|MISSING P1 L|C, content-response.ts, TTS, storage|Dùng generated_media, POST audio/video, GET media|File private, timing đúng, provider lỗi không xuất file, cache qua restart|
|FE04 EP-30–31 nghe/nhại|MISSING P1 M|S + C, ID line ổn định|PATCH vào settings dưới lock|ID lạ bị từ chối, replay không hoàn thành hai lần|
|FE04 EP-32–33 practice|MISSING P1 L|C + A, bộ câu hợp pháp|generated_questions, practice và đọc câu|Không lộ key, Part đúng, giữ nguyên nhóm tài liệu|
|FE04 EP-34–37 attempt|MISSING P1 L|S + C, snapshot câu|practice_attempts, lưu nháp, nộp, kết quả|Chặn sửa sau nộp, từ chối câu ngoài lượt, server tính điểm một lần|
|FE04/05 EP-38 flashcard|MISSING P1 M|V, chốt grade|Upsert vocabulary_progress, PATCH|Không cho cộng đôi khi retry|
|FE05 EP-39–41 ôn|PARTIAL P1 L|S đọc due, chưa có ba nhóm route|review_schedules + review_sessions/items, queue và complete|Owner xuyên từ, due qua nửa đêm và nộp lặp đúng|
|FE05 EP-42–43 analytics|MISSING P1 M|V + S, cần sự kiện đã chấm|GET aggregate trước, study_events sau|Không trộn user, không có mẫu trả null|
|Ngoài EP • đề full, dictation nâng cao, Speaking/Writing, game|OUT_OF_SCOPE P3 L|C là điểm nối, cần quyền nội dung và rubric|Chưa thêm bảng/API|Chỉ mở sau duyệt bản quyền, retention và tiêu chí đánh giá|
