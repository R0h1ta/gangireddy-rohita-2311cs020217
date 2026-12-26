from __future__ import annotations

import html
import io
import re

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    HRFlowable,
    Paragraph,
    Preformatted,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

NAVY = colors.HexColor("#1F2A5C")
NAVY_LIGHT = colors.HexColor("#EEF1F8")
AMBER = colors.HexColor("#F2B632")
AMBER_LIGHT = colors.HexColor("#FDF3D7")
SLATE_TEXT = colors.HexColor("#334155")
SLATE_MUTED = colors.HexColor("#64748B")
SLATE_BORDER = colors.HexColor("#CBD5E1")
CODE_BG = colors.HexColor("#0F172A")
CODE_FG = colors.HexColor("#E2E8F0")

_UNICODE_MAP = str.maketrans(
    {
        "\u2018": "'",
        "\u2019": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u2013": "-",
        "\u2014": "-",
        "\u2026": "...",
        "\u2022": "*",
        "\u2192": "->",
        "\u2190": "<-",
        "\u2194": "<->",
        "\u2197": "",
        "\u2264": "<=",
        "\u2265": ">=",
        "\u2260": "!=",
        "\u2248": "~",
        "\u221e": "inf",
        "\u2208": "in",
        "\u2209": "not in",
        "\u00d7": "x",
        "\u00f7": "/",
        "\u00b7": "-",
        "\u2713": "[x]",
        "\u2714": "[x]",
        "\u2717": "[ ]",
        "\u2500": "-",
        "\u2501": "-",
        "\u2502": "|",
        "\u2503": "|",
        "\u250c": "+",
        "\u2510": "+",
        "\u2514": "+",
        "\u2518": "+",
        "\u251c": "+",
        "\u2524": "+",
        "\u252c": "+",
        "\u2534": "+",
        "\u253c": "+",
        "\u25bc": "v",
        "\u25b2": "^",
        "\u25ba": ">",
        "\u25c4": "<",
        "\u00a0": " ",
    }
)


def _clean_text(s: str) -> str:
    """Normalize unsupported glyphs to latin-1 safe characters so Helvetica/Courier never draw boxes."""
    s = s.translate(_UNICODE_MAP)
    return s.encode("latin-1", "ignore").decode("latin-1")


def _inline_to_xml(text: str) -> str:
    """Converts safe Markdown inline syntax (links, bold, italic, inline code) to ReportLab XML."""
    pattern = re.compile(r"(\[[^\]]+\]\(https?://[^\s)]+\)|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)")
    parts: list[str] = []
    pos = 0
    for m in pattern.finditer(text):
        if m.start() > pos:
            parts.append(html.escape(_clean_text(text[pos : m.start()])))
        tok = m.group(0)
        link_m = re.match(r"^\[([^\]]+)\]\((https?://[^\s)]+)\)$", tok)
        if link_m:
            label = html.escape(_clean_text(link_m.group(1)))
            url = html.escape(link_m.group(2), quote=True)
            parts.append(f'<a href="{url}" color="#1F2A5C"><u>{label}</u></a>')
        elif tok.startswith("**") and tok.endswith("**"):
            parts.append(f'<b>{html.escape(_clean_text(tok[2:-2]))}</b>')
        elif tok.startswith("`") and tok.endswith("`"):
            parts.append(
                f'<font name="Courier" color="#1F2A5C">{html.escape(_clean_text(tok[1:-1]))}</font>'
            )
        elif tok.startswith("*") and tok.endswith("*"):
            parts.append(f'<i>{html.escape(_clean_text(tok[1:-1]))}</i>')
        pos = m.end()
    if pos < len(text):
        parts.append(html.escape(_clean_text(text[pos:])))
    return "".join(parts)


