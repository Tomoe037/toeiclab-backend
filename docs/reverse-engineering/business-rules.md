# Bằng chứng và luồng nghiệp vụ

Ngày 17/12/2026. Quan sát GET trang công khai bằng công cụ web. [Trang gốc](https://dautoeic.com/) chuyển đến [Dau English](https://dauenglish.com/). Các response đọc được là nội dung trang giới thiệu. Không có capture XHR, mã trạng thái chi tiết, đăng nhập hay nộp bài thật. Đã xem [REA](https://github.com/morluto/rea), không chạy REA hoặc Playwright trong lượt này. Không suy ra endpoint, DB hay thuật toán riêng của bên tham chiếu. Không tái sử dụng đề, audio hoặc dịch vụ của họ.

|Trang GET và quan sát công khai|Suy luận thiết kế cho ToeicLab và điểm chưa xác định|
|---|---|
|[Thi thử](https://dauenglish.com/mock-test) liệt kê bộ đề, mô tả chấm Nghe/Đọc và giải thích, phản hồi Nói/Viết|Mô hình đề → nhóm → câu → lựa chọn → lượt làm → kết quả. Cần phiên bản câu, deadline và lịch sử. Chưa biết quy tắc bỏ trống, thời gian, retry, điểm quy đổi hoặc chính sách xem lời giải.|
|[Nghe](https://dauenglish.com/listen) mô tả bốn chế độ, song ngữ, tốc độ, theo dõi hằng ngày|Tái dùng transcript theo speaker, line ID, mốc đo và audio. Dictation cần câu trả lời theo line, quy tắc dấu câu, viết tắt và partial credit chưa chốt.|
|[Đọc](https://dauenglish.com/read) giới thiệu Part 7 song ngữ, ngữ pháp, tra và lưu từ|Tách passage khỏi nhóm câu. Lưu từ qua BE01, lịch sử qua attempt. Chưa kiểm chứng thời điểm mở bản dịch hoặc cách nhóm nhiều tài liệu.|
|[Hướng dẫn từ vựng](https://dauenglish.com/blog/quy-trinh-hoc-tu-vung-hieu-qua-tu-a-den-z) mô tả chọn từ, học theo bước rồi ôn|Kho cá nhân gồm word, loại, nghĩa, IPA, ví dụ. Học flashcard → tự đánh giá → đến hạn → ôn. D1/2/4/7/14 là yêu cầu FE ToeicLab. Không gán thuật toán này cho trang tham chiếu.|
|[Trang chủ](https://dauenglish.com/) có game, lộ trình, bảng xếp hạng|Chưa xác minh profile, quyền, preferences, cách tính streak, thưởng hoặc chấm Speaking/Writing. Hoãn gamification và chấm tự động.|

## Quy tắc đã kiểm chứng trong source ToeicLab

1. Danh tính do server xác định. User → set → word và user → session → content. Thiếu quyền trả 404. PATCH bỏ qua field thiếu, chỉ null hóa cột nullable. Import bỏ dòng trắng và báo dòng lỗi. Thêm, đổi tên, import cùng kiểm tra trùng dưới khóa bộ.
2. Từ pending → phân tích → ready. GET analysis null khi chưa phân tích. analyzed với Parts rỗng vẫn hoàn tất dù analyzedAt rỗng. Chỉ trích nguồn đã dùng, unsupported khi enrich thiếu căn cứ.
3. Lộ trình cá nhân độc lập smart/custom. Loại Part không phù hợp trước phân bổ, nguyên nhóm trong dailyMinutes. Chưa dùng 60/30/10 khi thiếu lịch sử và tiêu chí. settings lưu trạng thái UI riêng với enum DB.
4. Phiên → đọc target/review → retrieval → gọi LLM ngoài transaction → kiểm tra cấu trúc, nguồn và bao phủ tiếng Anh → khóa, đối chiếu phiên và ghi cả lô hoặc dùng kết quả cũ. Không có cơ chế polling bền vững.

## Quy tắc đề xuất cần duyệt

- User đăng nhập → chọn level, mục tiêu, múi giờ → snapshot config trong phiên. Đổi preference không sửa lịch sử. Phiên hết hạn trả 401, không tự chuyển sang tài khoản dev.
- Audio chỉ cho dialogue có đủ câu. Đo số frame và sample rate từng câu, ghép theo speaker, so sánh điểm cuối với audio giải mã, kiểm tra không chồng và đủ bản dịch trước bật cờ. Khi chưa đạt giữ false. Shadowing hiện dùng videoUrl hoặc Web Speech trong session-shadowing.tsx. Cần MP4 hoặc FE xác nhận chuyển sang audio đồng bộ.
- Attempt in_progress → lưu nháp → submitted duy nhất. Dùng giờ server và snapshot câu để chấm, không nhận điểm do FE tính. Đề xuất hết giờ chốt nháp cuối, câu trống sai, trả đúng/tổng và phần trăm, không quy đổi điểm TOEIC chưa hiệu chuẩn.
- Review pending → completed hoặc skipped. Chốt timezone IANA, ngày bắt đầu chu kỳ và xử lý quên trước khi phát lịch. Dashboard đếm ngày học khác nhau theo timezone, độ chính xác = tổng đúng / tổng câu đã chấm, mẫu rỗng trả null. Chỉ xếp Part yếu khi thống nhất ngưỡng mẫu. Không suy thời gian học từ dailyMinutes.
