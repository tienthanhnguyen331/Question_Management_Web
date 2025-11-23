from flask import Flask, render_template, request, jsonify
from flask_sqlalchemy import SQLAlchemy
from datetime import datetime
import json
import re
import shutil # Nhớ thêm dòng này ở đầu file app.py nếu chưa có
import subprocess
import os
import base64
import uuid

app = Flask(__name__)
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///questions.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
db = SQLAlchemy(app)

# Models
class Topic(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text)
    parent_id = db.Column(db.Integer, db.ForeignKey('topic.id'), nullable=True)
    level = db.Column(db.Integer, default=0)  # 0: Lớp, 1: Chương, 2: Bài, 3: Dạng
    order = db.Column(db.Integer, default=0)  # Thứ tự sắp xếp
    questions = db.relationship('Question', backref='topic', lazy=True, cascade='all, delete-orphan')
    children = db.relationship('Topic', backref=db.backref('parent', remote_side=[id]), lazy=True, cascade='all, delete-orphan')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    def get_full_path(self):
        """Get full path from root to this topic"""
        path = [self.name]
        current = self
        while current.parent:
            current = current.parent
            path.insert(0, current.name)
        return ' > '.join(path)
    
    def to_dict(self, include_children=False):
        result = {
            'id': self.id,
            'name': self.name,
            'description': self.description,
            'parent_id': self.parent_id,
            'level': self.level,
            'order': self.order,
            'full_path': self.get_full_path(),
            'question_count': len(self.questions)
        }
        if include_children:
            result['children'] = [child.to_dict(include_children=True) for child in sorted(self.children, key=lambda x: x.order)]
        return result