def build_material_pdf(
    *,
    title: str,
    topic: str,
    course_code: str,
    course_title: str,
    description: str,
    markdown_content: str,
) -> bytes:
    """Renders course study notes Markdown into a clean, styled LearnLens PDF handout."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title=_clean_text(title),
        author="LearnLens",
    )

    styles = getSampleStyleSheet()
    eyebrow_style = ParagraphStyle(
        "Eyebrow",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=8.5,
        textColor=colors.HexColor("#B45309"),
        spaceAfter=4,
    )
    title_style = ParagraphStyle(
        "DocTitle",
        parent=styles["Title"],
        fontName="Helvetica-Bold",
        fontSize=20,
        leading=24,
        textColor=NAVY,
        alignment=0,
        spaceAfter=6,
    )
    meta_style = ParagraphStyle(
        "DocMeta",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9.5,
        textColor=SLATE_MUTED,
        spaceAfter=8,
    )
    h1_style = ParagraphStyle(
        "H1",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=15,
        leading=19,
        textColor=NAVY,
        spaceBefore=12,
        spaceAfter=6,
    )
    h2_style = ParagraphStyle(
        "H2",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=12.5,
        leading=16,
        textColor=NAVY,
        spaceBefore=11,
        spaceAfter=4,
    )
    h3_style = ParagraphStyle(
        "H3",
        parent=styles["Heading3"],
        fontName="Helvetica-Bold",
        fontSize=10.5,
        leading=14,
        textColor=NAVY,
        spaceBefore=8,
        spaceAfter=3,
    )
    body_style = ParagraphStyle(
        "Body",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9.5,
        leading=14,
        textColor=SLATE_TEXT,
        spaceAfter=5,
    )
    bullet_style = ParagraphStyle(
        "Bullet",
        parent=body_style,
        leftIndent=14,
        firstLineIndent=-8,
        spaceAfter=3,
    )
    code_style = ParagraphStyle(
        "Code",
        parent=styles["Code"],
        fontName="Courier",
        fontSize=7.8,
        leading=10.5,
        textColor=CODE_FG,
    )
    quote_style = ParagraphStyle(
        "Quote",
        parent=body_style,
        fontSize=9.2,
        leading=13,
        textColor=colors.HexColor("#1E293B"),
        spaceAfter=2,
    )
    th_style = ParagraphStyle(
        "TH",
        parent=body_style,
        fontName="Helvetica-Bold",
        fontSize=8.5,
        leading=11.5,
        textColor=NAVY,
        spaceAfter=0,
    )
    td_style = ParagraphStyle(
        "TD",
        parent=body_style,
        fontSize=8.5,
        leading=11.5,
        spaceAfter=0,
    )

    story: list = []

    # Clean Brand Header
    story.append(
        Paragraph(
            html.escape(_clean_text(f"LEARNLENS  |  {course_code} - {course_title}")),
            eyebrow_style,
        )
    )
    story.append(Paragraph(html.escape(_clean_text(title)), title_style))
    meta_parts = [f"Topic: {topic}"]
    if description.strip():
        meta_parts.append(description.strip())
    story.append(Paragraph(html.escape(_clean_text("  |  ".join(meta_parts))), meta_style))
    story.append(HRFlowable(width="100%", thickness=1.5, color=AMBER, spaceAfter=10))

    lines = (markdown_content or description or title).replace("\r\n", "\n").split("\n")
    i = 0
    while i < len(lines):
        trimmed = lines[i].strip()
        if not trimmed:
            i += 1
            continue

        # Fenced code / ASCII diagram block
        if trimmed.startswith("```"):
            code_lines: list[str] = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code_lines.append(_clean_text(lines[i]))
                i += 1
            i += 1
            code_text = "\n".join(code_lines) if code_lines else " "
            tbl = Table([[Preformatted(code_text, code_style)]], colWidths=[doc.width])
            tbl.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, -1), CODE_BG),
                        ("LEFTPADDING", (0, 0), (-1, -1), 10),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                        ("TOPPADDING", (0, 0), (-1, -1), 8),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#1E293B")),
                    ]
                )
            )
            story.append(Spacer(1, 3))
            story.append(tbl)
            story.append(Spacer(1, 6))
            continue

        # Horizontal rule
        if re.match(r"^(-{3,}|\*{3,})$", trimmed):
            story.append(HRFlowable(width="100%", thickness=0.6, color=SLATE_BORDER, spaceBefore=6, spaceAfter=6))
            i += 1
            continue

        # Headings
        hm = re.match(r"^(#{1,3})\s+(.+)$", trimmed)
        if hm:
            lvl = len(hm.group(1))
            text_xml = _inline_to_xml(hm.group(2))
            if lvl == 1:
                story.append(Paragraph(text_xml, h1_style))
            elif lvl == 2:
                story.append(Paragraph(text_xml, h2_style))
                story.append(HRFlowable(width="100%", thickness=0.5, color=NAVY_LIGHT, spaceAfter=4))
            else:
                story.append(Paragraph(text_xml, h3_style))
            i += 1
            continue

        # Markdown table
        if trimmed.startswith("|") and i + 1 < len(lines) and re.match(r"^\|[\s:|-]+\|", lines[i + 1].strip()):
            def _parse_row(r: str) -> list[str]:
                return [c.strip() for c in r.strip().strip("|").split("|")]

            header = _parse_row(trimmed)
            i += 2
            rows: list[list[str]] = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(_parse_row(lines[i]))
                i += 1

            col_count = max(len(header), *(len(r) for r in rows)) if rows else len(header)
            col_w = doc.width / max(1, col_count)
            data = [[Paragraph(_inline_to_xml(c), th_style) for c in header]]
            for r in rows:
                padded = r + [""] * (col_count - len(r))
                data.append([Paragraph(_inline_to_xml(c), td_style) for c in padded[:col_count]])
            t = Table(data, colWidths=[col_w] * col_count, repeatRows=1)
            t.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), NAVY_LIGHT),
                        ("GRID", (0, 0), (-1, -1), 0.5, SLATE_BORDER),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("LEFTPADDING", (0, 0), (-1, -1), 6),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                        ("TOPPADDING", (0, 0), (-1, -1), 5),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ]
                )
            )
            story.append(Spacer(1, 3))
            story.append(t)
            story.append(Spacer(1, 6))
            continue

        # Blockquote / Exam Tip callout
        if trimmed.startswith(">"):
            q_lines: list[str] = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                q_lines.append(re.sub(r"^>\s?", "", lines[i].strip()))
                i += 1
            q_html = "<br/>".join(_inline_to_xml(ql) for ql in q_lines)
            box = Table([[Paragraph(q_html, quote_style)]], colWidths=[doc.width])
            box.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, -1), AMBER_LIGHT),
                        ("LINEBEFORE", (0, 0), (0, -1), 3.5, AMBER),
                        ("LEFTPADDING", (0, 0), (-1, -1), 10),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                        ("TOPPADDING", (0, 0), (-1, -1), 7),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
                    ]
                )
            )
            story.append(Spacer(1, 3))
            story.append(box)
            story.append(Spacer(1, 6))
            continue

        # Bullet list
        if re.match(r"^[-*+]\s+", trimmed):
            while i < len(lines) and re.match(r"^[-*+]\s+", lines[i].strip()):
                item = re.sub(r"^[-*+]\s+", "", lines[i].strip())
                story.append(Paragraph(f"-  {_inline_to_xml(item)}", bullet_style))
                i += 1
            story.append(Spacer(1, 3))
            continue

        # Numbered list
        if re.match(r"^\d+\.\s+", trimmed):
            while i < len(lines) and re.match(r"^\d+\.\s+", lines[i].strip()):
                num_m = re.match(r"^(\d+\.)\s+(.*)$", lines[i].strip())
                if num_m:
                    story.append(Paragraph(f"<b>{num_m.group(1)}</b>  {_inline_to_xml(num_m.group(2))}", bullet_style))
                i += 1
            story.append(Spacer(1, 3))
            continue

        # Regular paragraph
        p_lines: list[str] = []
        while (
            i < len(lines)
            and lines[i].strip()
            and not re.match(r"^(#{1,3}\s|```|>|[-*+]\s|\d+\.\s|\||-{3,}$|\*{3,}$)", lines[i].strip())
        ):
            p_lines.append(lines[i].strip())
            i += 1
        story.append(Paragraph(_inline_to_xml(" ".join(p_lines)), body_style))

    def _draw_footer(canvas, doc_obj):
        canvas.saveState()
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(SLATE_MUTED)
        canvas.drawString(18 * mm, 10 * mm, _clean_text(f"LearnLens Study Notes  -  {course_code}"))
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Page {doc_obj.page}")
        canvas.restoreState()

    doc.build(story, onFirstPage=_draw_footer, onLaterPages=_draw_footer)
    return buf.getvalue()
