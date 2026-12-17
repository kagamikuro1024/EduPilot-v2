package seedtool

// Các đoạn trích gắn với đúng bản PDF trong seed/documents, không tra theo tiêu đề.
const (
	securityPDF = "9108c06c8689845a471090b3d4460f4fe4cb04d03bf7d03ef1024be817b4c747"
	rulesPDF    = "0ef3affb59232cae738702c8608ef3cb265cd3af1f4685a14cb52989f0735089"
	forecastPDF = "87bb4e080dfde4e8ae696eaed5f9f9c27f5693f80b26302cd49a65ce9a4c20cf"
)

type passage struct {
	sha     string
	page    int
	excerpt string
}

type demoAnswer struct {
	text    string
	sources []passage
}

func demoReply(question string) (demoAnswer, bool) {
	general := func(text string) (demoAnswer, bool) {
		return demoAnswer{text: "Minh hoạ kiến thức chung: " + text}, true
	}
	missing := func(text string) (demoAnswer, bool) { return demoAnswer{text: "Mình chưa tìm thấy " + text}, true }
	switch question {
	case "Phishing là gì và làm sao nhận ra một email lừa đảo?":
		return demoAnswer{"Phishing là giả danh người đáng tin để dụ bạn tiết lộ mật khẩu, số thẻ hoặc thông tin nhạy cảm khác [1].\n\nHãy cảnh giác với thư dọa khóa tài khoản, giục đăng nhập ngay hoặc có địa chỉ gửi khác tên miền chính thức. Đừng bấm liên kết trong thư. Hãy tự mở trang chính thức hoặc gọi số bạn đã biết để xác minh người gửi [2].", []passage{
			{securityPDF, 24, "Individual uses email or other means in an attempt to trick others into providing sensitive information, such as credit card numbers or passwords."},
			{securityPDF, 116, "Educate employees about the risks of social engineering, and develop strategies to validate identities over the phone, via email, or in person."},
		}}, true
	case "Ransomware hoạt động như thế nào?":
		return general("Ransomware chặn truy cập dữ liệu, thường bằng cách mã hóa tệp, rồi đòi tiền chuộc. Trả tiền không bảo đảm lấy lại được dữ liệu.")
	case "Tấn công DDoS khác tấn công DoS ở điểm nào?":
		return demoAnswer{"Cả hai đều làm dịch vụ quá tải khiến người dùng hợp lệ không truy cập được [1]. DDoS là dạng DoS phân tán: lưu lượng đến từ nhiều máy, nên chặn một địa chỉ thường không đủ.", []passage{{securityPDF, 100, "Consequently, the attacked server becomes unavailable for legitimate access and use."}}}, true
	case "Man-in-the-middle xảy ra trong tình huống nào?":
		return general("Ví dụ, bạn kết nối nhầm điểm Wi-Fi giả và bỏ qua cảnh báo chứng chỉ. Kẻ đứng giữa có thể đọc hoặc sửa dữ liệu khi chuyển tiếp giữa bạn và máy chủ.")
	case "SQL injection được ngăn chặn bằng cách nào?":
		return general("Dùng truy vấn có tham số để tách dữ liệu khỏi câu lệnh SQL. Với tên cột hoặc thứ tự sắp xếp, chỉ nhận lựa chọn trong danh sách cho phép.")
	case "Zero-day exploit nghĩa là gì?":
		return general("Đó là cách lợi dụng lỗ hổng khi bên bảo vệ chưa có bản vá, đôi khi trước cả khi nhà cung cấp biết lỗi.")
	case "Botnet được dùng để làm gì?":
		return general("Botnet là tập hợp thiết bị bị điều khiển từ xa. Kẻ xấu có thể dùng chúng để gửi thư rác hoặc gây quá tải dịch vụ.")
	case "Social engineering gồm những kỹ thuật phổ biến nào?":
		return general("Ví dụ thường gặp là thư giả mạo, cuộc gọi mạo danh bộ phận hỗ trợ và lời mời nhận quà để dụ mở tệp. Điểm chung là lợi dụng lòng tin hoặc cảm giác cấp bách.")
	case "Mã độc tống tiền khác virus thường ở điểm nào?":
		return general("Mã độc tống tiền được gọi theo mục đích ép nạn nhân trả tiền. Virus được gọi theo cách nhân bản qua tệp hoặc chương trình khác. Hai đặc điểm này có thể cùng xuất hiện.")
	case "Firewall bảo vệ mạng nội bộ ra sao?":
		return general("Tường lửa so lưu lượng với quy tắc cho phép hoặc chặn. Ví dụ, chỉ máy quản trị được phép kết nối tới cổng quản trị của máy chủ.")
	case "Hệ thống phát hiện xâm nhập IDS hoạt động thế nào?":
		return general("IDS theo dõi lưu lượng hoặc nhật ký, tìm dấu hiệu đã biết và hành vi bất thường rồi cảnh báo. IDS không nhất thiết tự chặn kết nối.")
	case "Vì sao cần cập nhật bản vá bảo mật thường xuyên?":
		return demoAnswer{"Bản vá sửa các lỗi đã biết. Cập nhật sớm giúp rút ngắn thời gian hệ thống còn dễ bị tấn công, chẳng hạn qua lỗi tràn bộ đệm hoặc leo thang đặc quyền [1].", []passage{{securityPDF, 115, "Keep patches up to date by installing them weekly or daily, if possible, to prevent buffer overflow and privilege escalation attacks."}}}, true
	case "Mối đe dọa từ bên trong tổ chức gồm những gì?":
		return general("Người có quyền truy cập có thể cố ý lấy dữ liệu, vô tình chia sẻ nhầm tệp hoặc để lộ tài khoản. Cấp quyền tối thiểu giúp hạn chế thiệt hại.")
	case "Spyware thu thập dữ liệu người dùng bằng cách nào?":
		return general("Phần mềm gián điệp có thể theo dõi lịch sử duyệt web, ghi thao tác bàn phím hoặc chụp màn hình rồi gửi dữ liệu đi mà người dùng không biết.")
	case "Cross-site scripting là gì?":
		return general("XSS xảy ra khi trình duyệt chạy nội dung không tin cậy như mã của trang. Hãy mã hóa đầu ra theo ngữ cảnh và tránh chèn HTML chưa làm sạch.")
	case "Brute force mật khẩu được giảm thiểu ra sao?":
		return general("Giới hạn tốc độ đăng nhập, tăng thời gian chờ sau nhiều lần sai và bật xác thực nhiều yếu tố. Mỗi tài khoản nên có mật khẩu dài, riêng biệt.")
	case "Tấn công chuỗi cung ứng phần mềm là gì?":
		return general("Đó là khi một thành phần đáng tin như thư viện hoặc bản cập nhật bị can thiệp, làm ảnh hưởng tới ứng dụng sử dụng nó. Kiểm tra nguồn và chữ ký giúp giảm rủi ro.")
	case "VPN giúp giảm rủi ro nào khi dùng Wi-Fi công cộng?":
		return general("VPN mã hóa đường truyền từ thiết bị đến máy chủ VPN, hạn chế nghe lén trên mạng cục bộ. Bạn vẫn cần HTTPS và phải kiểm tra đúng tên miền.")
	case "Honeypot dùng để làm gì trong an ninh mạng?":
		return general("Honeypot là hệ thống mồi được cách ly để phát hiện và quan sát truy cập đáng ngờ mà không đặt dữ liệu thật vào đó.")
	case "Đánh giá rủi ro an ninh gồm những bước nào?":
		return general("Liệt kê tài sản, xác định mối đe dọa và điểm yếu, ước lượng khả năng xảy ra cùng mức thiệt hại, rồi chọn biện pháp và đánh giá lại rủi ro còn lại.")
	case "Điều kiện để được dự thi cuối kỳ là gì?":
		return missing("điều kiện dự thi cuối kỳ của học phần. Bạn cần xem mục điều kiện dự thi trong đề cương, nhất là yêu cầu chuyên cần và bài bắt buộc.")
	case "Sinh viên bị cảnh báo học vụ khi nào?":
		return demoAnswer{"Theo mục 2.2.1.1 của Trường Quốc tế, ĐHQGHN, sinh viên bị cảnh báo khi vi phạm hai trong ba nhóm điều kiện a, b, c. Không thể kết luận chỉ từ điểm một môn. Bạn cần đối chiếu đúng năm học và khóa tuyển sinh [1].", []passage{{rulesPDF, 3, "Sinh viên bị cảnh báo học vụ nếu vi phạm hai trong ba điều kiện a,b,c dưới đây:"}}}, true
	case "Quy định về vắng mặt tối đa trong một học phần?":
		return missing("số buổi hoặc tỷ lệ vắng tối đa của học phần. Hãy kiểm tra đề cương xem lớp tính theo buổi hay số tiết và có tính nghỉ phép không.")
	case "Điểm chuyên cần được tính như thế nào?":
		return missing("trọng số chuyên cần và cách trừ điểm vắng, muộn của lớp. Bạn cần bảng tiêu chí đánh giá trong đề cương để tính chính xác.")
	case "Thời hạn phúc khảo điểm thi là bao lâu?":
		return missing("hạn phúc khảo của đợt thi này. Bạn nên xem ngày bắt đầu nhận đơn và hạn cuối trong thông báo công bố điểm.")
	case "Khi nào sinh viên bị buộc thôi học?":
		return demoAnswer{"Tại Trường Quốc tế, ĐHQGHN, một trường hợp bị buộc thôi học theo mục 2.2.1.2 là bị cảnh báo học vụ hai lần liên tiếp hoặc đến lần thứ ba không liên tiếp [1]. Đây không phải trường hợp duy nhất; cần đối chiếu cả thời hạn đào tạo và quy định áp dụng cho khóa của bạn.", []passage{{rulesPDF, 4, "Sinh viên bị cảnh báo học vụ hai lần liên tiếp hoặc bị cảnh báo học vụ đến lần thứ ba không liên tiếp."}}}, true
	case "Quy chế thi quy định gì về mang tài liệu vào phòng thi?":
		return missing("danh mục tài liệu được phép mang vào phòng thi môn này. Hãy xem thông báo của hội đồng thi hoặc hỏi giảng viên trước khi mang tài liệu.")
	case "Học lại và cải thiện điểm được quy định ra sao?":
		return missing("điều kiện đăng ký học lại, học cải thiện và cách chọn điểm sau lần học mới. Hãy kiểm tra quy định đào tạo áp dụng cho khóa của bạn.")
	case "Thang điểm chữ quy đổi sang thang 4 như thế nào?":
		return missing("bảng quy đổi điểm chữ sang thang 4 của trường. Cần đúng bảng của khóa học, nhất là các mức có dấu cộng hoặc trừ.")
	case "Sinh viên được bảo lưu kết quả học tập trong trường hợp nào?":
		return demoAnswer{"Quy chế của Trường Quốc tế, ĐHQGHN cho phép xin nghỉ học tạm thời và bảo lưu vì lý do cá nhân [1]. Bạn phải đáp ứng điều kiện của trường, không phải cứ nghỉ là tự động được bảo lưu.", []passage{{rulesPDF, 2, "Vì lí do chủ quan của cá nhân, sinh viên được xin nghỉ học tạm thời và bảo lưu kết quả học tập."}}}, true
	case "Hình thức xử lý khi vi phạm quy chế thi?":
		return missing("bảng xử lý từng hành vi vi phạm trong kỳ thi. Cần đối chiếu biên bản với quy chế thi đang áp dụng, không thể suy mức xử lý từ điểm bài thi.")
	case "Điều kiện xét tốt nghiệp gồm những gì?":
		return missing("danh sách điều kiện xét tốt nghiệp của chương trình. Bạn cần đối chiếu chuẩn đầu ra, tín chỉ và các nghĩa vụ còn thiếu với phòng đào tạo.")
	case "Đăng ký học phần trễ hạn thì xử lý ra sao?":
		return missing("lịch đăng ký bổ sung và thủ tục xin học muộn của học kỳ này. Hãy hỏi phòng đào tạo xem còn đợt điều chỉnh không.")
	case "Quy định về nghỉ học có phép?":
		return missing("quy trình xin vắng một buổi của lớp. Nghỉ học tạm thời để bảo lưu là thủ tục khác; bạn nên hỏi giảng viên về thời hạn báo và giấy tờ cần nộp.")
	case "Điểm trung bình tích luỹ được tính thế nào?":
		return missing("quy tắc chọn điểm học lại và các học phần được tính vào điểm tích lũy. Cần quy chế của khóa trước khi tính theo số tín chỉ.")
	case "Dự báo bằng trung bình trượt là gì?":
		return demoAnswer{"Lấy trung bình một số kỳ gần nhất để dự báo kỳ tiếp theo. Khi có số liệu mới, bỏ kỳ cũ nhất. Ví dụ, bài giảng dùng trung bình có trọng số của tháng 9, 10 và 11 để dự báo tháng 12 [1].", []passage{{forecastPDF, 10, "The forecast for December will be the weighted average of the preceding three months: September, October, and November."}}}, true
	case "Hồi quy tuyến tính đơn dùng để làm gì?":
		return general("Mô hình ước lượng quan hệ tuyến tính giữa một biến giải thích và một biến kết quả. Ví dụ, dùng thời gian để dự báo doanh số theo xu hướng.")
	case "Sai số dự báo MAD được tính thế nào?":
		return general("Lấy trị tuyệt đối của từng chênh lệch giữa thực tế và dự báo rồi tính trung bình. Với sai số −2 và 4, MAD bằng (2 + 4) / 2 = 3.")
	case "Làm trơn mũ khác trung bình trượt ra sao?":
		return general("Trung bình trượt đơn cho các kỳ trong cửa sổ trọng số bằng nhau. Làm trơn mũ đơn giảm dần trọng số của quan sát cũ, không cắt bỏ ở một kỳ cố định.")
	case "Thành phần xu hướng và mùa vụ của chuỗi thời gian là gì?":
		return demoAnswer{"Xu hướng là chiều biến động dài hạn; mùa vụ là mẫu lặp lại theo chu kỳ cố định. Một chuỗi có thể vừa tăng tuyến tính vừa có biến động theo mùa [1].", []passage{{forecastPDF, 19, "We will now extend the curve-fitting approach to include situations where the time series contains both a seasonal effect and a linear trend."}}}, true
	case "Khi nào nên dùng dự báo định tính?":
		return general("Khi thiếu dữ liệu lịch sử hoặc thị trường vừa thay đổi mạnh, có thể dùng ý kiến chuyên gia và khảo sát, rồi đối chiếu với số liệu khi có.")
	case "Hệ số xác định R bình phương cho biết điều gì?":
		return general("Trong hồi quy có hệ số chặn, R² cho biết tỷ lệ biến thiên của biến kết quả mà mô hình giải thích trên mẫu. R² cao không bảo đảm dự báo tốt trên dữ liệu mới.")
	case "Độ chệch của dự báo được đo bằng chỉ số nào?":
		return general("Có thể dùng sai số trung bình có dấu. Nếu tính thực tế trừ dự báo, giá trị dương cho thấy mô hình thường dự báo thấp. MAD không cho biết chiều lệch.")
	case "Chuỗi thời gian có tính mùa vụ xử lý ra sao?":
		return general("Xác định chu kỳ, chẳng hạn 12 tháng, rồi dùng chỉ số mùa vụ hoặc biến chỉ báo theo tháng. Kiểm tra sai số trên các kỳ chưa dùng để ước lượng.")
	case "Chọn hằng số làm trơn alpha như thế nào?":
		return general("Thử các giá trị từ 0 đến 1 trên dữ liệu quá khứ và chọn theo sai số ở các kỳ kiểm định sau đó. Alpha lớn khiến dự báo phản ứng nhanh hơn với quan sát mới.")
	case "Giao thức TCP bắt tay ba bước như thế nào?":
		return general("Máy khách gửi SYN, máy chủ đáp SYN-ACK, máy khách gửi ACK. Hai bên xác nhận số thứ tự ban đầu trước khi trao đổi dữ liệu.")
	case "UDP khác TCP ở điểm nào?":
		return general("TCP bảo đảm thứ tự và truyền lại dữ liệu bị mất. UDP gửi từng gói độc lập, không tự bảo đảm gói đến nơi hay đúng thứ tự.")
	case "Địa chỉ IP và địa chỉ MAC khác nhau ra sao?":
		return general("IP dùng để định tuyến giữa các mạng. MAC nhận diện giao diện trong liên kết cục bộ. Khi gói qua router, khung ở chặng mới dùng địa chỉ MAC mới.")
	case "DNS phân giải tên miền theo các bước nào?":
		return general("Trình phân giải kiểm tra bộ nhớ đệm. Nếu chưa có kết quả, nó lần lượt hỏi máy chủ gốc, máy chủ tên miền cấp cao rồi máy chủ có thẩm quyền để lấy bản ghi.")
	case "Subnet mask dùng để làm gì?":
		return general("Mặt nạ mạng xác định phần mạng của địa chỉ IPv4. Máy dùng nó để biết đích cùng mạng con hay phải gửi qua router.")
	case "NAT cho phép nhiều máy dùng chung một địa chỉ IP như thế nào?":
		return general("Với NAT kết hợp chuyển đổi cổng, router ánh xạ từng địa chỉ và cổng nội bộ sang một cổng trên IP công cộng. Bảng ánh xạ giúp trả gói về đúng máy.")
	case "Router khác switch ở điểm nào?":
		return general("Switch lớp 2 chuyển khung trong mạng cục bộ theo địa chỉ MAC. Router chuyển gói giữa các mạng theo địa chỉ IP và bảng định tuyến.")
	case "DHCP cấp địa chỉ cho máy trạm ra sao?":
		return general("Với DHCPv4, máy trạm tìm máy chủ, nhận đề nghị, yêu cầu dùng địa chỉ rồi nhận xác nhận. Địa chỉ được cấp trong một thời hạn và cần gia hạn.")
	case "Mô hình OSI gồm những tầng nào?":
		return general("Từ thấp lên cao: vật lý, liên kết dữ liệu, mạng, giao vận, phiên, trình diễn và ứng dụng.")
	case "HTTP và HTTPS khác nhau ở điểm nào?":
		return general("HTTPS là HTTP qua TLS. TLS mã hóa dữ liệu, kiểm tra tính toàn vẹn và giúp xác thực máy chủ bằng chứng chỉ. HTTP thuần không có các bảo vệ này.")
	default:
		return demoAnswer{}, false
	}
}
