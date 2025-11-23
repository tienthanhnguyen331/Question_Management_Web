// Global variables
let topics = [];
let flatTopics = [];
let questions = [];
let currentTopicId = null;
let editingQuestionId = null;

let renderTimeouts = {}; 
// Initialize
document.addEventListener('DOMContentLoaded', function() {
    loadTopics();
    loadQuestions();
    setupQuickImport();
});

// ==========================================
// 1. TÍNH NĂNG NHẬP NHANH (QUICK IMPORT)
// ==========================================
function setupQuickImport() {
    const latexInput = document.getElementById('questionLatex');
    if (!latexInput) return;
    
    // Reset listener cũ
    const newLatexInput = latexInput.cloneNode(true);
    latexInput.parentNode.replaceChild(newLatexInput, latexInput);
    
    newLatexInput.addEventListener('input', debounce(async function() {
        const latex = this.value;
        if (!latex || !latex.trim() || !latex.includes('\\begin{ex}')) return;
        
        try {
            const response = await fetch('/api/questions/parse', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({latex_code: latex})
            });
            
            if (!response.ok) return;
            
            const parsed = await response.json();

            // Điền nội dung
            const contentInput = document.getElementById('questionContent');
            const solutionInput = document.getElementById('questionSolution');
            const typeSelect = document.getElementById('questionType');

            if (contentInput) {
                contentInput.value = parsed.content || '';
                // [FIX QUAN TRỌNG] Gọi thẳng hàm render, không chờ dispatchEvent
                renderLatex(contentInput.value, 'contentPreview');
            }
            
            if (solutionInput) {
                solutionInput.value = parsed.solution || '';
                // [FIX QUAN TRỌNG] Gọi thẳng hàm render
                renderLatex(solutionInput.value, 'solutionPreview');
            }

            // Xử lý các lựa chọn/đáp án
            if (typeSelect && parsed.question_type) {
                typeSelect.value = parsed.question_type;
                updateQuestionForm();
                
                setTimeout(() => {
                    if (parsed.question_type === 'short') {
                        const shortInput = document.getElementById('shortAnswer');
                        if (shortInput) shortInput.value = parsed.correct_answer || '';
                    } else {
                        if (parsed.choices && Array.isArray(parsed.choices)) {
                            parsed.choices.forEach((text, i) => {
                                const choiceInput = document.getElementById(`choice${i}`);
                                const checkbox = document.getElementById(`correct${i}`);
                                if (choiceInput) choiceInput.value = text;
                                if (checkbox && Array.isArray(parsed.correct_answer)) {
                                    checkbox.checked = parsed.correct_answer.includes(i);
                                }
                            });
                        }
                    }
                }, 100);
            }

        } catch (error) {
            console.error('Lỗi phân tích LaTeX:', error);
        }
    }, 800));
}

// ==========================================
// 2. HÀM VẼ LẠI FORM DỰA TRÊN LOẠI CÂU HỎI
// ==========================================
function updateQuestionForm(forceType = null) {
    // Nếu có forceType thì dùng, không thì lấy từ select box
    const questionType = forceType || document.getElementById('questionType').value;
    const container = document.getElementById('choicesContainer');
    
    if (questionType === 'TN') {
        container.innerHTML = `
            <div class="form-group">
                <label>Các lựa chọn (A, B, C, D):</label>
                <div class="choice-input-group">
                    ${[0, 1, 2, 3].map(i => `
                        <div class="choice-input-wrapper">
                            <label style="min-width: 90px; margin-top: 10px; cursor: pointer;">
                                <input type="checkbox" id="correct${i}"> Đáp án ${String.fromCharCode(65 + i)}
                            </label>
                            <textarea id="choice${i}" rows="2" class="form-control" placeholder="Nhập lựa chọn ${String.fromCharCode(65 + i)}"></textarea>
                        </div>
                    `).join('')}
                </div>
            </div>`;
    } 
    else if (questionType === 'TF') {
        container.innerHTML = `
            <div class="form-group">
                <label>Các mệnh đề (Đúng/Sai):</label>
                <div class="choice-input-group">
                    ${[0, 1, 2, 3].map(i => `
                        <div class="choice-input-wrapper">
                            <label style="min-width: 90px; margin-top: 10px; cursor: pointer; color: #d63384; font-weight: bold;">
                                <input type="checkbox" id="correct${i}"> ĐÚNG
                            </label>
                            <textarea id="choice${i}" rows="2" class="form-control" placeholder="Nhập mệnh đề ${String.fromCharCode(97 + i)}"></textarea>
                        </div>
                    `).join('')}
                </div>
            </div>`;
    } 
    else if (questionType === 'short') {
        container.innerHTML = `
            <div class="form-group">
                <label for="shortAnswer" style="color: #0d6efd;">Đáp án (LaTeX):</label>
                <input type="text" id="shortAnswer" class="form-control" placeholder="VD: 42 hoặc \\dfrac{1}{2}" required>
            </div>`;
    }
}

