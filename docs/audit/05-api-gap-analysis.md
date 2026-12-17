# Khoảng cách và điều kiện bàn giao

Nguồn P = PROJECT_REQUIREMENT, F = FRONTEND_REQUIREMENT (../toeic-frontend/docs/reverse-engineering/api-requirements.md và frontend-gap-analysis.md:8–20), O = OBSERVED_REFERENCE, I = INFERRED, U = UNKNOWN. Quan sát công khai từ [lần nghiên cứu trước](../reverse-engineering/business-rules.md) tại [trang chủ](https://dautoeic.com/), [nghe](https://dauenglish.com/listen), [đọc](https://dauenglish.com/read), [thi](https://dauenglish.com/mock-test) và reference-sitemap.md của FE. Không có trace API riêng, không suy ra DB hay thuật toán website. Không mặc định tính năng quan sát được thuộc MVP.

Mỗi dòng nối với [inventory](04-api-inventory.md) và [ma trận file cũ](../reverse-engineering/backend-gap-analysis.md) bằng EP. R = RUNTIME_VERIFIED, T = TEST_VERIFIED, S = STATIC_VERIFIED, H = HISTORICAL_ONLY, U = UNVERIFIED. Công sức tính giờ kỹ sư, có phần chồng lặp. **PROPOSAL — REQUIRES APPROVAL** áp dụng cho mọi delta DB. Không có thay đổi nào được duyệt trong audit.

|Gap · FE · nguồn|Trạng thái, phần dùng lại|Thiếu, tác động API và DB|Phụ thuộc FE, rủi ro và nghiệm thu|Ưu tiên · giờ|
|---|---|---|---|---|
|G01 SYNC P/F|PARTIAL R DevUserGuard, owner queries|Principal production, hồ sơ và preferences, chưa có user mapping|Chốt IdP, cookie/Bearer. A không đọc B, hết hạn 401, không public guard dev|P0 12–28|
|G02 AI EP22 P|BUG T ContentService ép 0 lên 1|Chốt count, giữ EP22, không DDL|Wizard cho phép 0. Không sinh thừa, cả hai 0 xử lý rõ|P0 2–4|
|G03 WORD EP04–13 F|PARTIAL S CRUD và Excel|Adapter DTO, wordCount, cursor, nguồn và identity từ. Chưa đổi uniqueness|Chốt khác nghĩa, không mất từ, lỗi theo dòng và không cộng đôi khi retry|P0 4–8 adapter, 8–16 semantics|
|G04 AI EP22 P|UNVERIFIED H provider thật, T mock|Quota, đo token, smoke thật, không DDL|Duyệt phí và tập từ, kiểm chứng mỗi bài đạt ngưỡng, lỗi 502 không ghi|P1 3–6|
|G05 AI EP15–17 P|DONE T retrieval 1–7 giới hạn 8 mục|Giữ mapping, tăng corpus đã duyệt, chưa thêm referenceIds|Không ép Part, nguồn đúng, không ngụy tạo citation|P2 4–12 mở rộng|
|G06 PLAN EP18–21 P/F|PARTIAL T phiên cá nhân smart/custom|Thiếu lịch sử chấm và kế hoạch dài hạn, cần thống kê theo Part|Chốt ngưỡng, cold start không suy yếu, tổng phút hợp lệ|P1 8–20 sau STAT|
|G07 LIST/SPEAK EP26–29 P/F|MISSING S có dialogue và generated_media|TTS, mapping speaker, subtitle, quyền file, cache, EP27/29, MP4 EP28 tùy player|Chốt giây/ms và phát audio, hai speaker, timing đo thật, restart, retry, lỗi không tạo file công khai|P1 12–22 audio, thêm 8–16 MP4|
|G08 LIST EP30–31 F/O|MISSING S có settings và line IDs|PATCH progress, lưu settings trước, dictation cần đối chiếu câu riêng|FE xác định mode và quy tắc chấm. Reload đúng line, không nhận content ngoài phiên|P1 6–12, chưa tính dictation|
|G09 PART EP32–33 P/F/O|MISSING S có passage, retrieval, generated_questions|Sinh/đọc nhóm câu Part 1–7, metadata nhiều document và media|Chốt mode/strategy, nội dung được phép, Part 7 giữ nhóm 1–3 tài liệu, test mode không lộ đáp án|P1 20–40|
|G10 TEST/SYNC EP34–37 F/O|MISSING S practice_attempts|Lượt thi, deadline server, revision, snapshot, chấm, lịch sử/kết quả. Exam catalog độc lập chưa có|Chốt mapping exam, reload giữ timer, 409 revision cũ, submit một lần, không tự quy đổi 990|P1 18–36|
|G11 REV EP38–41 F|PARTIAL S đọc due|Chưa ghi flashcard/quiz, review sessions và lịch chung canonicalWordId|FE có hai lịch khác nhau. Cùng từ chỉ tiến một lần, retry cùng kết quả, D1–14 theo tz, quiz chấm server|P1 16–32|
|G12 DASH/STAT EP01/42/43 F|MISSING S dùng session và progress|Aggregate lịch sử, streak, độ chính xác, kỹ năng yếu, sự kiện học|Chốt timezone và ngưỡng mẫu. 0/0 null, 0/5 0, due khớp EP39|P1 10–20|
|G13 PLAN EP02–03 F|MISSING S có UI standard|Giáo trình, track/lesson và completion tách khỏi session|Cần bản quyền, replay không đảo kết quả hai lần|P2 12–24|
|G14 EP14/23/25 F/I|IMPROVE S có CRUD và generate sync|Batch, job persistence, sinh riêng chỉ sau chốt. Không có jobs hiện tại|Chốt polling, không gọi EP23 khi 200 completed, không nhân phí|P2 12–30|
|G15 SPEAK/WRITE/EXTRA O/U|OUT_OF_SCOPE S FE có demo mic, nháp và game|Chưa cần API, DDL hoặc chấm AI|Rubric, retention, quyền nội dung và thưởng chưa xác định. Không báo điểm thật|P3 chưa ước lượng|
|G16 toàn bộ P/I|IMPROVE R app và Jest|Thiếu E2E nghiệp vụ DB riêng, correlation ID, error format, không DDL production|FE chốt lỗi và fixture. Hai owner, race, rollback, không log bí mật|P0 6–14|

Các tình huống chưa đủ chứng cứ gồm chuẩn chấm dictation, streak, scoring đề độc lập, ngưỡng yếu, công thức điều chỉnh sau D14 thực tế, câu trả lời tương đương và chi phí vận hành. FE đề xuất forgot reset, uncertain hẹn hôm sau, mastered tiến mốc, sau D14 duy trì 30 ngày. Đây chưa phải implementation backend.
