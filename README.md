**[English](README.en.md)** · Tiếng Việt · [AGPL-3.0-only](LICENSE)

<div align="center">

<a href="frontend/public/landing/gioi-thieu-v1.mp4"><img src="docs/assets/readme/bia.webp" alt="EduPilot, nền tảng vận hành lớp học có AI. Bấm để xem video giới thiệu." width="760"></a>

# EduPilot

### Lớp học vận hành bằng AI, giảng viên luôn là người quyết định.

AI soạn nháp câu trả lời và điểm, giảng viên duyệt rồi mới công bố.<br>
Họ tên và MSSV được che trước khi gửi cho AI; điểm học phần do mã tính từ quy chế.

![Go](https://img.shields.io/badge/Go-00ADD8?logo=go&logoColor=white)
![Next.js 16](https://img.shields.io/badge/Next.js_16-000000?logo=nextdotjs&logoColor=white)
![PostgreSQL + pgvector](https://img.shields.io/badge/PostgreSQL_+_pgvector-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?logo=redis&logoColor=white)
![550+ ca kiểm thử tự động](https://img.shields.io/badge/tests-550%2B-2F6B45)

[Xem video giới thiệu](frontend/public/landing/gioi-thieu-v1.mp4) · [Tính năng](#cả-học-phần-trong-một-nơi) · [Số đo](#số-đo-thật-không-phải-lời-hứa) · [Chạy thử](#chạy-thử-trên-máy)

</div>

<br>

<p align="center">
  <img src="docs/assets/readme/giang-vien-hom-nay.webp" alt="Màn Hôm nay của giảng viên: việc cần xử lý xếp theo mức khẩn" width="900">
</p>

<p align="center"><sub>Màn Hôm nay của giảng viên: việc cần xử lý trong ngày, xếp theo mức khẩn.</sub></p>

## Thiết kế cho một học phần thật

| 1.000 | 20 | 5 | ≈ 3.000 |
| :---: | :---: | :---: | :---: |
| sinh viên | lớp | trợ giảng | câu hỏi mỗi tuần |

Một học phần đại học lớn có hàng nghìn câu hỏi mỗi tuần, hàng trăm bài tự luận chờ chấm và một bảng điểm phải đúng tới từng chữ số thập phân. EduPilot gom tất cả vào một nơi, để AI làm phần việc lặp lại và giảng viên giữ quyền quyết định.

## Cả học phần trong một nơi

Từ câu hỏi đầu tuần đến điểm cuối kỳ: hỏi đáp, chấm bài, thi, điểm danh và sổ điểm dùng chung một danh sách lớp.

<table>
<tr>
<td width="50%" valign="top">

### Hỏi đáp hai kênh
Chat riêng và hỏi đáp công khai cho cả lớp. AI trả lời trước, kèm nguồn trong tài liệu của lớp; câu cần người được chuyển cho giảng viên, có hạn xử lý.

</td>
<td width="50%" valign="top">

### Chấm tự luận
AI chấm nháp hai lượt kèm bằng chứng trích từ bài, gắn cờ khi kém chắc. Giảng viên duyệt, công bố và xử lý phúc khảo.

</td>
</tr>
<tr>
<td valign="top">

### Bài thi hằng tuần
Trắc nghiệm và lập trình C/C++ chấm tự động trong môi trường cách ly.

</td>
<td valign="top">

### Sổ điểm theo quy chế
Bảng điểm kiểu bảng tính, chốt và mở khoá có lý do, nhập và xuất XLSX. Mỗi điểm học phần mở ra cách tính từng dòng.

</td>
</tr>
<tr>
<td valign="top">

### Điểm danh bằng mã QR
Điểm danh chống gian lận, có app Android; hồ sơ sinh viên và cảnh báo nguy cơ theo tuần.

</td>
<td valign="top">

### Luyện đề
Ngân hàng câu hỏi có trích dẫn, luyện theo chủ đề, thi thử có giờ và tự lưu.

</td>
</tr>
<tr>
<td valign="top">

### Hiểu lớp học
Lỗ hổng kiến thức của lớp và thống kê điểm thi, để biết lớp đang yếu ở đâu.

</td>
<td valign="top">

### Tài liệu và lịch
Thư viện tài liệu của lớp, lịch học và hạn nộp, đồng bộ sang ứng dụng lịch qua ICS.

</td>
</tr>
</table>

## Hỏi là có câu trả lời, kèm nguồn

<p align="center">
  <img src="docs/assets/readme/chat-rieng.webp" alt="Chat riêng: câu trả lời của AI kèm nguồn trong tài liệu lớp" width="900">
</p>

Sinh viên hỏi về điểm, chuyên cần, lịch hoặc nội dung bài học bất cứ lúc nào. Câu trả lời kèm nguồn trong tài liệu của lớp. Câu AI chưa chắc không bị đoán bừa: nó vào hộp thư hỗ trợ của giảng viên, có hạn xử lý.

<p align="center">
  <img src="docs/assets/readme/hop-thu-ho-tro.webp" alt="Hộp thư hỗ trợ của giảng viên: câu hỏi đang chờ, đã nhận, đã trả lời" width="900">
</p>

## Bài nộp đi qua ba bước

1. **AI chấm nháp theo rubric.** Mỗi tiêu chí có điểm nháp và đoạn trích từ chính bài làm.
2. **Giảng viên sửa và duyệt.** Sửa từng tiêu chí, duyệt, rồi mới công bố cho lớp.
3. **Mã tính điểm học phần.** Công thức trích từ quy chế và do giảng viên xác nhận; điểm tính bằng decimal, không phải do AI.

<p align="center">
  <img src="frontend/public/landing/story-review-v1.webp" alt="Duyệt bài AI chấm nháp: bài làm bên trái, điểm từng tiêu chí và đoạn trích bên phải" width="900">
</p>

<p align="center"><sub>Duyệt bài AI chấm nháp: bài làm bên trái, điểm từng tiêu chí và đoạn trích bên phải.</sub></p>

<p align="center">
  <img src="frontend/public/landing/story-gradebook-v1.webp" alt="Sổ điểm có giải trình: mỗi điểm học phần mở ra cách tính từng dòng" width="900">
</p>

<p align="center"><sub>Sổ điểm có giải trình: mỗi điểm học phần mở ra cách tính từng dòng.</sub></p>

## AI không thấy họ tên và MSSV

Trước mọi lời gọi tới AI, họ tên và MSSV được thay bằng mã giữ chỗ. Câu trả lời được điền lại tên thật trước khi tới sinh viên.

| Sinh viên gửi | Bản gửi cho AI |
| --- | --- |
| **Nguyễn Văn An**. Điểm giữa kỳ của em đã có chưa ạ? | **[SV_1]**. Điểm giữa kỳ của em đã có chưa ạ? |

- Che ở một chỗ duy nhất: mọi lời gọi AI đều đi qua đó.
- Bài đăng hỏi đáp công khai được kiểm tra thông tin cá nhân trước khi lưu.
- Giảng viên và trợ giảng không đọc chat riêng của sinh viên, trừ câu đã được chuyển cho họ.

## Theo dõi lớp, không bỏ sót ai

Điểm danh, phát biểu, thời gian học và cảnh báo sinh viên có nguy cơ, trên cùng một danh sách lớp.

<table>
<tr>
<td width="50%"><img src="docs/assets/readme/diem-danh.webp" alt="Điểm danh một buổi học"></td>
<td width="50%"><img src="docs/assets/readme/sinh-vien-rui-ro.webp" alt="Danh sách sinh viên có cảnh báo nguy cơ theo tuần"></td>
</tr>
<tr>
<td align="center"><sub>Điểm danh từng buổi, có mã QR và app Android.</sub></td>
<td align="center"><sub>Hồ sơ sinh viên và cảnh báo nguy cơ theo tuần.</sub></td>
</tr>
<tr>
<td colspan="2" align="center"><img src="docs/assets/readme/luyen-de.webp" width="50%" alt="Luyện đề theo chủ đề của sinh viên"></td>
</tr>
<tr>
<td colspan="2" align="center"><sub>Sinh viên luyện đề theo chủ đề và thi thử.</sub></td>
</tr>
</table>

## Dành cho ai

<table>
<tr>
<td width="62%" valign="top">

### Giảng viên và trợ giảng
- **Hôm nay:** việc cần xử lý xếp theo mức khẩn.
- **Chấm bài:** AI chấm nháp theo rubric kèm đoạn trích từ bài. Bạn sửa, duyệt, rồi mới công bố.
- **Sổ điểm:** công thức trích từ quy chế và do bạn xác nhận. Mỗi điểm có giải trình từng dòng.
- **Theo dõi lớp:** điểm danh, phát biểu, thời gian học và cảnh báo sinh viên có nguy cơ.

### Sinh viên
- **Chat riêng:** hỏi về điểm, chuyên cần, lịch hoặc nội dung bài học, có nguồn.
- **Bài tập:** nộp tệp ngay trên trang. Điểm và nhận xét chỉ hiện sau khi giảng viên công bố.
- **Kết quả của tôi:** điểm học phần có giải trình từng dòng; yêu cầu xem lại điểm khi cần.
- **Hỏi đáp công khai:** hỏi cả lớp và đọc câu trả lời đã được giảng viên xác nhận.

Màn của sinh viên dùng tốt trên điện thoại.

</td>
<td width="38%" align="center" valign="top">
<img src="docs/assets/readme/sinh-vien-dien-thoai.webp" alt="Màn Hôm nay của sinh viên trên điện thoại" width="260">
</td>
</tr>
</table>

## Số đo thật, không phải lời hứa

**Ba số đo trên dữ liệu mô phỏng**

| | | |
| :---: | :---: | :---: |
| **146** | **30/30** | **+0,05 %** |
| yêu cầu gửi AI: 0 lần lộ họ tên hoặc MSSV trong danh sách lớp | sinh viên mẫu có điểm học phần khớp tính tay | chấm hàng loạt, thời gian đến chữ đầu tiên của chat chỉ tăng 0,05 % |
| Bộ phát hiện đạt recall 0,960 trên 200 mẫu tự soạn. | Điểm do mã tính từ quy chế; AI chỉ trích công thức, giảng viên xác nhận. | Đo bằng k6 với nhà cung cấp AI mô phỏng. |

**Dựng để chạy cho cả học phần**

| 85 ms | 1,68 giờ | 9,6 ms | 550+ |
| :---: | :---: | :---: | :---: |
| sự kiện đầu tiên của chat (p95) | chấm 1.000 bài tự luận qua AI thật | mỗi lượt điểm danh khi 200 sinh viên quét trong 30 giây (p95) | ca kiểm thử tự động |

- Go, không giữ trạng thái, chạy được nhiều bản cùng lúc; AI chạy trong cùng tiến trình.
- PostgreSQL có pgvector để tìm trong tài liệu, Redis cho bộ nhớ đệm và hàng đợi.
- Next.js 16; màn của sinh viên dùng tốt trên điện thoại.
- Sandbox go-judge riêng, mã của sinh viên không chạy ở nơi nào khác.

## Chạy thử trên máy

Cần Docker và pnpm. Một lệnh dựng toàn bộ hệ thống kèm dữ liệu mẫu (≈ 10 phút lần đầu):

```bash
pnpm install --frozen-lockfile
SEED_ON_EMPTY_DB=true COMPOSE_PROFILES=ingest pnpm dev
```

Mở https://localhost và đăng nhập bằng tài khoản mẫu `teacher@edupilot.local` hoặc `sv.kha@edupilot.local`, mật khẩu `Edupilot#Seed-2026` (giá trị dev giả trong `.env.example`).

Hướng dẫn đầy đủ, kiến trúc, kiểm thử và quy trình phát triển: **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)**.

## Dành cho đội phát triển

| Tài liệu | Nội dung |
| --- | --- |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Kiến trúc, công nghệ, chạy trên máy, kiểm thử và CI, quy trình sprint |
| [docs/ui-review/README.md](docs/ui-review/README.md) | Đánh giá giao diện toàn hệ thống và thứ tự sửa |
| [docs/design/DESIGN.md](docs/design/DESIGN.md) | Hệ thiết kế hiện tại |
| [CLAUDE.md](CLAUDE.md) | Luật bất biến của repo |

---

## Giấy phép

Mã nguồn do dự án EduPilot phát triển được cấp phép theo [GNU Affero General Public License phiên bản 3](LICENSE) (`AGPL-3.0-only`).

Giấy phép này không áp dụng cho tài liệu học tập của bên thứ ba, bao gồm các tệp PDF trong `seed/documents/`. Quyền sử dụng các tài liệu đó thuộc về chủ sở hữu tương ứng. Các thư viện và thành phần của bên thứ ba giữ giấy phép riêng.

<p align="center"><sub>Đồ án tốt nghiệp · Lê Văn Quang Trung · Dữ liệu trên ảnh và bản demo là dữ liệu mô phỏng.</sub></p>