// ==========================================
// 2. CÁC HÀM TIỆN ÍCH (HELPER)
// ==========================================
function getTopicPlaceholder(level) {
    switch(level) {
        case 0:
            return "VD: Lớp 10, Lớp 11, Lớp 12"; // Cấp Lớp
        case 1:
            return "VD: Chương 1 - Hàm số lượng giác"; // Cấp Chương
        case 2:
            return "VD: Bài 1 - Giá trị lượng giác của góc lượng giác"; // Cấp Bài
        case 3:
            return "VD: Dạng 1 - Tìm tập xác định của hàm số"; // Cấp Dạng
        default:
            return "VD: Tên chủ đề mới";
    }
}

function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const context = this; // Lưu lại 'this' (element textarea)
        const later = () => {
            clearTimeout(timeout);
            func.apply(context, args); // Truyền lại 'this' vào hàm xử lý
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

function setupLatexPreview() {
    const contentInput = document.getElementById('questionContent');
    const solutionInput = document.getElementById('questionSolution');
    
    if (contentInput) {
        // Remove old listener nếu có
        contentInput.replaceWith(contentInput.cloneNode(true));
        const newContent = document.getElementById('questionContent');
        newContent.addEventListener('input', function() {
            renderLatex(this.value, 'contentPreview');
        });
    }
    
    if (solutionInput) {
        // Remove old listener nếu có
        solutionInput.replaceWith(solutionInput.cloneNode(true));
        const newSolution = document.getElementById('questionSolution');
        newSolution.addEventListener('input', function() {
            renderLatex(this.value, 'solutionPreview');
        });
    }
}

function renderLatex(text, previewId) {
    const previewBox = document.getElementById(previewId);
    if (!previewBox) return;

    if (!text || !text.trim()) {
        previewBox.classList.remove('show');
        previewBox.innerHTML = '';
        return;
    }
    previewBox.classList.add('show');
    
    // [FIX] Regex linh hoạt hơn (chấp nhận khoảng trắng thừa: \begin {tikzpicture})
    const tikzRegex = /\\begin\s*\{tikzpicture\}[\s\S]*?\\end\s*\{tikzpicture\}/;

    // 1. Render Toán (MathJax/Katex)
    if (!tikzRegex.test(text)) {
        previewBox.innerHTML = text; 
        if (window.renderMathInElement) {
            renderMathInElement(previewBox, {
                delimiters: [{left: "$$", right: "$$", display: true}, {left: "$", right: "$", display: false}]
            });
        }
        return;
    }

    // 2. Hiển thị Loading Placeholder
    const htmlPreview = text.replace(tikzRegex, 
        `<div class="tikz-loading" style="padding:20px; text-align:center; border:1px dashed #ccc; background:#f8f9fa; color:#0d6efd;">
            <i class="fas fa-spinner fa-spin"></i> <strong>Đang xử lý hình ảnh...</strong>
         </div>`
    );
    previewBox.innerHTML = htmlPreview;
    
    // Render toán xung quanh loading
    if (window.renderMathInElement) {
        renderMathInElement(previewBox, {
            delimiters: [{left: "$$", right: "$$", display: true}, {left: "$", right: "$", display: false}]
        });
    }

    // 3. Gọi Server vẽ hình (Debounce riêng cho từng ô)
    if (renderTimeouts[previewId]) clearTimeout(renderTimeouts[previewId]);

    renderTimeouts[previewId] = setTimeout(async () => {
        const match = text.match(tikzRegex);
        if (match) {
            const tikzCode = match[0];
            try {
                const response = await fetch('/api/render/tikz-server', {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ code: tikzCode })
                });

                const data = await response.json();
                const loadingDiv = previewBox.querySelector('.tikz-loading');
                
                if (loadingDiv) {
                    const wrapper = document.createElement('div');
                    wrapper.className = 'tikz-center';
                    wrapper.style.textAlign = 'center';
                    wrapper.style.margin = '10px 0';

                    // CASE 1: SVG (Ưu tiên)
                    if (data.svg) {
                        wrapper.innerHTML = data.svg;
                        const svg = wrapper.querySelector('svg');
                        if(svg) { 
                            svg.style.maxWidth = "100%"; 
                            svg.style.height = "auto";
                            svg.setAttribute('width', '100%');
                            svg.removeAttribute('height');
                        }
                        loadingDiv.parentNode.replaceChild(wrapper, loadingDiv);
                    } 
                    // CASE 2: PDF Fallback (Dự phòng)
                    else if (data.pdf) {
                        wrapper.innerHTML = `
                            <div style="font-size:11px; color:#666; margin-bottom:5px;">
                                ⚠️ <em>Hiển thị PDF (Do SVG lỗi)</em>
                            </div>
                            <embed src="data:application/pdf;base64,${data.pdf}#toolbar=0&navpanes=0&scrollbar=0&view=FitH" 
                                   type="application/pdf" 
                                   width="100%" 
                                   height="350px" 
                                   style="border: 1px solid #ddd; border-radius: 4px;">
                        `;
                        loadingDiv.parentNode.replaceChild(wrapper, loadingDiv);
                    }
                    // CASE 3: ERROR
                    else if (data.error) {
                        loadingDiv.innerHTML = `<div style="color:red; font-size:13px; padding:5px; border:1px dashed red;">
                            ❌ ${data.error}
                        </div>`;
                    }
                }
            } catch (e) {
                console.error(e);
                const loadingDiv = previewBox.querySelector('.tikz-loading');
                if(loadingDiv) loadingDiv.innerHTML = `<div style="color:red;">❌ Lỗi kết nối Server</div>`;
            }
        }
    }, 1000);
}
// ==========================================
// 3. LOGIC TOPIC & QUESTION (CRUD)
// ==========================================

