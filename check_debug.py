import subprocess
import os
import shutil

# Code TikZ gây lỗi của bạn
latex_code = r"""
\documentclass[tikz,border=2mm]{standalone}
\usepackage[utf8]{inputenc}
\usepackage[T5]{fontenc}
\usepackage{tkz-euclide} 
\usetikzlibrary{calc}
\begin{document}
    		\begin{tikzpicture}[scale=2, line cap=round, line join=round, font = \footnotesize]

			% Dinh nghia 3 dinh A, B, C
			\coordinate (A) at (1, {sqrt(3)});
			\coordinate (B) at (0, 0);
			\coordinate (C) at (2, 0);
			% Ve tam giac ABC
			\draw[thick] (A) -- (B) -- (C) -- cycle;
			\node[above=2pt] at (A) {$A$};
			\node[left=2pt] at (B) {$B$};
			\node[right=2pt] at (C) {$C$};
			
			% Dinh nghia trung diem A1, B1, C1
			\coordinate (A1) at ($(B)!.5!(C)$);
			\coordinate (B1) at ($(A)!.5!(C)$);
			\coordinate (C1) at ($(A)!.5!(B)$);
			% Ve 3 tam giac ngoai cung (lop 1)
			\draw[fill=cyan, opacity=0.6] (A) -- (C1) -- (B1) -- cycle;
			\draw[fill=cyan, opacity=0.6] (B) -- (A1) -- (C1) -- cycle;
			\draw[fill=cyan, opacity=0.6] (C) -- (A1) -- (B1) -- cycle;
			\node[below=2pt] at (A1) {$A_1$};
			\node[right=2pt] at (B1) {$B_1$};
			\node[left=2pt] at (C1) {$C_1$};
			
			% Dinh nghia trung diem A2, B2, C2
			\coordinate (A2) at ($(B1)!.5!(C1)$);
			\coordinate (B2) at ($(A1)!.5!(C1)$);
			\coordinate (C2) at ($(A1)!.5!(B1)$);
			% Ve 3 tam giac lop 2
			\draw[fill=yellow, opacity=0.8] (A1) -- (B2) -- (C2) -- cycle;
			\draw[fill=yellow, opacity=0.8] (B1) -- (A2) -- (C2) -- cycle;
			\draw[fill=yellow, opacity=0.8] (C1) -- (A2) -- (B2) -- cycle;
			\node[above=1pt] at (A2) {$A_2$};
			\node[left=1pt] at (B2) {$B_2$};
			\node[right=1pt] at (C2) {$C_2$};
			
		\end{tikzpicture}
\end{document}
"""

def test_compile():
    print("-" * 30)
    print("ĐANG KIỂM TRA MÔI TRƯỜNG...")
    
    # 1. Tìm pdflatex
    pdflatex = shutil.which('pdflatex') or r"D:\LaTeX\miktex\bin\x64\pdflatex.exe"
    if not os.path.exists(pdflatex):
        print(f"❌ LỖI: Không tìm thấy pdflatex tại {pdflatex}")
        return
    print(f"✅ Tìm thấy pdflatex: {pdflatex}")

    # 2. Tìm dvisvgm
    dvisvgm = shutil.which('dvisvgm') or pdflatex.replace('pdflatex.exe', 'dvisvgm.exe')
    if not os.path.exists(dvisvgm):
        print(f"❌ LỖI: Không tìm thấy dvisvgm")
        return
    print(f"✅ Tìm thấy dvisvgm: {dvisvgm}")

    # 3. Tìm Ghostscript (QUAN TRỌNG)
    gs = shutil.which('gswin64c') or shutil.which('gs')
    if gs:
        print(f"✅ Tìm thấy Ghostscript: {gs}")
    else:
        print("⚠️ CẢNH BÁO: Không tìm thấy Ghostscript (gswin64c). dvisvgm có thể tạo ảnh trắng!")

    # 4. Chạy thử
    print("\nĐANG CHẠY THỬ BIÊN DỊCH...")
    with open("debug_test.tex", "w", encoding="utf-8") as f:
        f.write(latex_code)

    try:
        # Bước 1: PDF
        subprocess.run([pdflatex, "-interaction=nonstopmode", "debug_test.tex"], check=True)
        print("✅ Tạo PDF thành công.")

        # Bước 2: SVG (In lỗi ra màn hình để xem)
        # Thêm --libgs=NULL để ép dvisvgm tự tìm hoặc báo lỗi
        cmd = [dvisvgm, "--pdf", "-n", "--zoom=-1", "debug_test.pdf"]
        process = subprocess.run(cmd, capture_output=True, text=True)
        
        if process.returncode == 0:
            print("✅ Tạo SVG thành công.")
            print(f"Dung lượng SVG: {os.path.getsize('debug_test.svg')} bytes")
        else:
            print("❌ LỖI DVISVGM:")
            print(process.stderr)

    except Exception as e:
        print(f"❌ LỖI: {e}")

if __name__ == "__main__":
    test_compile()