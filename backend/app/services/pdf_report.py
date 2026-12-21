import io
from typing import Any

try:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    HAS_REPORTLAB = True
except ImportError:
    HAS_REPORTLAB = False


def _escape_pdf_text(text: str) -> str:
    return (
        text.replace("\\", "\\\\")
        .replace("(", "\\(")
        .replace(")", "\\)")
        .encode("latin-1", errors="replace")
        .decode("latin-1")
    )


def _wrap_line(text: str, width: int = 88) -> list[str]:
    words = text.split()
    lines: list[str] = []
    cur = ""
    for word in words:
        if len(cur) + len(word) + 1 <= width:
            cur = f"{cur} {word}".strip()
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines or [""]


def _build_minimal_pdf(lines_by_page: list[list[tuple[str, int, bool]]]) -> bytes:
    """Pure-Python valid PDF 1.4 generator when optional reportlab is absent."""
    objects: list[bytes] = []

    # 1: Catalog, 2: Pages, 3: Font Regular, 4: Font Bold
    objects.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    page_obj_nums: list[int] = []
    content_obj_nums: list[int] = []

    # Reserve placeholder for Pages at index 1 (obj 2)
    objects.append(b"")
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>")

    next_obj = 5
    for page_lines in lines_by_page:
        stream_cmds = ["BT"]
        y = 795
        for text, font_size, bold in page_lines:
            font_ref = "/F2" if bold else "/F1"
            safe = _escape_pdf_text(text)
            stream_cmds.append(f"{font_ref} {font_size} Tf")
            stream_cmds.append(f"1 0 0 1 48 {y} Tm ({safe}) Tj")
            y -= font_size + 5
        stream_cmds.append("ET")
        stream_bytes = "\n".join(stream_cmds).encode("latin-1")

        content_num = next_obj
        page_num = next_obj + 1
        next_obj += 2

        content_obj = (
            f"<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii")
            + stream_bytes
            + b"\nendstream"
        )
        page_obj = (
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            f"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> "
            f"/Contents {content_num} 0 R >>"
        ).encode("ascii")

        objects.append(content_obj)
        objects.append(page_obj)
        content_obj_nums.append(content_num)
        page_obj_nums.append(page_num)

    kids = " ".join(f"{n} 0 R" for n in page_obj_nums)
    objects[1] = f"<< /Type /Pages /Kids [{kids}] /Count {len(page_obj_nums)} >>".encode("ascii")

    buf = io.BytesIO()
    buf.write(b"%PDF-1.4\n")
    offsets = [0]
    for idx, obj in enumerate(objects, start=1):
        offsets.append(buf.tell())
        buf.write(f"{idx} 0 obj\n".encode("ascii"))
        buf.write(obj)
        buf.write(b"\nendobj\n")

    xref_pos = buf.tell()
    buf.write(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    buf.write(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.write(f"{off:010d} 00000 n \n".encode("ascii"))

    buf.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF".encode(
            "ascii"
        )
    )
    return buf.getvalue()