async function loadTopics() {
    try {
        const [hierarchicalResponse, flatResponse] = await Promise.all([
            fetch('/api/topics'),
            fetch('/api/topics/flat')
        ]);
        
        topics = await hierarchicalResponse.json();
        flatTopics = await flatResponse.json();
        
        renderTopics();
        populateTopicSelects();
    } catch (error) {
        console.error('Error loading topics:', error);
    }
}

function renderTopics() {
    const topicList = document.getElementById('topicList');
    if (!topics.length) {
        topicList.innerHTML = '<p class="empty-state">Chưa có chủ đề nào</p>';
        return;
    }
    topicList.innerHTML = topics.map(topic => renderTopicTree(topic)).join('');
}

function renderTopicTree(topic, level = 0) {
    const indent = level * 15;
    const hasChildren = topic.children && topic.children.length > 0;
    let icon = 'fa-folder'; // Mặc định
    if (level === 0) icon = 'fa-graduation-cap';      // Lớp
    else if (level === 1) icon = 'fa-book';           // Chương
    else if (level === 2) icon = 'fa-file-lines';     // Bài (Mới)
    else if (level === 3) icon = 'fa-list-check';     // Dạng bài

    const isActive = currentTopicId === topic.id ? 'active' : '';
    
    let html = `
        <div class="topic-item level-${level} ${currentTopicId === topic.id ? 'active' : ''}" 
             style="margin-left: ${indent}px;" 
             onclick="selectTopic(${topic.id})">
            <div class="topic-header">
                <i class="fas ${icon}"></i>
                <span class="topic-name">${topic.name}</span>
                ${topic.question_count > 0 ? `<span class="badge-count">${topic.question_count}</span>` : ''}
            </div>
            <div class="topic-actions" onclick="event.stopPropagation()">
                ${level < 3 ? `<button class="btn btn-sm btn-success" onclick="showAddSubtopic(${topic.id}, ${level + 1})"><i class="fas fa-plus"></i></button>` : ''}
                <button class="btn btn-sm btn-danger" onclick="deleteTopic(${topic.id})"><i class="fas fa-trash"></i></button>
            </div>
        </div>
    `;
    
    if (hasChildren) {
        html += topic.children.map(child => renderTopicTree(child, level + 1)).join('');
    }
    return html;
}

