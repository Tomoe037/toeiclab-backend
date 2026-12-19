# Quy ước backend ToeicLab

## An toàn dữ liệu

- CLI migration dùng riêng `src/database/data-source.ts`. Xác nhận đích qua `MIGRATION_TARGET`. Baseline chỉ chạy trên DB trống, không rollback baseline. Chỉ ghi nhận baseline cho DB đã có sau khi kiểm chứng phục hồi, đối chiếu DDL và duyệt riêng. Rà soát mọi diff sinh từ entity vì ORM chưa ánh xạ đủ schema.

- Chỉ thay đổi schema bằng migration đã duyệt. Trước khi áp dụng, sao lưu, kiểm tra phục hồi và thử migration trên database cô lập. Đối chiếu schema và dữ liệu hiện có để tránh mất dữ liệu.
- Không commit thông tin đăng nhập, khóa bí mật hoặc bản dump database. Lưu bản sao lưu ngoài repository.

## Xác thực

- Với `AUTH_MODE=session`, NestJS xác định chủ tài nguyên từ phiên hợp lệ. Không fallback sang `DEV_USER_ID`. Chỉ cho phép danh tính thử nghiệm khi chạy development trên loopback. Không nhận role hoặc ID chủ từ client.
- Chỉ trả DTO công khai. Không log mật khẩu, hash, cookie hoặc CSRF token. Kiểm tra Origin cho POST Auth và cả Origin lẫn X-CSRF-Token khi phiên thực hiện thao tác ghi.
- Không tự nhận dữ liệu cũ theo email hoặc ID trùng. Duyệt mapping chủ sở hữu riêng trước khi chuyển đổi. Giữ draft Auth ngoài glob migration cho đến khi được duyệt.

## Kho từ vựng

- Trả các ID `BIGINT` dưới dạng chuỗi trong JSON. Xác định người dùng từ danh tính phía server. Kiểm tra quyền sở hữu bộ từ và kiểm tra quyền đối với một từ thông qua bộ chứa từ đó. Trả `404` nếu tài nguyên không tồn tại hoặc thuộc người khác.
- `PATCH` giữ nguyên các trường không được gửi. Chỉ chấp nhận `null` để xóa giá trị của trường cho phép `NULL`.
- Thêm từ, đổi tên từ và import Excel dùng chung quy tắc chống trùng. Trong cùng transaction, khóa hàng của bộ từ trước khi kiểm tra trùng và ghi dữ liệu.
- Xóa thành công trả `204`. Trả `409` khi bộ vẫn còn từ hoặc bản ghi đang được dữ liệu khác tham chiếu. Giữ `synchronize: false` trong cấu hình TypeORM.

## Retrieval và phân tích

- Đặt kho tham chiếu biên tập và `RetrievalService` trong `src/retrieval`. Export service qua `RetrievalModule` để phân tích từ vựng, sinh câu hỏi, Reading và Listening có thể dùng chung bộ lọc Part, chủ đề và cách xếp hạng từ khóa.
- Dùng ID ổn định và ghi nguồn đối chiếu cho từng mục. Chỉ trích ID của mục được chọn làm căn cứ cho kết quả. Lưu lý do có trích nguồn trong `vocabulary_part_mappings.reason`. Giữ các trường DTO đã thống nhất và bảo toàn `lexical_details` từ Excel.
- Phân tích từ vựng cần khớp trực tiếp với từ khóa đã biên tập. Nếu thiếu căn cứ, hoàn thành lượt phân tích với danh sách Part rỗng cho từ đó và báo rõ trong tóm tắt. Enrich không có dữ liệu nguồn trả `unsupported` và `supported: false`.
- Đọc kết quả đã lưu từ `vocabulary_part_mappings` và `analysis_status`. Khi chưa phân tích, trả JSON `null`. Nếu đã phân tích nhưng không có mapping nào để lưu thời điểm, dùng chuỗi rỗng cho `analyzedAt` theo kiểu DTO hiện tại. Chỉ bổ sung trường nguồn có cấu trúc hoặc nơi lưu thời điểm sau khi hai repo chốt contract và schema.

## Phiên học và lộ trình

- USER/ADMIN độc lập với FREE/PRO. Dùng policy tập trung trong src/subscription. Không suy ra gói từ role hoặc payload. Khi enforcement bật, giữ chỗ theo số học liệu thiếu, kết toán cùng transaction lưu kết quả, không giữ transaction khi gọi provider. Không xóa dữ liệu khi hạ gói.
- Smart dùng lịch ôn và hồ sơ đã xác nhận của chủ bộ. Không thay đổi lịch hoặc sinh nội dung trong lúc lập phiên. Không quy đổi điểm Speaking/Writing sang Listening/Reading.

