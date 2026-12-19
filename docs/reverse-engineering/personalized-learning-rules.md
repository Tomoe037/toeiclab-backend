# BE-PERSONALIZED-01 · Smart theo quy tắc

POST /api/personalized/sessions giữ body setId, config, proposal, reviewWordIds tùy chọn như EP-18. Một bộ mỗi phiên. Kiểm tra chủ và tính lại bằng LearningPlanEngine. Custom giữ lựa chọn thủ công. Smart dùng dữ liệu sau trong transaction tạo phiên.

- Chỉ đọc onboarding đã hoàn tất. Lấy ngân sách nhỏ hơn giữa dailyMinutes phiên và hồ sơ. Dùng mục tiêu LR kể cả phần LR của 4 kỹ năng. Không dùng điểm SW để thay mục tiêu LR. Beginner dùng Foundation. Khi chưa có hồ sơ hoặc chưa rõ trình độ, giữ config phiên. Không quy đổi điểm, dự báo điểm hoặc suy luận từ streak.
- Nếu bật includeReviewFromPreviousSessions, Smart lấy lịch pending tới hạn UTC của bộ thay cho danh sách do client đề xuất. Quá hạn theo ngày Việt Nam trước, tiếp đến ít nhất hai AGAIN/HARD trong ba revision gần nhất, rồi hạn tăng và ID. Không ghi lịch. Cờ usedHistory của BE03 vẫn chỉ nói về đánh giá theo Part, chưa bật 60/30/10.
- Giả định MVP một vị trí từ mỗi phút dự kiến để giới hạn tổng từ, không đo thời lượng thực tế. Trừ số từ ôn trước, lấy tối đa maxNewWords ở phần còn lại, ưu tiên từ chưa có revision rồi đối chiếu Part từ BE02. Có thể dùng từ đã học để luyện thêm, không gắn NEW_VOCABULARY cho chúng. Khi toàn bộ ngân sách dành cho ôn, targetWordIds có thể rỗng. Bộ trống bị từ chối.
- selectedActivities của phiên ưu tiên hơn preferredActivities của hồ sơ. Bỏ hoạt động thiếu đầu vào, ưu tiên review và có flashcard dự phòng. Engine giữ giới hạn thời lượng và nhóm câu hỏi. Khi enforcement bật, giới hạn passageCount và dialogCount theo quota còn lại, loại Shadowing nếu hết TTS. Không giữ quota trước khi thực sự sinh. BE04 đọc config đã lưu, cả hai count bằng 0 thì generate trả 400. BE05 vẫn kiểm tra quyền học liệu. Không gọi provider khi lập kế hoạch.

Response 201 thêm recommendation trong phiên mới Smart. words gồm wordId chuỗi và codes DUE_REVIEW hoặc OVERDUE_REVIEW, FREQUENTLY_FORGOTTEN, NEW_VOCABULARY khi đủ bằng chứng. codes cấp phiên có USER_PREFERENCE cho lựa chọn đưa vào cấu hình và DAILY_TIME_BUDGET khi thu hẹp theo hồ sơ hoặc giới hạn ôn. plan là gói tại lúc tạo. examTrack, currentScore, proficiency, studyFrequency, examDate, preferredTopics là ngữ cảnh tùy chọn. Chưa dùng ngày thi, tần suất hay điểm hiện tại để tự điều chỉnh độ khó. Không có thuật toán AI mới.

## ROUND 04 · Context và đánh giá
BE02 tìm từ/cụm theo biên từ chuẩn hóa và collocation biên tập, ưu tiên chủ đề rồi Part kế hoạch, tối đa ba nguồn. Không dùng embedding, không suy ra tần suất thi. Không khớp vẫn cho sinh với references rỗng. Chỉ lưu nguồn đã gửi và có bằng chứng trong tiếng Anh. BE03 cung cấp config và snapshot recommendation. Dữ liệu khai báo gồm track, proficiency, chủ đề, mục tiêu và thời gian. Ưu tiên từ ôn dựa trên lịch và đánh giá đã lưu, không gửi lịch sử thô hay ID. Không quy đổi CEFR.
CONTENT_PROVIDER=mock bật mẫu kiểm thử, mặc định openai cần OPENAI_MODEL và OPENAI_API_KEY. AI_TIMEOUT_MS mặc định 55000 mỗi lần, AI_INPUT_BYTES 16000 cho JSON, AI_OUTPUT_TOKENS mặc định 2500 + 1500 mỗi item. Tối đa hai lần mỗi loại, không fallback. Không bảo đảm ngữ pháp hay ngữ nghĩa. Không đưa PII vào dữ liệu từ vựng. Khóa promise theo chủ và phiên trong một process, kiểm tra snapshot trước ghi, tái dùng theo số lượng đã lưu từng loại. Không tự tái sinh khi đổi prompt. Nhiều process tắt quota có thể gọi provider trùng trước khi khóa ghi.
Bộ đánh giá tự biên soạn
| Dữ liệu | Mong đợi |
|---|---|
| receipt, mua hàng | Part 7, giữ biên lai |
| issue an invoice, kế toán | Khớp cả cụm, issue là phát hành |
| resolve an issue, hỗ trợ | issue là vấn đề, không dẫn nguồn hóa đơn |
| reschedule, lịch họp | Part 3 hoặc 7 theo loại |
| art, he trong The department | Không khớp |
| xyzmissing | Không trích nguồn |
Hai nghĩa của issue cần người đọc đánh giá riêng.
