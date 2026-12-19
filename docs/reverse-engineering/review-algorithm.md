# BE-REVIEW-02 · fixed-v1

Mục tiêu là đưa từ khó trở lại sớm và giãn lần gặp từ dễ. FE-UI-04A trong authenticated-feature-matrix.md ghi nhận hai chính sách. Theo api-requirements.md và utils/review-scheduler.ts của FE, sổ tay dùng epoch, quên ôn ngay và nhớ cộng 24 giờ. Personalized mock dùng ngày lịch, đổi mốc khi trễ, duy trì 30 ngày. Cùng helper vẫn có thể cho hai hạn khác nhau. EASY tại D7 dừng ở D14, tại D14 vào duy trì 30 ngày. AGAIN khi duy trì trở về D1. HARD lặp giữ nguyên mốc và dời hạn sang ngày kế tiếp mỗi lần. Giữ nguyên dữ liệu cục bộ, không tự nối từ theo chữ.

| Phương án | Dữ liệu, tích hợp | Giải thích và kiểm thử | Cá nhân hóa và mở rộng |
|---|---|---|---|
| Mốc cố định có nhánh | Ngày gốc, mốc, hạn. Khớp 5 mốc DB | Ít phép tính, kiểm từng ngày bằng bảng, dễ trình bày | Theo phản hồi, có thể thay chính sách theo phiên bản |
| SM-2 | Cần hệ số dễ, khoảng trước, số lần liên tiếp và quy ước điểm | Độ phức tạp vừa, cần kiểm tra làm tròn và đặt lại chuỗi | Điều chỉnh từng từ, cần chuyển đổi lịch cũ |
| FSRS | Cần trạng thái trí nhớ, tham số và lịch sử để hiệu chỉnh cá nhân | Phức tạp hơn, cần bộ mẫu chuẩn và đánh giá dự báo | Linh hoạt theo mức ghi nhớ mong muốn, khó đánh giá khi mới có ít lịch sử |

Chọn fixed-v1 để giữ mốc FE, không dùng công thức SM-2. Trước khi đổi thuật toán hãy so tỷ lệ nhớ và số lượt ôn trên cùng tập sự kiện.

## Công thức

D là số ngày địa phương từ epoch, floor((UTC_ms + 7 × 3600000) / 86400000). A là ngày gốc tính toán, S là mốc kế tiếp trong 1, 2, 4, 7, 14 hoặc 30 duy trì. Hạn UTC là (A + S) × 86400000 − 7 × 3600000. Khoảng thực là A + S − D ngày lịch. Không cộng dồn các số thứ tự mốc.

```text
Nếu chưa học, chưa có hạn. Lần đánh giá đầu đặt A = D, S = 1.
Nếu đã có hạn và chưa tới hạn, từ chối chấm sớm.
AGAIN    đặt lại A = D, S = 1, tăng sai, học lại ngày mai.
HARD     giữ S, đặt A = D + 1 − S để thử lại ngày mai.
GOOD     tiến một mốc. EASY tiến hai mốc, tối đa D14.
Nếu vừa ôn D14 hoặc duy trì thành công với GOOD/EASY, đặt A = D, S = 30.
Khi tiến từ mốc cũ C sang S mà A + S <= D, đặt A = D − C.
Lưu giờ trả lời, hạn mới và bộ đếm. HARD, GOOD, EASY đều tăng đúng.
```

Lần đầu luôn D1 kể cả EASY hoặc AGAIN, bộ đếm theo đánh giá. HARD nghĩa là nhớ khó khăn. EARLY, DUE và OVERDUE lần lượt là trước hạn, trong ngày đến hạn và sau ngày đó. Hạn bao gồm đúng 00:00 Việt Nam. Tối thiểu một ngày lịch có thể chỉ cách vài giây. A có thể dịch, không đại diện cho ngày học đầu lịch sử.

Ví dụ từ receipt học ngày 01/01. GOOD đều đặn cho hạn 02, 03, 05, 08, 15/01 rồi 14/02. EASY ngày 02/01 đi tới 05/01. AGAIN ngày 02/01 quay lại D1 ngày 03/01. HARD ngày 03/01 giữ D1 tới 04/01. Nếu quên ôn D2 đến 10/01 mới GOOD, D4 được dời tới 12/01.

Giới hạn MVP gồm múi giờ Việt Nam cố định, chưa có ôn lại trong ngày, chưa ước lượng xác suất nhớ. Tín hiệu bài luyện nhiều câu cho cùng từ chưa tự đổi lịch. Hàm thuần nhận Date từ server, kiểm tra trạng thái và phiên bản. Chống gửi trùng bền vững thuộc transaction trong [thiết kế dữ liệu](review-database-gap.md).