function populateTopicSelects() {
    const select = document.getElementById('questionTopic');
    if (!select) return;
    
    select.innerHTML = flatTopics
        .map(topic => {
            const indent = '&nbsp;&nbsp;'.repeat(topic.level);
            return `<option value="${topic.id}">${indent}${topic.full_path}</option>`;
        }).join('');
}

// --- Question Management ---

function selectTopic(topicId) {
    currentTopicId = topicId === currentTopicId ? null : topicId;
    renderTopics(); 
    loadQuestions();
}

async function loadQuestions() {
    try {
        let url = '/api/questions?';
        if (currentTopicId) url += `topic_id=${currentTopicId}&include_children=true&`;
        
        const filterType = document.getElementById('filterType')?.value;
        if (filterType) url += `type=${filterType}`;
        
        const response = await fetch(url);
        questions = await response.json();
        renderQuestions();
    } catch (error) {
        console.error('Error loading questions:', error);
    }
}

function renderQuestions() {
    const questionList = document.getElementById('questionList');
    if (!questions.length) {
        questionList.innerHTML = `<div class="empty-state"><p>Chưa có câu hỏi nào</p></div>`;
        return;
    }
    
    questionList.innerHTML = questions.map(q => `
        <div class="question-card">
            <div class="question-header">
                <div class="question-meta">
                    <span class="badge badge-${q.question_type.toLowerCase()}">${q.question_type}</span>
                    <span class="badge" style="background:#eee">${q.topic_name}</span>
                </div>
                <div>
                    <button class="btn btn-info btn-sm" onclick="copyOneQuestion(${q.id}, this)" title="Sao chép LaTeX"><i class="fas fa-copy"></i>
                    </button>
                    <button class="btn btn-warning btn-sm" onclick="editQuestion(${q.id})"><i class="fas fa-edit"></i></button>
                    <button class="btn btn-danger btn-sm" onclick="deleteQuestion(${q.id})"><i class="fas fa-trash"></i></button>
                    
                </div>
            </div>
            <div class="question-content" id="q-content-${q.id}">${q.content}</div>
            ${renderQuestionChoices(q)}
            ${q.solution ? `<div class="solution" id="q-sol-${q.id}"><strong>Lời giải:</strong> ${q.solution}</div>` : ''}
        </div>
    `).join('');
    
    // Render Math
    questions.forEach(q => {
        renderLatex(q.content, `q-content-${q.id}`);
        if(q.solution) renderLatex(q.solution, `q-sol-${q.id}`);
        if(q.choices) q.choices.forEach((c, i) => renderLatex(c, `q-choice-${q.id}-${i}`));
        if(q.question_type === 'short') renderLatex(q.correct_answer, `q-ans-${q.id}`);
    });
}

function renderQuestionChoices(q) {
    if (q.question_type === 'short') {
        return `<div class="choices"><strong>Đáp án:</strong> <span id="q-ans-${q.id}">${q.correct_answer}</span></div>`;
    }
    
    const correct = q.correct_answer || [];
    return `<div class="choices">
        ${(q.choices || []).map((c, i) => `
            <div class="choice-item ${correct.includes(i) ? 'correct' : ''}" id="q-choice-${q.id}-${i}">
                <strong>${String.fromCharCode(65+i)}.</strong> ${c}
            </div>
        `).join('')}
    </div>`;
}

// --- Save Question Logic (ĐÃ SỬA LỖI) ---