- Lịch ôn API do backend tính bằng fixed-v1 theo ngày Asia/Ho_Chi_Minh, hạn lưu UTC. EP-38 và EP-41 dùng chung transaction. Giữ một lịch pending mỗi progress, kiểm tra revision, replay cùng submissionId và payload trước khi kiểm tra revision. Không tự nhập lịch local hoặc cộng điểm từ việc sinh học liệu.

- Lọc Part thiếu căn cứ hoặc không phù hợp trước khi xếp hạng và phân bổ, kể cả trong `custom`. Tính lại proposal từ dữ liệu phía server. Phân bổ nguyên nhóm câu và giữ tổng số phút hoạt động trong `dailyMinutes`.
- Khi thiếu dữ liệu lịch sử đủ tin cậy hoặc chưa chốt cách đánh giá theo Part, dùng độ phù hợp từ vựng để xếp hạng và trả `usedHistory: false`. Lịch ôn đến hạn vẫn dùng để chọn từ ôn. Chỉ áp dụng trọng số 60/30/10 sau khi có cả dữ liệu lẫn tiêu chí đã thống nhất.
- Loại lộ trình tiêu chuẩn/cá nhân hóa độc lập với chế độ `smart`/`custom` của phiên. BE03 tạo phiên cho lộ trình cá nhân hóa, lưu cấu hình trong `learning_sessions.settings` và lưu các từ của phiên cùng transaction. Sinh học liệu thuộc giai đoạn riêng.
- Dùng kết quả `null` để nhận biết bộ chưa phân tích. Kết quả có trạng thái `analyzed` và danh sách Part rỗng là một lần phân tích đã hoàn tất nhưng thiếu căn cứ, kể cả khi `analyzedAt` là chuỗi rỗng.

## Sinh học liệu

- Tôn trọng `passageCount` và `dialogCount` từ 0 đến 5. Giá trị 0 tắt loại tương ứng, không gọi LLM cho loại đó. Phiên có thể đặt cả hai bằng 0 để học hoạt động khác. Khi đó POST generate trả `400` sau khi kiểm tra quyền, không gọi LLM hoặc ghi học liệu.

- Kiểm tra quyền sở hữu và dùng từ, vai trò và cấu hình đã lưu trong phiên. Dùng `RetrievalService` lọc chủ đề và Part phù hợp với Reading hoặc hội thoại. Chỉ lưu nguồn đã gửi cho LLM và có đoạn dẫn chứng xuất hiện trong nội dung tiếng Anh, chứa từ khóa đúng của nguồn đó.
- Kiểm tra cấu trúc, số học liệu và người nói trước khi ghi. Tính bao phủ cho từng học liệu theo các từ `target` thực sự xuất hiện trong passage hoặc lời thoại tiếng Anh. Không tính tiêu đề, bản dịch, tên người nói hay từ khai báo bởi LLM. Các từ `review` xuất hiện vẫn được ghi nhận. Không ghi cả lô nếu một mục không hợp lệ.
- Không giữ transaction MySQL trong lúc gọi LLM. Khóa bộ từ và phiên khi ghi, đối chiếu dữ liệu phiên trước khi lưu và dùng lại kết quả đã có khi gửi lại request. BE04 trả `200` với job đã hoàn tất, còn polling cần contract và nơi lưu job bền vững được hai repo chốt riêng.

- Context sinh học liệu chỉ gửi trường học tập cho phép, không gửi ID người học hay lịch sử thô. Mock phải bật rõ, không fallback khi OpenAI lỗi. Tái sử dụng học liệu đã lưu, không tự gọi lại provider khi đọc.

- Listening, Dictation và Shadowing dùng chung asset riêng theo chủ và nội dung. Chỉ xác minh mốc theo số mẫu audio mỗi lượt và toàn file. Mock luôn estimated. Một asset TTS mới tính một lượt, không tính khi đọc hay tua.

- Practice v1 chấm theo snapshot của attempt, khóa hàng khi ghi, replay submission trước kiểm tra revision. Chỉ trả đáp án sau nộp. Tách accuracy khách quan khỏi tự đánh giá và không đổi lịch fixed-v1 khi chấm.

- Exam dùng snapshot phiên bản kho đã xuất bản và đồng hồ server. Tách key, explanation và transcript khỏi player trước khi chấm. Chỉ dùng fixture trong development, không chuyển raw accuracy thành điểm TOEIC khi chưa có policy.
