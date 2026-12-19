# Đề xuất riêng cho dữ liệu trình duyệt

Giữ nguyên localStorage và tách chế độ demo khỏi API. Sổ tay dùng epoch ngay hoặc sau 24 giờ, Personalized dùng ngày lịch. Không suy ra cùng chủ từ email, ID cục bộ hoặc chữ giống nhau.

Nếu được duyệt sau này, người học chọn xuất bản sao và xác nhận ánh xạ tài khoản, bộ, từng từ. Preview số từ đã có lịch server, chưa khớp, mâu thuẫn và thiếu ngày gốc. Bỏ qua mọi từ đã có tiến độ server, đưa trường hợp mơ hồ ra duyệt riêng. Không chuyển hạn hoặc điểm do client tự đặt. Với từ mới đề xuất kiểm tra nhớ lần đầu qua EP-38, khóa nhập riêng chống lặp. Sao lưu và thử phục hồi trước khi nhập. Đối chiếu kết quả theo lô, giữ bản gốc. Chưa triển khai nhập tự động.