async function saveQuestion(event) {
    event.preventDefault();
    const id = document.getElementById('questionId').value;
    const method = id ? 'PUT' : 'POST';
    const url = id ? `/api/questions/${id}` : '/api/questions';
    
    // [FIX] Khai báo biến questionType
    const questionType = document.getElementById('questionType').value;

    // [FIX] Khởi tạo đối tượng data
    const data = {
        question_type: questionType,
        content: document.getElementById('questionContent').value,
        solution: document.getElementById('questionSolution').value,
        latex_code: document.getElementById('questionLatex').value,
        topic_id: parseInt(document.getElementById('questionTopic').value),
        source: document.getElementById('questionSource').value
    };
    
    // Thu thập đáp án dựa trên loại câu hỏi
    if (questionType === 'TN' || questionType === 'TF') {
        data.choices = [];
        data.correct_answer = [];
        for (let i = 0; i < 4; i++) {
            const val = document.getElementById(`choice${i}`)?.value;
            if (val) { 
                data.choices.push(val);
                if (document.getElementById(`correct${i}`)?.checked) {
                    data.correct_answer.push(i);
                }
            }
        }
    } else if (questionType === 'short') {
        data.correct_answer = document.getElementById('shortAnswer')?.value;
    }
    
    try {
        const response = await fetch(url, { // Sử dụng url động
            method: method,                 // Sử dụng method động
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        });

        if(response.ok) {
            closeQuestionModal();
            loadQuestions();
            if(currentTopicId) loadTopics(); // Load lại số lượng câu hỏi
        } else {
            alert('Lỗi khi lưu câu hỏi');
        }
    } catch (error) {
        console.error(error);
        alert('Lỗi khi lưu câu hỏi');
    }
}

// --- Modal Functions ---

function showAddTopicModal() { 
    document.getElementById('topicModal').style.display = 'block'; 

    document.getElementById('topicForm').reset();
    document.getElementById('topicID').value = '';
    document.getElementById('topicParentId').value = '';

    // --- [CẬP NHẬT] Đặt Level = 0 và cập nhật ví dụ ---
    document.getElementById('topicLevel').value = 0; 
    document.getElementById('topicName').placeholder = getTopicPlaceholder(0);
    document.getElementById('topicModalTitle').innerText = 'Thêm Lớp mới'; // Đổi tiêu đề cho rõ
}
function closeTopicModal() { document.getElementById('topicModal').style.display = 'none'; }
function showAddSubtopic(parentId, level) {
    document.getElementById('topicForm').reset();
    document.getElementById('topicParentId').value = parentId;
    document.getElementById('topicLevel').value = level;
    document.getElementById('topicModal').style.display = 'block';

    // --- [CẬP NHẬT] Cập nhật ví dụ dựa trên level được truyền vào ---
    document.getElementById('topicName').placeholder = getTopicPlaceholder(level);
    
    // [Tùy chọn] Cập nhật tiêu đề Modal cho thân thiện
    const typeName = level === 1 ? 'Chương' : (level === 2 ? 'Bài' : 'Dạng');
    document.getElementById('topicModalTitle').innerText = `Thêm ${typeName} mới`;
    
    document.getElementById('topicModal').style.display = 'block';
}

function showAddQuestionModal() {
    document.getElementById('questionForm').reset();
    document.getElementById('questionId').value = ''; // Reset ID
    document.getElementById('questionModalTitle').innerText = 'Thêm câu hỏi mới';
    
    // Reset preview
    document.getElementById('contentPreview').classList.remove('show');
    document.getElementById('solutionPreview').classList.remove('show');
    
    // Mặc định load TN
    document.getElementById('questionType').value = 'TN';
    updateQuestionForm();
    
    if(currentTopicId)
    {
        const topicSelect = document.getElementById('questionTopic');
        if(topicSelect)
        {
            topicSelect.value = currentTopicId;
        }
    }

    document.getElementById('questionModal').style.display = 'block';
    
    // Setup listeners sau khi modal mở
    setupLatexPreview();
    //setupQuickImport();
}

function closeQuestionModal() { document.getElementById('questionModal').style.display = 'none'; }

async function deleteTopic(id) {
    if(confirm('Xóa chủ đề này?')) {
        await fetch(`/api/topics/${id}`, {method: 'DELETE'});
        loadTopics();
        if(currentTopicId === id) {
            currentTopicId = null;
            loadQuestions();
        }
    }
}

