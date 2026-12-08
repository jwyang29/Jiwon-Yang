#!/usr/bin/env python3
"""
CV PDF 생성기 (한국어판), jwyang29.github.io/Jiwon-Yang
========================================================
영문판 scripts/make_cv.py 와 같은 판형과 색을 쓰되 세 가지가 다르다.

  1. 전부 한국어
  2. 수강 과목과 학점(GPA) 항목 없음
  3. 전시 섹션을 크게 늘리고 학력 바로 뒤로 올림
  4. 어투는 평서체(~한다, ~하였다)와 명사형 종결. 합쇼체(~합니다, ~했습니다)는
     이력서가 아니라 자기소개서로 읽히므로 쓰지 않는다. 역할은 '역할:' 라벨로 뗀다.

내용을 고치려면 아래 story 부분의 텍스트를 바꾼 뒤 다시 실행:

    ./.venv-cv/bin/python scripts/make_cv_ko.py     # 레포 루트에서

출력: public/projects/cv-ko.pdf

주의: Pretendard 에는 이탤릭 페이스가 없어서 <i> 는 Helvetica-Oblique 로
넘어간다. 그 폰트에는 한글이 없으므로 한국어 문장에는 절대 <i> 를 쓰지 말 것.
영문 논문 제목에만 쓴다.
"""
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (BaseDocTemplate, Frame, PageTemplate, Paragraph,
                                Spacer, Table, TableStyle, HRFlowable, KeepTogether)
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import os

_FONTS = os.path.join(os.path.dirname(__file__), 'fonts')

pdfmetrics.registerFont(TTFont('NotoSansKR', os.path.join(_FONTS, 'NotoSansKR.ttf')))
pdfmetrics.registerFont(TTFont('Pretendard',      os.path.join(_FONTS, 'Pretendard-Regular.ttf')))
pdfmetrics.registerFont(TTFont('Pretendard-Bold', os.path.join(_FONTS, 'Pretendard-Bold.ttf')))
pdfmetrics.registerFontFamily('Pretendard',
                              normal='Pretendard', bold='Pretendard-Bold',
                              italic='Helvetica-Oblique', boldItalic='Helvetica-BoldOblique')

# 포트폴리오 덱과 같은 색: 아이보리 바탕, 남색 본문, 호박색 구분선.
INK    = HexColor('#12325c')
PAPER  = HexColor('#f8f7f4')
ACCENT = HexColor('#f09330')
RULE   = HexColor('#245da1')
GRAY   = HexColor('#6b7f99')

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'projects', 'cv-ko.pdf')


def bg(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(PAPER)
    canvas.rect(0, 0, A4[0], A4[1], fill=1, stroke=0)
    canvas.setStrokeColor(RULE)
    canvas.setLineWidth(0.4)
    canvas.line(18 * mm, 13 * mm, A4[0] - 18 * mm, 13 * mm)
    canvas.setFillColor(GRAY)
    canvas.setFont('Pretendard', 7.2)
    canvas.drawString(18 * mm, 9 * mm, '양지원  CV')
    canvas.drawRightString(A4[0] - 18 * mm, 9 * mm, str(doc.page))
    canvas.restoreState()


doc = BaseDocTemplate(OUT, pagesize=A4,
    leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=18 * mm)
frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id='f')
doc.addPageTemplates([PageTemplate(id='p', frames=[frame], onPage=bg)])

S = dict(
  name=ParagraphStyle('name', fontName='Pretendard-Bold', fontSize=25, leading=30, textColor=INK),
  sub=ParagraphStyle('sub', fontName='Pretendard-Bold', fontSize=9, leading=13.5, textColor=INK, spaceBefore=3),
  contact=ParagraphStyle('contact', fontName='Pretendard', fontSize=8.5, leading=12.5, textColor=GRAY, spaceBefore=4),
  section=ParagraphStyle('section', fontName='Pretendard-Bold', fontSize=10.8, leading=14.5, textColor=INK, spaceBefore=18, spaceAfter=3),
  item=ParagraphStyle('item', fontName='Pretendard-Bold', fontSize=9.9, leading=14.8, textColor=INK, spaceBefore=10),
  body=ParagraphStyle('body', fontName='Pretendard', fontSize=9.4, leading=15, textColor=INK, spaceBefore=3),
  bullet=ParagraphStyle('bullet', fontName='Pretendard', fontSize=9.4, leading=15, textColor=INK,
                        leftIndent=12, bulletIndent=2, spaceBefore=3,
                        bulletFontName='Pretendard', bulletFontSize=5.5,
                        bulletColor=ACCENT),
  small=ParagraphStyle('small', fontName='Pretendard', fontSize=8.6, leading=13.6, textColor=GRAY,
                       leftIndent=12, spaceBefore=3),
)


