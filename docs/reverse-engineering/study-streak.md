# Chuỗi ngày học · BE-PROGRESS-02

Một ngày hợp lệ khi có ít nhất một lần đánh giá từ đã commit. Lần học đầu và cả AGAIN đều thể hiện người học đã tham gia. Đếm ngày phân biệt, không cộng thêm khi nhiều từ, nhiều phiên hoặc gửi lại cùng kết quả. Đây là chuỗi ngày học từ vựng. Không chứng minh đã học đủ 5 phút.

Đổi created_at UTC của review_events sang Asia/Ho_Chi_Minh (UTC+7 trong phạm vi MVP). Ngày D lấy từ 00:00 D tới trước 00:00 D+1. Ví dụ 17:00 UTC ngày 31/12 đã thuộc ngày 01/01. Tuần bắt đầu thứ Hai, ngày tương lai có studied bằng null.

Gom ngày vào tập hợp. Mỗi ngày không có ngày liền trước trong tập là đầu chuỗi. Đếm liên tiếp đến khi gặp ngày trống. Chuỗi dài nhất là độ dài lớn nhất. Chuỗi hiện tại là độ dài chuỗi kết thúc hôm nay hoặc hôm qua. Nếu cả hai ngày đều trống thì bằng 0. Chưa từng học trả hai số 0, lastQualifiedStudyDate null. Không đóng băng chuỗi.

| Ngày | Hoạt động | Hiện tại cuối ngày | Dài nhất |
|---|---|---:|---:|
| 28/12/2025 | Học từ mới | 1 | 1 |
| 29/12 | Ôn hai lần | 2 | 2 |
| 30/12 | Ôn | 3 | 3 |
| 31/12 | Mở Dashboard | 3 | 3 |
| 01/01/2026 | Ôn | 1 | 3 |
| 02/01 | Ôn | 2 | 3 |
| 03/01 | Ôn | 3 | 3 |
| 04/01 | Ôn | 4 | 4 |
| 05/01 | Nghỉ | 4 | 4 |
| 06/01 | Nghỉ | 0 | 4 |

Ngày 31/12 vẫn hiển thị 3 đến trước nửa đêm vì còn cơ hội học. Ngày 01/01 bắt đầu lại sau khoảng trống đó. Tuần bắt đầu 05/01 hiện có 0 ngày học. Không dùng updatedAt hoặc lastStudiedAt.

EP-01 streak tương ứng EP-42 metrics.calendar.currentStreak. Lọc khoảng ngày không cắt chuỗi.