def generate_interview_report_pdf(
    candidate_name: str,
    session_data: dict[str, Any],
    report_data: dict[str, Any],
    turns: list[dict[str, Any]],
) -> bytes:
    if HAS_REPORTLAB:
        buf = io.BytesIO()
        doc = SimpleDocTemplate(buf, pagesize=A4, title="PLACEMENT AI Interview Report")
        styles = getSampleStyleSheet()
        story = [
            Paragraph("<b>PLACEMENT AI — Candidate Performance Report</b>", styles["Title"]),
            Spacer(1, 8),
            Paragraph(
                f"Candidate: <b>{candidate_name}</b> | Role: <b>{session_data.get('role_title', '')}</b> "
                f"| Company Focus: <b>{session_data.get('company_name') or 'General'}</b>",
                styles["Normal"],
            ),
            Paragraph(
                f"Overall Score: <b>{report_data.get('overall_score', 0):.1f}/100</b> "
                f"| Verdict: <b>{report_data.get('readiness_verdict', '')}</b>",
                styles["Normal"],
            ),
            Spacer(1, 12),
            Paragraph("<b>Score Breakdown</b>", styles["Heading2"]),
        ]

        rows = [
            ["Metric", "Weight", "Score"],
            ["Technical Accuracy", "35%", f"{session_data.get('technical_score') or 0:.1f}"],
            ["Relevance", "25%", f"{session_data.get('relevance_score') or 0:.1f}"],
            ["Completeness", "20%", f"{session_data.get('completeness_score') or 0:.1f}"],
            ["Communication Clarity", "10%", f"{session_data.get('communication_score') or 0:.1f}"],
            ["Problem Solving", "10%", f"{session_data.get('problem_solving_score') or 0:.1f}"],
        ]
        table = Table(rows, colWidths=[220, 80, 80])
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0B1020")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
                ]
            )
        )
        story.extend([table, Spacer(1, 12)])

        vm = session_data.get("visual_metrics") or {}
        story.append(Paragraph("<b>Visual Body Language & Video Presence</b>", styles["Heading2"]))
        if vm.get("camera_enabled") and (vm.get("samples_analyzed") or 0) > 0:
            eye_cal_text = "Yes" if vm.get("eye_calibrated") else "No"
            vis_pct = vm.get("face_detected_ratio")
            vis_str = f"{float(vis_pct):.0f}%" if vis_pct is not None else "N/A"
            story.append(
                Paragraph(
                    f"Overall Visual Presence: <b>{vm.get('overall_visual_score', 0):.1f}/100</b> | "
                    f"Posture (head only): <b>{vm.get('posture_stability', 0):.1f}%</b> | "
                    f"Framing: <b>{vm.get('framing_presence', 0):.1f}%</b> | "
                    f"Eye-Line Alignment: <b>{vm.get('eye_camera_alignment', 0):.1f}%</b> | "
                    f"Lighting: <b>{vm.get('lighting_clarity', 0):.1f}%</b> | "
                    f"Face Visible: <b>{vis_str}</b> | Calibrated: <b>{eye_cal_text}</b>",
                    styles["Normal"],
                )
            )
            if vm.get("privacy_note"):
                story.append(Paragraph(str(vm["privacy_note"]), styles["Normal"]))
        else:
            story.append(
                Paragraph(
                    "Camera was not active during this interview session; visual body language metrics were not recorded.",
                    styles["Normal"],
                )
            )
        story.append(Spacer(1, 10))

        story.append(Paragraph("<b>Executive Summary</b>", styles["Heading2"]))
        story.append(Paragraph(report_data.get("executive_summary", ""), styles["Normal"]))
        story.append(Spacer(1, 10))

        for label, key in [
            ("Strengths", "strengths"),
            ("Weaknesses", "weaknesses"),
            ("Skill Gaps", "skill_gaps"),
            ("Learning Recommendations", "learning_recommendations"),
        ]:
            items = report_data.get(key) or []
            if items:
                story.append(Paragraph(f"<b>{label}</b>", styles["Heading3"]))
                for item in items:
                    story.append(Paragraph(f"- {item}", styles["Normal"]))

        story.append(Spacer(1, 12))
        story.append(Paragraph("<b>Question-by-Question Evaluation</b>", styles["Heading2"]))
        for t in turns:
            story.append(
                Paragraph(
                    f"<b>Q{t.get('turn_number')}:</b> {t.get('question_text', '')} "
                    f"(Score: {t.get('weighted_score') or 0:.1f}/100)",
                    styles["Normal"],
                )
            )
            if t.get("explanation"):
                story.append(Paragraph(f"Feedback: {t.get('explanation')}", styles["Normal"]))
            story.append(Spacer(1, 6))

        doc.build(story)
        return buf.getvalue()

    # Pure-Python multi-page PDF fallback
    all_lines: list[tuple[str, int, bool]] = [
        ("PLACEMENT AI - INTERVIEW PERFORMANCE REPORT", 15, True),
        (
            f"Candidate: {candidate_name}  |  Role: {session_data.get('role_title', '')}",
            10,
            False,
        ),
        (
            f"Company: {session_data.get('company_name') or 'General'}  |  "
            f"Overall Score: {report_data.get('overall_score', 0):.1f}/100  |  "
            f"Verdict: {report_data.get('readiness_verdict', '')}",
            10,
            True,
        ),
        ("", 8, False),
        ("SCORE BREAKDOWN", 12, True),
        (f"  Technical Accuracy (35%): {session_data.get('technical_score') or 0:.1f}/100", 10, False),
        (f"  Relevance (25%): {session_data.get('relevance_score') or 0:.1f}/100", 10, False),
        (f"  Completeness (20%): {session_data.get('completeness_score') or 0:.1f}/100", 10, False),
        (f"  Communication Clarity (10%): {session_data.get('communication_score') or 0:.1f}/100", 10, False),
        (f"  Problem Solving (10%): {session_data.get('problem_solving_score') or 0:.1f}/100", 10, False),
        ("", 8, False),
        ("VISUAL BODY LANGUAGE & VIDEO PRESENCE", 12, True),
    ]
    vm = session_data.get("visual_metrics") or {}
    if vm.get("camera_enabled") and (vm.get("samples_analyzed") or 0) > 0:
        eye_cal_text = "Yes" if vm.get("eye_calibrated") else "No"
        vis_pct = vm.get("face_detected_ratio")
        vis_str = f"{float(vis_pct):.0f}%" if vis_pct is not None else "N/A"
        all_lines.extend(
            [
                (
                    f"  Overall Visual Presence: {vm.get('overall_visual_score', 0):.1f}/100  |  "
                    f"Face Visible: {vis_str}  |  Eye Calibrated: {eye_cal_text}",
                    10,
                    False,
                ),
                (
                    f"  Posture (head only): {vm.get('posture_stability', 0):.1f}%  |  "
                    f"Framing: {vm.get('framing_presence', 0):.1f}%  |  "
                    f"Eye-Line: {vm.get('eye_camera_alignment', 0):.1f}%  |  "
                    f"Lighting: {vm.get('lighting_clarity', 0):.1f}%",
                    9,
                    False,
                ),
            ]
        )
    else:
        all_lines.append(("  Webcam not enabled during session; no visual metrics recorded.", 9, False))

    all_lines.extend([("", 8, False), ("EXECUTIVE SUMMARY", 12, True)])
    for wl in _wrap_line(report_data.get("executive_summary", "")):
        all_lines.append((wl, 10, False))

    for title, key in [
        ("STRENGTHS", "strengths"),
        ("AREAS TO IMPROVE", "weaknesses"),
        ("SKILL GAPS", "skill_gaps"),
        ("LEARNING RECOMMENDATIONS", "learning_recommendations"),
    ]:
        all_lines.append(("", 6, False))
        all_lines.append((title, 11, True))
        for item in report_data.get(key) or ["None recorded"]:
            for idx, wl in enumerate(_wrap_line(str(item), 84)):
                prefix = "- " if idx == 0 else "  "
                all_lines.append((prefix + wl, 9, False))

    all_lines.append(("", 8, False))
    all_lines.append(("QUESTION EVALUATIONS", 12, True))
    for t in turns:
        for wl in _wrap_line(
            f"Q{t.get('turn_number')} ({t.get('weighted_score') or 0:.1f}/100): {t.get('question_text', '')}",
            84,
        ):
            all_lines.append((wl, 9, True))
        if t.get("explanation"):
            for wl in _wrap_line(f"Feedback: {t.get('explanation')}", 84):
                all_lines.append((wl, 9, False))
        all_lines.append(("", 4, False))

    pages: list[list[tuple[str, int, bool]]] = []
    cur_page: list[tuple[str, int, bool]] = []
    y_acc = 0
    for item in all_lines:
        step = item[1] + 5
        if y_acc + step > 730 and cur_page:
            pages.append(cur_page)
            cur_page = []
            y_acc = 0
        cur_page.append(item)
        y_acc += step
    if cur_page:
        pages.append(cur_page)

    return _build_minimal_pdf(pages)