def sec(title):
    return [Paragraph(title, S['section']),
            HRFlowable(width='100%', thickness=1.1, color=ACCENT, spaceBefore=2, spaceAfter=5)]


def B(text):
    return Paragraph(text, S['bullet'], bulletText='●')


def D(text):
    """날짜. 제목 옆에 회색 작은 글씨로 붙는다."""
    return f'&nbsp;<font name="Pretendard" size="8.6" color="#6b7f99">{text}</font>'


def note(text):
    """불릿 아래 붙는 회색 보조 줄. 한글이 들어가므로 이탤릭을 쓰지 않는다."""
    return Paragraph(f'<font color="#6b7f99">{text}</font>', S['small'])


story = []

# ══ 머리말 ════════════════════════════════════════════════════════════════════
story.append(Paragraph('양지원&nbsp;&nbsp;<font name="Pretendard" size="15">JIWON YANG</font>', S['name']))
story.append(Paragraph('정서 컴퓨팅과 다감각 인터랙션&nbsp;&nbsp;|&nbsp;&nbsp;HCI', S['sub']))
story.append(Paragraph(
  'jwyang29@snu.ac.kr &nbsp;|&nbsp; '
  '포트폴리오: <link href="https://jiwon-yang.com" color="#245da1">jiwon-yang.com</link> &nbsp;|&nbsp; '
  'GitHub: <link href="https://github.com/jwyang29" color="#245da1">github.com/jwyang29</link>', S['contact']))
story.append(Spacer(1, 2))

# ══ 소개 ══════════════════════════════════════════════════════════════════════
# 제목 없이 본문만. 섹션 제목이 주던 윗여백을 Spacer 로 대신한다.
story.append(Spacer(1, 11))
story.append(Paragraph(
  '<b>정서 컴퓨팅</b>, <b>다감각 인터랙션</b>, <b>HCI</b>가 교차하는 영역에서 작업한다. '
  '말로 옮기기 어려운 감각 경험, 특히 소리와 촉각을 개인에 맞춘 다른 감각의 표현으로 번역하며, '
  '사람이 개입하는 기계학습과 피지컬 컴퓨팅을 방법으로 쓴다. 주관적 지각과 계산 시스템을 잇는 '
  '인터페이스, 그중에서도 접근성과 창작 표현에 닿는 영역을 탐구한다.', S['body']))

# ══ 학력 ══════════════════════════════════════════════════════════════════════
story += sec('학력')
story.append(Paragraph('서울대학교 미술대학 디자인과, 산업디자인 전공' + D('2023.03 ~ 2028.02 졸업 예정'), S['item']))
story.append(Paragraph('시드니대학교 교환학생, 인터랙션 디자인' + D('2024년 2학기'), S['item']))
story.append(Paragraph('서울대학교 마이크로디그리 2개 과정 이수 중' + D('2027년 수료 예정'), S['item']))
story.append(B('<b>컴퓨테이셔널 디자인</b> (입문 과정, 12학점)'))
story.append(B('<b>인지 컴퓨팅 및 인간 인터랙티브 AI</b> (심화 과정, 12학점)'))
story.append(note('빅데이터 혁신융합사업단 주관'))

# ══ 전시 ══════════════════════════════════════════════════════════════════════
story += sec('전시')

story.append(Paragraph(
  '〈Playground: A Line Between Us〉, SIGGRAPH Asia 2026 Art Gallery'
  + D('2026.12.1 ~ 12.4'), S['item']))
story.append(note('역할: 컨셉, 인터랙션 설계, 센서 시스템 구현, 제작. 전시 기간 나흘 현장 상주 및 관객 운영'))

story.append(Paragraph('광주미디어아트플랫폼(GMAP) 전시' + D('2026.12 예정, 광주'), S['item']))
story.append(note('역할: 하드웨어 설계 및 제작'))

story.append(Paragraph('인천아트플랫폼 단체전' + D('2026.12 예정, 인천'), S['item']))
story.append(note('역할: 오브제 제작'))

story.append(Paragraph(
  '〈BOO탐사대〉 어린이 창의력 워크숍과 전시, 서울대학교 문화예술원 파워플랜트'
  + D('2026.10, 서울'), S['item']))

# ══ 연구 경력 ═════════════════════════════════════════════════════════════════
story += sec('연구 경력')
story.append(Paragraph('KAIST ASC Lab, 학부 인턴' + D('2026.09 ~ 현재'), S['item']))

story.append(Paragraph('학생 자율 연구, 연구 책임 및 제1저자' + D('2026.02 ~ 2026.07'), S['item']))
story.append(Paragraph(
  '<i>"Beyond Parentheses: Personalizing Graphical Sound Captions through Interactive Machine Learning"</i>',
  S['body']))