async function deleteQuestion(id) {
    if(confirm('Xóa câu hỏi này?')) {
        await fetch(`/api/questions/${id}`, {method: 'DELETE'});
        loadQuestions();
        loadTopics();
    }
}

// Hàm hỗ trợ copy dự phòng (cho trường hợp không có bảo mật HTTPS)
function fallbackCopyTextToClipboard(text) {
    var textArea = document.createElement("textarea");
    textArea.value = text;
    
    // Đảm bảo textarea không hiển thị làm vỡ giao diện
    textArea.style.top = "0";
    textArea.style.left = "0";
    textArea.style.position = "fixed";

    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();

    try {
        var successful = document.execCommand('copy');
        document.body.removeChild(textArea);
        return successful;
    } catch (err) {
        document.body.removeChild(textArea);
        return false;
    }
}

async function copyOneQuestion(id, btnElement) {
    // 1. Lưu trạng thái cũ
    const originalContent = btnElement.innerHTML;
    
    // 2. Hiển thị loading
    btnElement.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
    btnElement.disabled = true;

    try {
        // 3. Gọi API lấy nội dung LaTeX
        const response = await fetch('/api/questions/export', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ question_ids: [id] })
        });

        if (!response.ok) throw new Error('Lỗi kết nối server');

        const data = await response.json();
        const textToCopy = data.latex;

        // 4. Thực hiện Copy (Ưu tiên cách mới, nếu lỗi dùng cách cũ)
        let success = false;
        
        if (navigator.clipboard && window.isSecureContext) {
            // Cách hiện đại (Chrome, Edge mới, HTTPS, localhost)
            try {
                await navigator.clipboard.writeText(textToCopy);
                success = true;
            } catch (err) {
                console.warn("Clipboard API thất bại, chuyển sang fallback", err);
                success = fallbackCopyTextToClipboard(textToCopy);
            }
        } else {
            // Cách cũ (Cho HTTP thường, trình duyệt cũ)
            success = fallbackCopyTextToClipboard(textToCopy);
        }

        // 5. Xử lý kết quả
        if (success) {
            btnElement.innerHTML = '<i class="fas fa-check"></i>';
            btnElement.classList.remove('btn-info');
            btnElement.classList.add('btn-success');

            setTimeout(() => {
                btnElement.innerHTML = '<i class="fas fa-copy"></i>'; // Trả lại icon copy
                btnElement.classList.remove('btn-success');
                btnElement.classList.add('btn-info');
                btnElement.disabled = false;
            }, 2000);
        } else {
            throw new Error("Trình duyệt chặn quyền Copy");
        }

    } catch (error) {
        console.error("Copy error:", error);
        alert('Lỗi: ' + error.message + '\nHãy thử bôi đen và nhấn Ctrl+C thủ công.');
        
        // Quan trọng: Trả lại trạng thái nút ngay lập tức nếu lỗi
        btnElement.innerHTML = '<i class="fas fa-copy"></i>'; // Trả lại icon cũ (hoặc originalContent)
        btnElement.disabled = false;
    }
}

// Close modals on outside click
window.onclick = function(event) {
    if (event.target.classList.contains('modal')) {
        event.target.style.display = 'none';
    }
}

async function editQuestion(id) {
    try {
        const response = await fetch(`/api/questions/${id}`);
        const q = await response.json();
        
        // 1. Mở modal và reset form
        document.getElementById('questionModalTitle').innerText = 'Cập nhật câu hỏi';
        document.getElementById('questionId').value = q.id; 
        document.getElementById('questionForm').reset();
        
        // 2. Điền thông tin cơ bản
        document.getElementById('questionTopic').value = q.topic_id;
        document.getElementById('questionSource').value = q.source || '';
        document.getElementById('questionContent').value = q.content;
        document.getElementById('questionSolution').value = q.solution || '';
        document.getElementById('questionLatex').value = q.latex_code || '';
        
        // Trigger preview
        document.getElementById('questionContent').dispatchEvent(new Event('input'));
        document.getElementById('questionSolution').dispatchEvent(new Event('input'));

        // 3. Xử lý phần Lựa chọn/Đáp án
        const typeSelect = document.getElementById('questionType');
        typeSelect.value = q.question_type;
        
        updateQuestionForm();

        setTimeout(() => {
            if (q.question_type === 'short') {
                document.getElementById('shortAnswer').value = q.correct_answer;
            } else {
                if (q.choices && q.choices.length > 0) {
                    q.choices.forEach((text, i) => {
                        const input = document.getElementById(`choice${i}`);
                        const chk = document.getElementById(`correct${i}`);
                        if (input) input.value = text;
                        if (chk) chk.checked = q.correct_answer.includes(i);
                    });
                }
            }
        }, 50);

        document.getElementById('questionModal').style.display = 'block';
        
    } catch (e) {
        console.error(e);
        alert('Không tải được câu hỏi');
    }
}

