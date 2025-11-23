# Ứng dụng Quản lý Câu hỏi Trắc nghiệm Toán THPT

Ứng dụng web giúp quản lý câu hỏi trắc nghiệm toán THPT với định dạng LaTeX theo quy tắc chuẩn.

## Tính năng

- ✅ **Quản lý câu hỏi**: Thêm, sửa, xóa, trích xuất câu hỏi trắc nghiệm
- ✅ **Phân loại theo chủ đề**: Tổ chức câu hỏi theo các chủ đề Toán THPT
- ✅ **Hỗ trợ nhiều loại câu hỏi**:
  - Trắc nghiệm 4 lựa chọn (TN)
  - Đúng/Sai (TF)
  - Trả lời ngắn (Short)
- ✅ **Định dạng LaTeX**: Hỗ trợ nhập và hiển thị công thức toán học với KaTeX
- ✅ **Xuất LaTeX**: Xuất câu hỏi sang định dạng LaTeX theo quy tắc trong Rule.txt
- ✅ **Giao diện thân thiện**: Giao diện web hiện đại, dễ sử dụng

## Yêu cầu hệ thống

- Python 3.7 trở lên
- Trình duyệt web hiện đại (Chrome, Firefox, Edge, Safari)

## Cài đặt

### 1. Cài đặt Python packages

```powershell
pip install -r requirements.txt
```

### 2. Chạy ứng dụng

```powershell
python app.py
```

### 3. Mở trình duyệt

Truy cập: `http://localhost:5000`

## Hướng dẫn sử dụng

### Quản lý Chủ đề

1. Click nút **"Thêm chủ đề"** ở sidebar trái
2. Nhập tên và mô tả chủ đề
3. Click **"Lưu"**
4. Để sửa/xóa chủ đề, click vào các nút tương ứng trên mỗi chủ đề

### Thêm Câu hỏi

1. Click nút **"Thêm câu hỏi"** ở thanh công cụ
2. Chọn chủ đề và loại câu hỏi (TN/TF/Short)
3. Nhập nội dung câu hỏi với cú pháp LaTeX:
   - Công thức toán: `$x^2 + 3x - 1$`
   - Phân số: `$\dfrac{a}{b}$`
   - Tích phân: `$\displaystyle\int\limits_{a}^{b}$`
4. Nhập các lựa chọn và đánh dấu đáp án đúng
5. Nhập lời giải (tùy chọn)
6. Click **"Lưu câu hỏi"**

### Lọc và Tìm kiếm

- Click vào chủ đề ở sidebar để lọc câu hỏi theo chủ đề
- Sử dụng dropdown **"Tất cả loại câu hỏi"** để lọc theo loại

### Xuất LaTeX

1. Click nút **"Xuất LaTeX"**
2. Mã LaTeX của các câu hỏi sẽ hiển thị theo định dạng trong Rule.txt
3. Click **"Sao chép"** để copy vào clipboard

### Sửa/Xóa Câu hỏi

- Click nút **Sửa** (icon bút) để chỉnh sửa câu hỏi
- Click nút **Xóa** (icon thùng rác) để xóa câu hỏi

## Cú pháp LaTeX

Ứng dụng hỗ trợ cú pháp LaTeX chuẩn cho công thức toán học:

### Công thức cơ bản
- Inline: `$x^2 + y^2 = z^2$`
- Display: `$$\displaystyle\int\limits_{0}^{1} x^2 dx$$`

### Các ký hiệu phổ biến
- Phân số: `\dfrac{tử}{mẫu}`
- Căn bậc hai: `\sqrt{x}`
- Tích phân: `\displaystyle\int\limits_{a}^{b}`
- Giới hạn: `\lim\limits_{x \to \infty}`
- Tổng: `\sum\limits_{k=1}^{n}`
- Phủ định: `\overline{A}`

## Cấu trúc Dự án

```
Question_Management/
│
├── app.py                  # Flask server và API
├── requirements.txt        # Python dependencies
├── Rule.txt               # Quy tắc định dạng LaTeX
├── README.md              # File này
│
├── templates/
│   └── index.html         # Giao diện web chính
│
├── static/
│   ├── style.css          # CSS styling
│   └── app.js             # JavaScript logic
│
└── questions.db           # SQLite database (tự động tạo)
```

## Database Schema

### Table: Topic
- `id`: Integer (Primary Key)
- `name`: String (Unique)
- `description`: Text
- `created_at`: DateTime

### Table: Question
- `id`: Integer (Primary Key)
- `question_type`: String (TN/TF/short)
- `content`: Text (Nội dung câu hỏi)
- `choices`: Text (JSON - các lựa chọn)
- `correct_answer`: Text (JSON - đáp án đúng)
- `solution`: Text (Lời giải)
- `latex_code`: Text (Mã LaTeX hoàn chỉnh)
- `topic_id`: Integer (Foreign Key -> Topic)
- `source`: String (Nguồn câu hỏi)
- `created_at`: DateTime
- `updated_at`: DateTime

## API Endpoints

### Topics
- `GET /api/topics` - Lấy danh sách chủ đề
- `POST /api/topics` - Tạo chủ đề mới
- `PUT /api/topics/<id>` - Cập nhật chủ đề
- `DELETE /api/topics/<id>` - Xóa chủ đề

### Questions
- `GET /api/questions` - Lấy danh sách câu hỏi (có filter)
- `GET /api/questions/<id>` - Lấy chi tiết câu hỏi
- `POST /api/questions` - Tạo câu hỏi mới
- `PUT /api/questions/<id>` - Cập nhật câu hỏi
- `DELETE /api/questions/<id>` - Xóa câu hỏi
- `POST /api/questions/export` - Xuất LaTeX

## Lưu ý

- Database SQLite được tạo tự động khi chạy lần đầu
- Ứng dụng tự động tạo 7 chủ đề mẫu khi khởi động lần đầu
- Tất cả công thức LaTeX được render real-time với KaTeX
- Khi xóa chủ đề, tất cả câu hỏi trong chủ đề đó cũng bị xóa

## Tác giả

Được phát triển để hỗ trợ giáo viên và học sinh trong việc quản lý ngân hàng câu hỏi trắc nghiệm Toán THPT.

## Giấy phép

Sử dụng tự do cho mục đích giáo dục.
