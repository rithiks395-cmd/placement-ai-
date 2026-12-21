"""Email delivery service for automatically emailing interview reports + PDF attachments."""

from __future__ import annotations

import smtplib
from email.message import EmailMessage
from typing import Any

from app.core.config import get_settings


def _build_report_email_html(
    candidate_name: str,
    session_data: dict[str, Any],
    report_data: dict[str, Any],
    mobile_report_url: str = "",
) -> str:
    role_title = session_data.get("role_title") or "Target Role"
    company = session_data.get("company_name") or "General Campus Placement"
    overall = round(float(report_data.get("overall_score") or 0), 1)
    verdict = report_data.get("readiness_verdict") or "Placement Evaluation Complete"
    strengths = "".join(f"<li>{item}</li>" for item in (report_data.get("strengths") or [])[:4])
    improvements = "".join(
        f"<li>{item}</li>" for item in (report_data.get("learning_recommendations") or [])[:4]
    )
    phone_block = (
        f'<p style="margin-top:16px;"><a href="{mobile_report_url}" '
        f'style="display:inline-block;background:#C8FF32;color:#090B0E;font-weight:700;'
        f'padding:10px 18px;border-radius:10px;text-decoration:none;">'
        f"Open &amp; Download PDF on Phone</a></p>"
        if mobile_report_url
        else ""
    )

    return f"""
    <div style="font-family:Inter,Arial,sans-serif;background:#090B0E;color:#FFFFFF;padding:24px;border-radius:16px;">
      <h2 style="margin:0 0 6px;color:#C8FF32;">PLACEMENT AI — Interview Performance Report</h2>
      <p style="margin:0 0 18px;color:#B4BCC9;font-size:14px;">
        Candidate: <strong style="color:#FFFFFF;">{candidate_name}</strong> · Role:
        <strong style="color:#FFFFFF;">{role_title}</strong> ({company})
      </p>
      <div style="background:#11141A;border:1px solid #262A35;border-radius:12px;padding:16px;margin-bottom:16px;">
        <div style="font-size:28px;font-weight:800;color:#C8FF32;">{overall}/100</div>
        <div style="color:#D5DAE3;font-size:14px;margin-top:4px;">Verdict: <strong>{verdict}</strong></div>
        <p style="color:#B4BCC9;font-size:13px;margin-top:10px;">
          {report_data.get("executive_summary") or ""}
        </p>
      </div>
      <p style="color:#82F7D8;font-weight:700;margin-bottom:4px;">Strengths</p>
      <ul style="color:#D5DAE3;font-size:13px;margin-top:0;">{strengths}</ul>
      <p style="color:#B9ADFF;font-weight:700;margin-bottom:4px;">Recommended Next Focus</p>
      <ul style="color:#D5DAE3;font-size:13px;margin-top:0;">{improvements}</ul>
      {phone_block}
      <p style="color:#B4BCC9;font-size:11px;margin-top:20px;">
        Your full PDF evaluation report is attached directly to this email.
      </p>
    </div>
    """.strip()


def send_interview_report_email(
    to_email: str,
    candidate_name: str,
    session_data: dict[str, Any],
    report_data: dict[str, Any],
    pdf_bytes: bytes | None = None,
    mobile_report_url: str = "",
) -> dict[str, Any]:
    """Send PDF interview report to the candidate's logged-in email via configured SMTP.

    Never claims delivery succeeded when SMTP credentials are absent.
    """
    recipient = (to_email or "").strip()
    if not recipient:
        return {
            "status": "skipped",
            "recipient": "",
            "detail": "Candidate account has no email address on file.",
        }

    settings = get_settings()
    if not settings.smtp_host:
        return {
            "status": "smtp_not_configured",
            "recipient": recipient,
            "detail": (
                "Automatic email skipped because SMTP Host (e.g. smtp.gmail.com) and Gmail App Password are not set in Settings. "
                "You can still scan the Phone QR code or click Export PDF Report."
            ),
        }

    if ("gmail" in settings.smtp_host.lower() or int(settings.smtp_port) in {465, 587}) and (
        not settings.smtp_user or not settings.smtp_password
    ):
        return {
            "status": "smtp_not_configured",
            "recipient": recipient,
            "detail": (
                f"SMTP Host ({settings.smtp_host}) needs both Sender Email and a 16-char Google App Password "
                f"(SMTP_PASSWORD) in Settings to email reports to {recipient}."
            ),
        }

    sender = (settings.smtp_from or settings.smtp_user or f"no-reply@{settings.smtp_host}").strip()
    session_id = str(session_data.get("id") or "report")
    role_title = session_data.get("role_title") or "Mock Interview"
    overall = round(float(report_data.get("overall_score") or 0), 1)

    msg = EmailMessage()
    msg["Subject"] = f"PLACEMENT AI Report ({overall}/100) — {role_title}"
    msg["From"] = sender
    msg["To"] = recipient

    plain_body = (
        f"Hi {candidate_name},\n\n"
        f"Your PLACEMENT AI interview report for {role_title} is ready.\n"
        f"Overall Score: {overall}/100\n"
        f"Verdict: {report_data.get('readiness_verdict', '')}\n\n"
        f"Summary:\n{report_data.get('executive_summary', '')}\n"
    )
    if mobile_report_url:
        plain_body += f"\nMobile Report & PDF Link: {mobile_report_url}\n"

    msg.set_content(plain_body)
    msg.add_alternative(
        _build_report_email_html(candidate_name, session_data, report_data, mobile_report_url),
        subtype="html",
    )

    if pdf_bytes:
        msg.add_attachment(
            pdf_bytes,
            maintype="application",
            subtype="pdf",
            filename=f"placement-ai-report-{session_id[:8]}.pdf",
        )

    try:
        if int(settings.smtp_port) == 465:
            with smtplib.SMTP_SSL(settings.smtp_host, int(settings.smtp_port), timeout=12) as server:
                if settings.smtp_user and settings.smtp_password:
                    server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(settings.smtp_host, int(settings.smtp_port), timeout=12) as server:
                if settings.smtp_use_tls:
                    server.starttls()
                if settings.smtp_user and settings.smtp_password:
                    server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)

        return {
            "status": "sent",
            "recipient": recipient,
            "detail": f"Interview report and PDF automatically emailed to {recipient}.",
        }
    except Exception as exc:
        return {
            "status": "failed",
            "recipient": recipient,
            "detail": f"SMTP delivery failed for {recipient}: {exc}",
        }