// ==========================================
// BỔ SUNG: CÁC HÀM QUẢN LÝ CHỦ ĐỀ (TOPIC)
// ==========================================

// 1. Hàm tìm chủ đề trong cây thư mục (đệ quy)
// Hàm này cần thiết để nút "Sửa" biết đang sửa chủ đề nào
function findTopicById(id, list) {
    for (const topic of list) {
        if (topic.id === id) return topic;
        if (topic.children) {
            const found = findTopicById(id, topic.children);
            if (found) return found;
        }
    }
    return null;
}

// 2. Hàm mở modal để Sửa chủ đề
function editTopic(topicId) {
    const topic = findTopicById(topicId, topics);
    if (!topic) return;
    
    document.getElementById('topicModalTitle').textContent = 'Chỉnh sửa chủ đề';
    
    // Điền dữ liệu cũ vào Form
    document.getElementById('topicId').value = topic.id;
    document.getElementById('topicName').value = topic.name;

    // --- [CẬP NHẬT] Cập nhật placeholder theo level hiện tại của topic ---
    document.getElementById('topicName').placeholder = getTopicPlaceholder(topic.level);
    
    document.getElementById('topicDescription').value = topic.description || '';
    document.getElementById('topicParentId').value = topic.parent_id || '';
    document.getElementById('topicLevel').value = topic.level;
    
    // Nếu bạn đã thêm trường order trong HTML thì dùng dòng dưới, không thì bỏ qua
    const orderInput = document.getElementById('topicOrder');
    if(orderInput) orderInput.value = topic.order || 0;
    
    document.getElementById('topicModal').style.display = 'block';
}

// 3. Hàm Lưu chủ đề (Tạo mới hoặc Cập nhật)
async function saveTopic(event) {
    event.preventDefault();
    
    const topicId = document.getElementById('topicId').value;
    
    // Thu thập dữ liệu từ Form
    const data = {
        name: document.getElementById('topicName').value,
        description: document.getElementById('topicDescription').value,
        parent_id: document.getElementById('topicParentId').value || null,
        level: parseInt(document.getElementById('topicLevel').value)
    };

    // Nếu bạn đã thêm trường order trong HTML thì dùng dòng dưới
    const orderInput = document.getElementById('topicOrder');
    if(orderInput) {
        data.order = parseInt(orderInput.value) || 0;
    }
    
    try {
        const url = topicId ? `/api/topics/${topicId}` : '/api/topics';
        const method = topicId ? 'PUT' : 'POST';
        
        const response = await fetch(url, {
            method: method,
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        });
        
        if (response.ok) {
            closeTopicModal();
            loadTopics(); // Load lại cây thư mục
            
            // Nếu đang xem đúng chủ đề vừa sửa, load lại câu hỏi để cập nhật tên
            if (currentTopicId && (currentTopicId == topicId || !topicId)) {
                loadQuestions();
            }
        } else {
            alert('Lỗi khi lưu chủ đề (Backend trả về lỗi)');
        }
    } catch (error) {
        console.error('Error saving topic:', error);
        alert('Lỗi kết nối khi lưu chủ đề');
    }
}

// ==========================================
// TÍNH NĂNG NHẬP HÀNG LOẠT (BULK IMPORT)
// ==========================================