story.append(Paragraph('서울대학교 의료인공지능 연구실(IMSI), 학부 연구 인턴' + D('2026.02 ~ 2026.08'), S['item']))
story.append(B('의료 영상 모델과 과제를 PyTorch로 구현하고 실험하였다.'))
story.append(B('의료 영상 연구의 데이터 시각화와 논문 도판 설계를 담당. 디자인과 기계학습 사이를 잇는 작업.'))

# ══ 논문 및 투고 ══════════════════════════════════════════════════════════════
pubs = [
 ('Anna Jung, Kyeonghun Kim, Youngung Han, Eunseob Choi, <b>Jiwon Yang</b>, Ken Ying-Kai Liao, Hyuk-Jae Lee, '
  'Nam-Joon Kim. "ProsMAE: Multi-Source MAE Pretraining for ISUP Grade Classification." '
  '<b>IEEE APCCAS 2026 포스터 세션 채택.</b>',
  '기여: 데이터 시각화 및 도판 설계'),
 ('Kyeonghun Kim, Jaehyung Park, Youngung Han, Anna Jung, Seongbin Park, Sumin Lee, <b>Jiwon Yang</b>, et al. '
  '"MATHENA: Mamba-based Architectural Tooth Hierarchical Estimator and Holistic Evaluation Network for Anatomy." '
  'arXiv preprint arXiv:2604.00537, 2026. '
  '<link href="https://arxiv.org/abs/2604.00537" color="#245da1">arxiv.org/abs/2604.00537</link>',
  '기여: 연구 설계 보조, 논문 작성, 도판 설계'),
]
# 인용과 기여 줄이 페이지 경계에서 갈라지면 기여 줄만 혼자 넘어간다. 그리고
# 섹션 제목만 앞 장 바닥에 남지 않도록 첫 항목까지 함께 묶는다.
entries = [KeepTogether([B(cite), note(contrib)]) for cite, contrib in pubs]
story.append(KeepTogether(sec('논문 및 투고') + entries[:1]))
story += entries[1:]

# ══ 강의 ══════════════════════════════════════════════════════════════════════
story.append(KeepTogether(sec('강의') + [
  Paragraph('CIT Code Academy, AI 디자인 강사' + D('2023 ~ 현재'), S['item']),
  B('10학년부터 12학년까지 10명 이상의 학생에게 AI 디자인을 3년째 가르치고 있다.'),
  B('UN 산하 ITU의 <b>AI Skills Coalition</b>(AI for Good) 파트너 기관.'),
]))

# ══ 기술 ══════════════════════════════════════════════════════════════════════
story += sec('기술')
skills = [
  ('디자인 (2D)',   'Photoshop, Illustrator, After Effects, Figma'),
  ('디자인 (3D)',   'Rhino, Blender, Fusion 360'),
  ('기계학습 / AI', 'PyTorch (모델 학습), 생성형 AI (Diffusion Models)'),
  ('컴퓨터 비전',   'OpenCV'),
  ('피지컬 컴퓨팅', 'Arduino, ESP 시리즈, 센서, 액추에이터 제어'),
  ('XR / 그래픽스', 'Unity 기반 XR, WebGL / Three.js'),
  ('웹',            'HTML, CSS, JavaScript'),
  ('데이터 시각화', 'matplotlib, Tableau'),
]
rows = [[Paragraph(f'<font name="Pretendard-Bold" size="8.2">{k}</font>', S['body']),
         Paragraph(v, S['body'])] for k, v in skills]
t = Table(rows, colWidths=[42 * mm, None])
t.setStyle(TableStyle([
  ('VALIGN', (0, 0), (-1, -1), 'TOP'),
  ('TOPPADDING', (0, 0), (-1, -1), 1.5),
  ('BOTTOMPADDING', (0, 0), (-1, -1), 1.5),
  ('LEFTPADDING', (0, 0), (-1, -1), 0),
]))
story.append(t)

# ══ 활동 ══════════════════════════════════════════════════════════════════════
story += sec('활동')
story.append(B('XREAL (서울대 기반 XR 연합학회), 디자인 총괄, 2025년 여름 ~ 2026년 여름'))
story.append(B('서울대학교 디자인 연합(SNU Design Alliance), 회원, 2025'))
story.append(B('ISEA 2025, 학생 자원활동가, 2025'))
story.append(B('광주디자인비엔날레 Student Challenge, 2025'))

# ══ 자격 및 어학 ══════════════════════════════════════════════════════════════
story += sec('자격 및 어학')
story.append(B('NVIDIA DLI, Generative AI with Diffusion Models, 2025'))
story.append(B('IELTS, Overall 7.5, 2024'))

doc.build(story)
print(f'생성 완료: {os.path.abspath(OUT)}')