class Question(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    question_type = db.Column(db.String(20), nullable=False)  # TN, TF, short
    content = db.Column(db.Text, nullable=False)
    choices = db.Column(db.Text)  # JSON string for choices
    correct_answer = db.Column(db.Text)  # JSON string for correct answers
    solution = db.Column(db.Text)  # Lời giải
    latex_code = db.Column(db.Text)  # Full LaTeX code
    topic_id = db.Column(db.Integer, db.ForeignKey('topic.id'), nullable=False)
    source = db.Column(db.String(200))  # Nguồn câu hỏi (VD: MĐ 102-2022)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    def to_dict(self):
        return {
            'id': self.id,
            'question_type': self.question_type,
            'content': self.content,
            'choices': json.loads(self.choices) if self.choices else None,
            'correct_answer': json.loads(self.correct_answer) if self.correct_answer else None,
            'solution': self.solution,
            'latex_code': self.latex_code,
            'topic_id': self.topic_id,
            'topic_name': self.topic.name if self.topic else None,
            'topic_full_path': self.topic.get_full_path() if self.topic else None,
            'source': self.source,
            'created_at': self.created_at.isoformat(),
            'updated_at': self.updated_at.isoformat()
        }

def parse_latex_question(latex_code):
    result = {
        'content': '',
        'choices': [],
        'correct_answer': [],
        'solution': '',
        'question_type': 'TN'
    }
    
    latex_code = latex_code.strip()
    
    # -----------------------------------------------------------
    # HÀM PHỤ TRỢ: Tách các block nằm trong ngoặc {}
    # [CẬP NHẬT] Trả về thêm 'end_index' để biết vị trí kết thúc
    # -----------------------------------------------------------
    def extract_brackets(text):
        items = []
        i = 0
        n = len(text)
        while i < n:
            if text[i] == '{':
                count = 1
                start = i + 1
                j = start
                while j < n:
                    if text[j] == '{': count += 1
                    elif text[j] == '}': count -= 1
                    
                    if count == 0: # Tìm thấy ngoặc đóng tương ứng
                        raw_content = text[start:j].strip()
                        
                        is_true = False
                        if re.match(r'^\\True(\s|$|})', raw_content):
                            is_true = True
                            raw_content = re.sub(r'^\\True\s*', '', raw_content).strip()
                        
                        # Lưu thêm 'end': j + 1 để biết vị trí đóng ngoặc
                        items.append({
                            'text': raw_content, 
                            'is_true': is_true, 
                            'full_match': text[i:j+1],
                            'end': j + 1 
                        })
                        i = j 
                        break
                    j += 1
            i += 1
        return items

    # 1. Tách Lời giải (Solution) - Code cũ giữ nguyên
    sol_match = re.search(r'\\(loigiai|huongdan)', latex_code)
    if sol_match:
        main_body = latex_code[:sol_match.start()]
        sol_part = latex_code[sol_match.end():]
        start_brace = sol_part.find('{')
        if start_brace != -1:
            count = 1
            for k, char in enumerate(sol_part[start_brace+1:], 1):
                if char == '{': count += 1
                elif char == '}': count -= 1
                if count == 0:
                    result['solution'] = sol_part[start_brace+1 : start_brace+k].strip()
                    break
    else:
        end_match = re.search(r'\\end\{ex\}', latex_code)
        main_body = latex_code[:end_match.start()] if end_match else latex_code

    # ========================================================
    # [ĐÃ SỬA LỖI] XỬ LÝ \immini{Nội dung}{Hình ảnh}
    # ========================================================
    if r'\immini' in main_body:
        idx = main_body.find(r'\immini')
        after_cmd = main_body[idx + len(r'\immini'):]
        groups = extract_brackets(after_cmd)
        
        if len(groups) >= 2:
            text_content = groups[0]['text'] # Nội dung chữ
            image_code = groups[1]['text']   # Code hình TikZ
            
            # [QUAN TRỌNG] Chỉ nối chuỗi, KHÔNG bọc vào thẻ <script> hay <div>
            # Để MikTeX có thể đọc được code này
            processed_image = f"\n\n{image_code}\n"
            
            # Gán lại vào main_body
            main_body = text_content + processed_image
            
            # (Phần xử lý remaining_part nếu có - như code trước tôi đưa)
             # Lấy vị trí kết thúc của ngoặc thứ 2
            if 'end' in groups[1]:
                end_of_immini = groups[1]['end']
                remaining_part = after_cmd[end_of_immini:]
                main_body += remaining_part

    # ========================================================
    # Phần xử lý các dạng câu hỏi giữ nguyên như cũ
    # ========================================================
    
    # ... (Giữ nguyên phần code xử lý choiceTF, shortans, choice ở dưới) ...
    # (Bạn copy lại đoạn logic TN/TF/Short từ file cũ vào đây nhé)
    
    if '\\choiceTF' in main_body:
        result['question_type'] = 'TF'
        split_idx = main_body.find('\\choiceTF')
        result['content'] = main_body[:split_idx].replace(r'\begin{ex}', '').strip()
        choices_raw = main_body[split_idx:]
        parsed_items = extract_brackets(choices_raw)
        for idx, item in enumerate(parsed_items):
            result['choices'].append(item['text'])
            if item['is_true']: result['correct_answer'].append(idx)

    elif '\\shortans' in main_body:
        result['question_type'] = 'short'
        idx = main_body.find('\\shortans')
        if idx != -1:
            content_part = main_body[:idx]
            result['content'] = content_part.replace(r'\begin{ex}', '').strip()
            after_cmd = main_body[idx:]
            parsed_ans = extract_brackets(after_cmd)
            if parsed_ans:
                result['correct_answer'] = parsed_ans[0]['text']
        else:
            result['content'] = main_body.replace(r'\begin{ex}', '').strip()

    elif re.search(r'\\(choice|motcot|haicot|tu)', main_body):
        result['question_type'] = 'TN'
        match = re.search(r'\\(choice|motcot|haicot|tu)', main_body)
        split_idx = match.start()
        result['content'] = main_body[:split_idx].replace(r'\begin{ex}', '').strip()
        choices_raw = main_body[split_idx:]
        parsed_items = extract_brackets(choices_raw)
        for idx, item in enumerate(parsed_items):
            result['choices'].append(item['text'])
            if item['is_true']: result['correct_answer'].append(idx)
    else:
        result['content'] = main_body.replace(r'\begin{ex}', '').strip()

    return result

# Initialize database
with app.app_context():
    db.create_all()
    # Tạo các chủ đề mẫu nếu chưa có
    if Topic.query.count() == 0:
        # Lớp 10
        lop10 = Topic(name='Lớp 10', level=0, order=10)
        db.session.add(lop10)
        db.session.flush()
        
        # Lớp 11
        lop11 = Topic(name='Lớp 11', level=0, order=11)
        db.session.add(lop11)
        db.session.flush()
        
        gioihan = Topic(name='Giới hạn hàm số', level=1, parent_id=lop11.id, order=1)
        db.session.add(gioihan)
        db.session.flush()
        
        dang1 = Topic(name='Giới hạn dạng 0/0', level=2, parent_id=gioihan.id, order=1)
        dang2 = Topic(name='Nhân lượng liên hợp', level=2, parent_id=gioihan.id, order=2)
        db.session.add_all([dang1, dang2])
        
        # Lớp 12
        lop12 = Topic(name='Lớp 12', level=0, order=12)
        db.session.add(lop12)
        db.session.flush()
        
        hamso = Topic(name='Hàm số', level=1, parent_id=lop12.id, order=1)
        tichphan = Topic(name='Tích phân', level=1, parent_id=lop12.id, order=2)
        sophuc = Topic(name='Số phức', level=1, parent_id=lop12.id, order=3)
        
        db.session.add_all([hamso, tichphan, sophuc])
        db.session.commit()

# Routes
@app.route('/')
def index():
    return render_template('index.html')

# Topic APIs
@app.route('/api/topics', methods=['GET'])
def get_topics():
    # Get root topics (Lớp 10, 11, 12)
    root_topics = Topic.query.filter_by(parent_id=None).order_by(Topic.order).all()
    return jsonify([topic.to_dict(include_children=True) for topic in root_topics])

@app.route('/api/topics/flat', methods=['GET'])
def get_topics_flat():
    # Get all topics as flat list (for dropdowns)
    topics = Topic.query.order_by(Topic.level, Topic.order).all()
    return jsonify([topic.to_dict() for topic in topics])

@app.route('/api/topics', methods=['POST'])
def create_topic():
    data = request.json
    topic = Topic(
        name=data['name'], 
        description=data.get('description', ''),
        parent_id=data.get('parent_id'),
        level=data.get('level', 0),
        order=data.get('order', 0)
    )
    db.session.add(topic)
    db.session.commit()
    return jsonify(topic.to_dict()), 201

@app.route('/api/topics/<int:topic_id>', methods=['PUT'])
def update_topic(topic_id):
    topic = Topic.query.get_or_404(topic_id)
    data = request.json
    topic.name = data.get('name', topic.name)
    topic.description = data.get('description', topic.description)
    topic.parent_id = data.get('parent_id', topic.parent_id)
    topic.level = data.get('level', topic.level)
    topic.order = data.get('order', topic.order)
    db.session.commit()
    return jsonify(topic.to_dict())

@app.route('/api/topics/<int:topic_id>', methods=['DELETE'])
def delete_topic(topic_id):
    topic = Topic.query.get_or_404(topic_id)
    db.session.delete(topic)
    db.session.commit()
    return '', 204

# Question APIs
@app.route('/api/questions', methods=['GET'])
def get_questions():
    topic_id = request.args.get('topic_id', type=int)
    question_type = request.args.get('type')
    include_children = request.args.get('include_children', 'false').lower() == 'true'
    
    query = Question.query
    if topic_id:
        if include_children:
            # Get questions from this topic and all its children
            topic = Topic.query.get(topic_id)
            if topic:
                topic_ids = [topic_id]
                def get_all_child_ids(t):
                    for child in t.children:
                        topic_ids.append(child.id)
                        get_all_child_ids(child)
                get_all_child_ids(topic)
                query = query.filter(Question.topic_id.in_(topic_ids))
        else:
            query = query.filter_by(topic_id=topic_id)
    if question_type:
        query = query.filter_by(question_type=question_type)
    
    questions = query.order_by(Question.created_at.desc()).all()
    return jsonify([q.to_dict() for q in questions])

@app.route('/api/questions/<int:question_id>', methods=['GET'])
def get_question(question_id):
    question = Question.query.get_or_404(question_id)
    return jsonify(question.to_dict())

@app.route('/api/questions', methods=['POST'])
def create_question():
    data = request.json
    
    # If latex_code is provided, parse it
    if data.get('latex_code') and not data.get('content'):
        parsed = parse_latex_question(data['latex_code'])
        data['content'] = parsed['content']
        data['question_type'] = parsed['question_type']
        data['choices'] = parsed['choices']
        data['correct_answer'] = parsed['correct_answer']
        data['solution'] = parsed['solution']
    
    question = Question(
        question_type=data['question_type'],
        content=data['content'],
        choices=json.dumps(data.get('choices')) if data.get('choices') else None,
        correct_answer=json.dumps(data.get('correct_answer')) if data.get('correct_answer') else None,
        solution=data.get('solution', ''),
        latex_code=data.get('latex_code', ''),
        topic_id=data['topic_id'],
        source=data.get('source', '')
    )
    db.session.add(question)
    db.session.commit()
    return jsonify(question.to_dict()), 201

@app.route('/api/questions/parse', methods=['POST'])
def parse_question():
    """Parse LaTeX code and return structured data"""
    data = request.json
    latex_code = data.get('latex_code', '')
    parsed = parse_latex_question(latex_code)
    return jsonify(parsed)

@app.route('/api/questions/<int:question_id>', methods=['PUT'])
def update_question(question_id):
    question = Question.query.get_or_404(question_id)
    data = request.json
    
    # If latex_code is provided and changed, re-parse it
    if data.get('latex_code') and data['latex_code'] != question.latex_code:
        parsed = parse_latex_question(data['latex_code'])
        data['content'] = parsed['content']
        data['question_type'] = parsed['question_type']
        data['choices'] = parsed['choices']
        data['correct_answer'] = parsed['correct_answer']
        data['solution'] = parsed['solution']
    
    question.question_type = data.get('question_type', question.question_type)
    question.content = data.get('content', question.content)
    question.choices = json.dumps(data.get('choices')) if data.get('choices') else question.choices
    question.correct_answer = json.dumps(data.get('correct_answer')) if data.get('correct_answer') else question.correct_answer
    question.solution = data.get('solution', question.solution)
    question.latex_code = data.get('latex_code', question.latex_code)
    question.topic_id = data.get('topic_id', question.topic_id)
    question.source = data.get('source', question.source)
    
    db.session.commit()
    return jsonify(question.to_dict())

@app.route('/api/questions/<int:question_id>', methods=['DELETE'])
def delete_question(question_id):
    question = Question.query.get_or_404(question_id)
    db.session.delete(question)
    db.session.commit()
    return '', 204

# Export to LaTeX
@app.route('/api/questions/export', methods=['POST'])
def export_questions():
    data = request.json
    question_ids = data.get('question_ids', [])
    
    if not question_ids:
        questions = Question.query.all()
    else:
        questions = Question.query.filter(Question.id.in_(question_ids)).all()
    
    latex_output = []
    for q in questions:
        if q.latex_code:
            latex_output.append(q.latex_code)
        else:
            # Generate LaTeX code from question data
            latex_output.append(generate_latex(q))
    
    return jsonify({'latex': '\n\n'.join(latex_output)})

@app.route('/api/questions/import', methods=['POST'])
def import_questions():
    data = request.json
    topic_id = data.get('topic_id')
    raw_content = data.get('content', '')
    source = data.get('source', '')
    
    if not topic_id or not raw_content:
        return jsonify({'message': 'Thiếu dữ liệu'}), 400

    # Regex tìm chuỗi bắt đầu \begin{ex} và kết thúc \end{ex}
    # re.DOTALL: cho phép dấu chấm (.) match cả ký tự xuống dòng
    pattern = r'(\\begin\{ex\}.*?\\end\{ex\})'
    matches = re.findall(pattern, raw_content, re.DOTALL)
    
    if not matches:
        return jsonify({'message': 'Không tìm thấy thẻ \\begin{ex} nào.'}), 400
    
    count = 0
    errors = 0
    
    for latex_block in matches:
        try:
            # Tận dụng hàm parse có sẵn
            parsed = parse_latex_question(latex_block)
            
            question = Question(
                question_type=parsed['question_type'],
                content=parsed['content'],
                choices=json.dumps(parsed.get('choices')) if parsed.get('choices') else None,
                correct_answer=json.dumps(parsed.get('correct_answer')) if parsed.get('correct_answer') is not None else None,
                solution=parsed.get('solution', ''),
                latex_code=latex_block,
                topic_id=topic_id,
                source=source
            )
            db.session.add(question)
            count += 1
        except Exception as e:
            print(f"Import error: {e}")
            errors += 1
            
    db.session.commit()
    
    return jsonify({
        'message': 'Import thành công',
        'count': count,
        'errors': errors
    })

def generate_latex(question):
    """Generate LaTeX code from question object based on type"""
    latex = "\\begin{ex}\n"
    latex += question.content + "\n"
    
    # Parse JSON dữ liệu
    try:
        choices = json.loads(question.choices) if question.choices else []
        correct = json.loads(question.correct_answer) if question.correct_answer else []
    except:
        choices = []
        correct = []

    # --- Case TN ---
    if question.question_type == 'TN':
        latex += "\\choice\n"
        for i, choice in enumerate(choices):
            if i in correct: # correct ở đây là list index [0]
                latex += "{\\True " + choice + "}\n"
            else:
                latex += "{" + choice + "}\n"
    
    # --- Case TF ---
    elif question.question_type == 'TF':
        latex += "\\choiceTF\n"
        for i, choice in enumerate(choices):
            if i in correct: # correct ở đây là list index [0, 2]
                latex += "{\\True " + choice + "}\n"
            else:
                latex += "{" + choice + "}\n"

    # --- Case Short ---
    elif question.question_type == 'short':
        # SỬA LỖI Ở ĐÂY: Dùng biến 'correct' (đã clean) thay vì 'question.correct_answer'
        ans = str(correct) if correct is not None else ""
        latex += "\\shortans{" + ans + "}\n"
    
    if question.solution:
        latex += "\\loigiai{" + question.solution + "}\n"
    
    latex += "\\end{ex}"
    return latex




# --- HÀM TÌM GHOSTSCRIPT (GIỮ NGUYÊN) ---
def get_ghostscript_info():
    """
    Tìm đường dẫn BIN, LIB và DLL của Ghostscript.
    """
    possible_roots = [
        r"C:\Program Files\gs",
        r"C:\Program Files (x86)\gs"
    ]
    
    for root in possible_roots:
        if os.path.exists(root):
            for dir_name in os.listdir(root):
                gs_root = os.path.join(root, dir_name)
                bin_dir = os.path.join(gs_root, "bin")
                lib_dir = os.path.join(gs_root, "lib")
                dll_path = os.path.join(bin_dir, "gswin64c.dll")

                if os.path.exists(dll_path) and os.path.exists(lib_dir):
                    return bin_dir, lib_dir, dll_path
    
    # Hardcode fallback (Sửa lại nếu máy bạn cài chỗ khác)
    hardcoded_dll = r"C:\Program Files\gs\gs10.04.0\bin\gswin64c.dll"
    hardcoded_lib = r"C:\Program Files\gs\gs10.04.0\lib"
    hardcoded_bin = r"C:\Program Files\gs\gs10.04.0\bin"
    
    if os.path.exists(hardcoded_dll):
        return hardcoded_bin, hardcoded_lib, hardcoded_dll
        
    return None, None, None

@app.route('/api/render/tikz-server', methods=['POST'])
def render_tikz_server():
    data = request.json
    latex_code = data.get('code', '')
    
    if not latex_code: return jsonify({'error': 'No code provided'}), 400

    filename = str(uuid.uuid4())
    tex_file = f"{filename}.tex"
    pdf_file = f"{filename}.pdf"
    svg_file = f"{filename}.svg"
    
    # Template chuẩn
    full_latex = r"""\documentclass[tikz,border=2mm]{standalone}
\usepackage[utf8]{inputenc}
\usepackage[T5]{fontenc}
\usepackage{amsmath,amssymb,amsfonts}
\usepackage{mathrsfs}
\usepackage{pgfplots}
\pgfplotsset{compat=1.18}
\usepackage{tkz-euclide}
\usetikzlibrary{calc,angles,quotes,intersections,arrows.meta,shapes.geometric,patterns,positioning,backgrounds,decorations.markings,3d}
\begin{document}
""" + latex_code + r"""
\end{document}"""

    try:
        # 1. Ghi file .tex
        with open(tex_file, 'w', encoding='utf-8') as f:
            f.write(full_latex)

        # 2. Tìm công cụ
        pdflatex_cmd = shutil.which('pdflatex')
        dvisvgm_cmd = shutil.which('dvisvgm')
        
        # Fallback tìm pdflatex
        if not pdflatex_cmd:
             miktex_bins = [
                r"D:\LaTeX\miktex\bin\x64\pdflatex.exe",
                r"C:\Program Files\MiKTeX\miktex\bin\x64\pdflatex.exe",
                r"C:\Users\%USERNAME%\AppData\Local\Programs\MiKTeX\miktex\bin\x64\pdflatex.exe"
            ]
             for p in miktex_bins:
                ep = os.path.expandvars(p)
                if os.path.exists(ep):
                    pdflatex_cmd = ep
                    break
        
        if not dvisvgm_cmd and pdflatex_cmd:
            dvisvgm_cmd = pdflatex_cmd.replace('pdflatex.exe', 'dvisvgm.exe')

        if not pdflatex_cmd:
            raise Exception("Không tìm thấy pdflatex.")

        # 3. Biên dịch PDF
        subprocess.run([pdflatex_cmd, '--disable-installer', '-interaction=nonstopmode', tex_file], 
                       check=True, timeout=20, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

        if not os.path.exists(pdf_file) or os.path.getsize(pdf_file) == 0:
            raise Exception("Lỗi pdflatex: Không tạo được file PDF.")

        # 4. Cố gắng tạo SVG
        svg_success = False
        gs_bin, gs_lib, gs_dll = get_ghostscript_info()
        env = os.environ.copy()
        
        # Thêm tham số --embed-bitmaps (FIX LỖI HÌNH GÃY)
        dvisvgm_args = [dvisvgm_cmd, '--pdf', '-n', '--zoom=-1', '--embed-bitmaps', pdf_file]
        
        if gs_dll and gs_lib:
            dvisvgm_args.append(f'--libgs={gs_dll}')
            env['GS_LIB'] = gs_lib
            if gs_bin: env['PATH'] = gs_bin + os.pathsep + env['PATH']
            
            # Chạy dvisvgm
            try:
                subprocess.run(dvisvgm_args, env=env, check=True, timeout=10, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
                if os.path.exists(svg_file) and os.path.getsize(svg_file) > 0:
                    svg_success = True
            except:
                svg_success = False
        
        # 5. Xử lý kết quả trả về (Ưu tiên SVG -> Fallback PDF)
        response_data = {}
        
        if svg_success:
            with open(svg_file, 'r', encoding='utf-8') as f:
                response_data['svg'] = f.read()
        else:
            # [FALLBACK] Nếu SVG lỗi, đọc PDF và trả về Base64
            # Điều này đảm bảo người dùng LUÔN thấy hình ảnh
            with open(pdf_file, 'rb') as f:
                pdf_bytes = f.read()
                response_data['pdf'] = base64.b64encode(pdf_bytes).decode('utf-8')
                response_data['is_fallback'] = True # Cờ báo hiệu đang dùng PDF
        
        cleanup_files(filename)
        return jsonify(response_data)

    except subprocess.CalledProcessError as e:
        cleanup_files(filename)
        return jsonify({'error': "Lỗi biên dịch LaTeX (Cú pháp sai)"}), 400
    except Exception as e:
        cleanup_files(filename)
        return jsonify({'error': str(e)}), 500

def cleanup_files(filename):
    for ext in ['.tex', '.pdf', '.svg', '.log', '.aux']:
        try:
            if os.path.exists(filename + ext): os.remove(filename + ext)
        except: pass

if __name__ == '__main__':
    app.run(debug=True, port=5000)