function showImportModal() {
    // 1. Đổ dữ liệu chủ đề vào Select Box
    const select = document.getElementById('importTopic');
    if (select && flatTopics.length > 0) {
        select.innerHTML = flatTopics.map(topic => {
            const indent = '&nbsp;&nbsp;'.repeat(topic.level * 2);
            return `<option value="${topic.id}">${indent}${topic.name}</option>`;
        }).join('');
        
        // 2. Tự động chọn chủ đề đang xem
        if (currentTopicId) {
            select.value = currentTopicId;
        }
    }

    // 3. Reset form
    document.getElementById('importContent').value = '';
    document.getElementById('importSource').value = '';
    
    document.getElementById('importModal').style.display = 'block';
}

function closeImportModal() {
    document.getElementById('importModal').style.display = 'none';
}

async function submitImport(event) {
    event.preventDefault();
    
    const btn = document.getElementById('btnImportSave');
    const originalText = btn.innerHTML;
    
    // UI Loading
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang xử lý...';

    const data = {
        topic_id: parseInt(document.getElementById('importTopic').value),
        content: document.getElementById('importContent').value,
        source: document.getElementById('importSource').value
    };

    try {
        const response = await fetch('/api/questions/import', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(data)
        });

        const result = await response.json();

        if (response.ok) {
            alert(`✅ Đã nhập thành công ${result.count} câu hỏi!`);
            closeImportModal();
            
            // Refresh dữ liệu nếu cần
            if (currentTopicId == data.topic_id) {
                loadQuestions();
            }
            loadTopics(); 
        } else {
            alert('❌ Lỗi: ' + (result.message || 'Không xác định'));
        }
    } catch (error) {
        console.error(error);
        alert('❌ Lỗi kết nối server');
    } finally {
        btn.disabled = false;
        btn.innerHTML = originalText;
    }
}

// ==========================================
// TÍNH NĂNG XUẤT LATEX (EXPORT)
// ==========================================

async function exportQuestions() {
    // Lấy danh sách ID của các câu hỏi ĐANG HIỂN THỊ trong biến toàn cục 'questions'
    // Điều này giúp tính năng Export tôn trọng bộ lọc hiện tại (Topic, Type)
    const currentIds = questions.map(q => q.id);

    if (currentIds.length === 0) {
        alert("Không có câu hỏi nào để xuất!");
        return;
    }

    // Hiển thị trạng thái đang tải (nếu muốn UX tốt hơn)
    const exportBtn = document.querySelector('.btn-info'); // Nút export
    const originalText = exportBtn.innerHTML;
    exportBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Đang xuất...';
    exportBtn.disabled = true;

    try {
        const response = await fetch('/api/questions/export', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ question_ids: currentIds })
        });

        if (!response.ok) throw new Error('Lỗi Server');

        const data = await response.json();
        
        // Điền dữ liệu vào Textarea trong Modal
        document.getElementById('exportLatex').value = data.latex;
        
        // Mở Modal
        document.getElementById('exportModal').style.display = 'block';

    } catch (error) {
        console.error('Export error:', error);
        alert('Có lỗi xảy ra khi xuất dữ liệu.');
    } finally {
        // Trả lại trạng thái nút bấm
        exportBtn.innerHTML = originalText;
        exportBtn.disabled = false;
    }
}

// Hàm đóng Modal Export
function closeExportModal() {
    document.getElementById('exportModal').style.display = 'none';
}

// Hàm Copy vào Clipboard
function copyLatex() {
    const copyText = document.getElementById("exportLatex");
    
    // Chọn nội dung
    copyText.select();
    copyText.setSelectionRange(0, 99999); // Hỗ trợ mobile

    // Thực hiện copy
    navigator.clipboard.writeText(copyText.value)
        .then(() => {
            // Có thể dùng Toast hoặc Alert nhỏ
            const btn = document.querySelector('#exportModal .btn-primary');
            const originalText = btn.innerHTML;
            btn.innerHTML = '<i class="fas fa-check"></i> Đã sao chép!';
            btn.classList.replace('btn-primary', 'btn-success');
            
            setTimeout(() => {
                btn.innerHTML = originalText;
                btn.classList.replace('btn-success', 'btn-primary');
            }, 2000);
        })
        .catch(err => {
            console.error('Không thể sao chép', err);
            alert('Lỗi: Không thể sao chép tự động. Hãy bôi đen và nhấn Ctrl+C.');
        });
}