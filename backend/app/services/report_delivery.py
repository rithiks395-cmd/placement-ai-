"""Shared helper for building report payloads, generating PDFs, mobile tokens & sending report emails."""

from __future__ import annotations

from typing import Any
from uuid import uuid4

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import create_action_token, decode_action_token
from app.models import InterviewReport, InterviewSession, InterviewTurn, User
from app.services.email_service import send_interview_report_email
from app.services.pdf_report import generate_interview_report_pdf

_DEMO_MOBILE_REPORTS: dict[str, dict[str, Any]] = {}


def create_demo_mobile_report(
    *,
    candidate_name: str,
    candidate_email: str,
    session_data: dict[str, Any],
    report_data: dict[str, Any],
    turns: list[dict[str, Any]],
) -> str:
    """Store an ephemeral demo report bundle in memory for mobile QR PDF viewing."""
    if len(_DEMO_MOBILE_REPORTS) >= 50:
        oldest_key = next(iter(_DEMO_MOBILE_REPORTS))
        _DEMO_MOBILE_REPORTS.pop(oldest_key, None)
    token = f"demo-{uuid4().hex}"
    _DEMO_MOBILE_REPORTS[token] = {
        "candidate_name": candidate_name,
        "candidate_email": candidate_email,
        "session": session_data,
        "report": report_data,
        "turns": turns,
    }
    return token


def get_demo_mobile_report(token: str) -> dict[str, Any] | None:
    return _DEMO_MOBILE_REPORTS.get(token)


def serialize_report_bundle(
    session: InterviewSession,
    report: InterviewReport,
    turns: list[InterviewTurn],
) -> tuple[dict[str, Any], dict[str, Any], list[dict[str, Any]]]:
    session_data = {
        "id": session.id,
        "role_title": session.role_title,
        "company_name": session.company_name,
        "interview_category": session.interview_category,
        "difficulty": session.difficulty,
        "mode": session.mode,
        "interviewer_profile": getattr(session, "interviewer_profile", "hr-1") or "hr-1",
        "interviewer_personality": getattr(session, "interviewer_personality", "hr") or "hr",
        "overall_score": session.overall_score,
        "technical_score": session.technical_score,
        "relevance_score": session.relevance_score,
        "completeness_score": session.completeness_score,
        "communication_score": session.communication_score,
        "problem_solving_score": session.problem_solving_score,
        "duration_seconds": session.duration_seconds,
        "visual_metrics": getattr(session, "visual_metrics", None) or {},
        "completed_at": session.completed_at.isoformat() if session.completed_at else None,
    }
    report_data = {
        "id": report.id,
        "overall_score": report.overall_score,
        "strengths": report.strengths or [],
        "weaknesses": report.weaknesses or [],
        "skill_gaps": report.skill_gaps or [],
        "learning_recommendations": report.learning_recommendations or [],
        "executive_summary": report.executive_summary,
        "readiness_verdict": report.readiness_verdict,
        "ai_provider_used": report.ai_provider_used,
        "created_at": report.created_at.isoformat() if report.created_at else None,
    }
    turn_dicts = [
        {
            "id": t.id,
            "turn_number": t.turn_number,
            "question_text": t.question_text,
            "question_type": t.question_type,
            "difficulty_level": t.difficulty_level,
            "answer_text": t.answer_text,
            "weighted_score": t.weighted_score,
            "technical_accuracy": t.technical_accuracy,
            "relevance": t.relevance,
            "completeness": t.completeness,
            "communication_clarity": t.communication_clarity,
            "problem_solving": t.problem_solving,
            "correct_concepts": t.correct_concepts or [],
            "missing_concepts": t.missing_concepts or [],
            "incorrect_info": t.incorrect_info or [],
            "improved_sample_answer": t.improved_sample_answer,
            "explanation": t.explanation,
            "suggested_next_topic": t.suggested_next_topic,
        }
        for t in turns
    ]
    return session_data, report_data, turn_dicts


def create_mobile_report_token(session_id: str, user_id: str) -> str:
    return create_action_token(
        purpose="mobile_report_view",
        subject=session_id,
        extra={"user_id": user_id},
        expires_minutes=60 * 24 * 14,  # 14 days
    )


def decode_mobile_report_token(token: str) -> dict[str, Any]:
    return decode_action_token(token, "mobile_report_view")


def load_session_report_bundle(
    session_id: str,
    db: Session,
) -> tuple[InterviewSession, InterviewReport, dict[str, Any], dict[str, Any], list[dict[str, Any]]] | None:
    session = db.query(InterviewSession).filter(InterviewSession.id == session_id).first()
    if not session or not session.report:
        return None
    turns = (
        db.query(InterviewTurn)
        .filter(InterviewTurn.session_id == session.id)
        .order_by(InterviewTurn.turn_number)
        .all()
    )
    session_data, report_data, turn_dicts = serialize_report_bundle(session, session.report, turns)
    return session, session.report, session_data, report_data, turn_dicts


def build_pdf_for_session(session_id: str, candidate_name: str, db: Session) -> bytes | None:
    bundle = load_session_report_bundle(session_id, db)
    if not bundle:
        return None
    _, _, session_data, report_data, turn_dicts = bundle
    return generate_interview_report_pdf(
        candidate_name=candidate_name,
        session_data=session_data,
        report_data=report_data,
        turns=turn_dicts,
    )


def send_session_report_to_user_email(
    session_id: str,
    user: User,
    db: Session,
    mobile_base_url: str = "",
    override_email: str = "",
) -> dict[str, Any]:
    recipient = (override_email or get_settings().smtp_default_to or user.email or "").strip()
    bundle = load_session_report_bundle(session_id, db)
    if not bundle:
        return {
            "email_delivery": {
                "status": "skipped",
                "recipient": recipient,
                "detail": "Report not finalized yet.",
            },
            "token": "",
            "mobile_path": "",
        }
    session, _, session_data, report_data, turn_dicts = bundle
    token = create_mobile_report_token(session.id, user.id)
    mobile_path = f"/mobile-report?token={token}"
    mobile_report_url = (
        f"{mobile_base_url.rstrip('/')}{mobile_path}" if mobile_base_url else ""
    )
    pdf_bytes = generate_interview_report_pdf(
        candidate_name=user.full_name,
        session_data=session_data,
        report_data=report_data,
        turns=turn_dicts,
    )
    delivery = send_interview_report_email(
        to_email=recipient,
        candidate_name=user.full_name,
        session_data=session_data,
        report_data=report_data,
        pdf_bytes=pdf_bytes,
        mobile_report_url=mobile_report_url,
    )
    return {
        "email_delivery": delivery,
        "token": token,
        "mobile_path": mobile_path,
    }
