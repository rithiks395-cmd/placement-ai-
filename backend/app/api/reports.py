from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.ai_engine.engine import PlacementAIEngine
from app.ai_engine.llm_client import AIConfigurationError, AIProviderError, LLMClient
from app.core.deps import get_current_user, get_llm_override_headers
from app.database.session import get_db
from app.models import (
    CodeSubmission,
    ImprovementPlan,
    ImprovementTask,
    InterviewReport,
    InterviewSession,
    Resume,
    User,
)
from app.schemas.api import (
    DemoEmailReportRequest,
    EmailReportRequest,
    GeneratePlanRequest,
    SmtpConfigRequest,
)
from app.services.pdf_report import generate_interview_report_pdf

router = APIRouter(tags=["Analytics, Reports & Improvement Plan"])


@router.get("/dashboard/student")
def student_dashboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sessions = (
        db.query(InterviewSession)
        .filter(InterviewSession.user_id == current_user.id)
        .order_by(InterviewSession.created_at.desc())
        .all()
    )
    completed = [s for s in sessions if s.status == "completed" and s.overall_score is not None]
    total_interviews = len(sessions)
    completed_count = len(completed)

    avg_score = (
        round(sum(s.overall_score for s in completed) / completed_count, 1)
        if completed_count
        else 0.0
    )
    best_score = round(max((s.overall_score for s in completed), default=0.0), 1)
    tech_avg = (
        round(
            sum(s.technical_score or 0 for s in completed) / completed_count, 1
        )
        if completed_count
        else 0.0
    )
    comm_avg = (
        round(
            sum(s.communication_score or 0 for s in completed) / completed_count, 1
        )
        if completed_count
        else 0.0
    )

    weekly_progress = [
        {
            "label": f"Session {idx + 1}",
            "date": s.created_at.strftime("%b %d"),
            "overall": round(s.overall_score or 0, 1),
            "technical": round(s.technical_score or 0, 1),
            "communication": round(s.communication_score or 0, 1),
        }
        for idx, s in enumerate(reversed(completed[:8]))
    ]

    reports = (
        db.query(InterviewReport)
        .filter(InterviewReport.user_id == current_user.id)
        .order_by(InterviewReport.created_at.desc())
        .limit(5)
        .all()
    )
    gap_freq: dict[str, int] = {}
    for rep in reports:
        for g in rep.skill_gaps or []:
            gap_freq[g] = gap_freq.get(g, 0) + 1
    skill_gaps = [
        {"skill": k, "frequency": v}
        for k, v in sorted(gap_freq.items(), key=lambda x: -x[1])[:6]
    ]

    resumes = db.query(Resume).filter(Resume.user_id == current_user.id).count()
    code_subs = db.query(CodeSubmission).filter(CodeSubmission.user_id == current_user.id).count()
    plan = (
        db.query(ImprovementPlan)
        .filter(ImprovementPlan.user_id == current_user.id)
        .order_by(ImprovementPlan.created_at.desc())
        .first()
    )
    recommended_practice = (
        [
            {
                "id": t.id,
                "title": t.title,
                "skill_tag": t.skill_tag,
                "task_type": t.task_type,
                "is_completed": t.is_completed,
            }
            for t in plan.tasks[:4]
        ]
        if plan
        else []
    )

    return {
        "stats": {
            "total_interviews": total_interviews,
            "completed_interviews": completed_count,
            "average_score": avg_score,
            "best_score": best_score,
            "technical_knowledge": tech_avg,
            "communication_clarity": comm_avg,
            "resumes_uploaded": resumes,
            "coding_submissions": code_subs,
        },
        "weekly_progress": weekly_progress,
        "recent_interviews": [
            {
                "id": s.id,
                "role_title": s.role_title,
                "company_name": s.company_name,
                "interview_category": s.interview_category,
                "status": s.status,
                "overall_score": s.overall_score,
                "created_at": s.created_at.isoformat(),
            }
            for s in sessions[:5]
        ],
        "skill_gap_analysis": skill_gaps,
        "recommended_practice": recommended_practice,
    }


@router.get("/reports")
def list_reports(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sessions = (
        db.query(InterviewSession)
        .filter(
            InterviewSession.user_id == current_user.id,
            InterviewSession.status == "completed",
        )
        .order_by(InterviewSession.completed_at.desc())
        .all()
    )
    out = []
    for s in sessions:
        rep = s.report
        out.append(
            {
                "session_id": s.id,
                "role_title": s.role_title,
                "company_name": s.company_name,
                "overall_score": s.overall_score or 0,
                "technical_score": s.technical_score or 0,
                "relevance_score": s.relevance_score or 0,
                "completeness_score": s.completeness_score or 0,
                "communication_score": s.communication_score or 0,
                "problem_solving_score": s.problem_solving_score or 0,
                "readiness_verdict": rep.readiness_verdict if rep else "Completed",
                "completed_at": (s.completed_at or s.created_at).isoformat(),
            }
        )
    return out


@router.get("/reports/{session_id}")
def get_report_detail(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(InterviewSession).filter(InterviewSession.id == session_id)
    if current_user.role == "student":
        query = query.filter(InterviewSession.user_id == current_user.id)
    session = query.first()
    if not session or not session.report:
        raise HTTPException(status_code=404, detail="Interview report not found.")
    if current_user.role == "officer" and session.user_id != current_user.id:
        owner = db.query(User).filter(User.id == session.user_id).first()
        if not owner or not (owner.preferences or {}).get("share_with_placement_cell", False):
            raise HTTPException(
                status_code=403,
                detail="Student has not authorized sharing individual reports with the Placement Cell.",
            )

    rep = session.report
    return {
        "session": {
            "id": session.id,
            "role_title": session.role_title,
            "company_name": session.company_name,
            "interview_category": session.interview_category,
            "difficulty": session.difficulty,
            "duration_seconds": session.duration_seconds,
            "overall_score": session.overall_score,
            "technical_score": session.technical_score,
            "relevance_score": session.relevance_score,
            "completeness_score": session.completeness_score,
            "communication_score": session.communication_score,
            "problem_solving_score": session.problem_solving_score,
            "visual_metrics": getattr(session, "visual_metrics", None) or {},
            "completed_at": session.completed_at.isoformat() if session.completed_at else None,
        },
        "visual_metrics": getattr(session, "visual_metrics", None) or {},
        "report": {
            "id": rep.id,
            "overall_score": rep.overall_score,
            "strengths": rep.strengths or [],
            "weaknesses": rep.weaknesses or [],
            "skill_gaps": rep.skill_gaps or [],
            "learning_recommendations": rep.learning_recommendations or [],
            "executive_summary": rep.executive_summary,
            "readiness_verdict": rep.readiness_verdict,
            "ai_provider_used": rep.ai_provider_used,
            "created_at": rep.created_at.isoformat(),
        },
        "turns": [
            {
                "id": t.id,
                "turn_number": t.turn_number,
                "question_text": t.question_text,
                "question_type": t.question_type,
                "difficulty_level": t.difficulty_level,
                "answer_text": t.answer_text,
                "technical_accuracy": t.technical_accuracy,
                "relevance": t.relevance,
                "completeness": t.completeness,
                "communication_clarity": t.communication_clarity,
                "problem_solving": t.problem_solving,
                "weighted_score": t.weighted_score,
                "correct_concepts": t.correct_concepts or [],
                "missing_concepts": t.missing_concepts or [],
                "incorrect_info": t.incorrect_info or [],
                "improved_sample_answer": t.improved_sample_answer or "",
                "explanation": t.explanation or "",
                "suggested_next_topic": t.suggested_next_topic or "",
            }
            for t in session.turns
        ],
    }


@router.get("/reports/{session_id}/pdf")
def download_report_pdf(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(InterviewSession).filter(InterviewSession.id == session_id)
    if current_user.role == "student":
        query = query.filter(InterviewSession.user_id == current_user.id)
    session = query.first()
    if not session or not session.report:
        raise HTTPException(status_code=404, detail="Interview report not found.")
    if current_user.role == "officer" and session.user_id != current_user.id:
        owner = db.query(User).filter(User.id == session.user_id).first()
        if not owner or not (owner.preferences or {}).get("share_with_placement_cell", False):
            raise HTTPException(
                status_code=403,
                detail="Student has not authorized sharing individual reports with the Placement Cell.",
            )

    owner = db.query(User).filter(User.id == session.user_id).first()
    pdf_bytes = generate_interview_report_pdf(
        candidate_name=owner.full_name if owner else current_user.full_name,
        session_data={
            "role_title": session.role_title,
            "company_name": session.company_name,
            "technical_score": session.technical_score,
            "relevance_score": session.relevance_score,
            "completeness_score": session.completeness_score,
            "communication_score": session.communication_score,
            "problem_solving_score": session.problem_solving_score,
            "visual_metrics": getattr(session, "visual_metrics", None) or {},
        },
        report_data={
            "overall_score": session.report.overall_score,
            "readiness_verdict": session.report.readiness_verdict,
            "executive_summary": session.report.executive_summary,
            "strengths": session.report.strengths,
            "weaknesses": session.report.weaknesses,
            "skill_gaps": session.report.skill_gaps,
            "learning_recommendations": session.report.learning_recommendations,
        },
        turns=[
            {
                "turn_number": t.turn_number,
                "question_text": t.question_text,
                "weighted_score": t.weighted_score,
                "explanation": t.explanation,
            }
            for t in session.turns
        ],
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="placement-ai-report-{session_id[:8]}.pdf"'
        },
    )


@router.get("/improvement-plan")
def get_improvement_plan(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    plan = (
        db.query(ImprovementPlan)
        .filter(ImprovementPlan.user_id == current_user.id)
        .order_by(ImprovementPlan.created_at.desc())
        .first()
    )
    completed_sessions = (
        db.query(InterviewSession)
        .filter(
            InterviewSession.user_id == current_user.id,
            InterviewSession.status == "completed",
        )
        .order_by(InterviewSession.created_at.asc())
        .all()
    )
    score_trend = [
        {
            "session": f"#{i + 1}",
            "role": s.role_title,
            "score": round(s.overall_score or 0, 1),
        }
        for i, s in enumerate(completed_sessions)
    ]

    if not plan:
        return {
            "plan": None,
            "score_trend": score_trend,
        }

    return {
        "plan": {
            "id": plan.id,
            "weak_skills": plan.weak_skills or [],
            "recommended_topics": plan.recommended_topics or [],
            "daily_plan_summary": plan.daily_plan_summary,
            "created_at": plan.created_at.isoformat(),
            "tasks": [
                {
                    "id": t.id,
                    "day_number": t.day_number,
                    "title": t.title,
                    "skill_tag": t.skill_tag,
                    "task_type": t.task_type,
                    "description": t.description,
                    "is_completed": t.is_completed,
                    "completed_at": t.completed_at.isoformat() if t.completed_at else None,
                }
                for t in plan.tasks
            ],
        },
        "score_trend": score_trend,
    }


@router.post("/improvement-plan/generate")
async def generate_plan_now(
    payload: GeneratePlanRequest,
    current_user: User = Depends(get_current_user),
    llm_headers: dict = Depends(get_llm_override_headers),
    db: Session = Depends(get_db),
):
    llm = LLMClient(
        override_key=llm_headers.get("api_key"),
        override_provider=llm_headers.get("provider"),
        override_model=llm_headers.get("model"),
    )
    if not llm.is_configured():
        raise HTTPException(
            status_code=503,
            detail="LLM API credentials are not configured to generate an AI improvement plan.",
        )

    latest_rep = (
        db.query(InterviewReport)
        .filter(InterviewReport.user_id == current_user.id)
        .order_by(InterviewReport.created_at.desc())
        .first()
    )
    weak = payload.weak_skills or (latest_rep.skill_gaps if latest_rep else []) or [payload.role_title]
    summary = latest_rep.executive_summary if latest_rep else f"Preparation roadmap for {payload.role_title}."

    engine = PlacementAIEngine(llm)
    try:
        ai_plan = await engine.generate_improvement_plan(
            role_title=payload.role_title,
            weak_skills=weak,
            report_summary=summary,
            skill_gaps=weak,
        )
    except (AIConfigurationError, AIProviderError) as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    plan = ImprovementPlan(
        user_id=current_user.id,
        source_report_id=latest_rep.id if latest_rep else None,
        weak_skills=ai_plan.weak_skills,
        recommended_topics=ai_plan.recommended_topics,
        daily_plan_summary=ai_plan.daily_plan_summary,
    )
    db.add(plan)
    db.flush()
    for t in ai_plan.tasks:
        db.add(
            ImprovementTask(
                plan_id=plan.id,
                user_id=current_user.id,
                day_number=t.day_number,
                title=t.title,
                skill_tag=t.skill_tag,
                task_type=t.task_type,
                description=t.description,
            )
        )
    db.commit()
    return get_improvement_plan(current_user=current_user, db=db)


@router.patch("/improvement-plan/tasks/{task_id}/toggle")
def toggle_plan_task(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = (
        db.query(ImprovementTask)
        .filter(
            ImprovementTask.id == task_id,
            ImprovementTask.user_id == current_user.id,
        )
        .first()
    )
    if not task:
        raise HTTPException(status_code=404, detail="Task not found.")
    task.is_completed = not task.is_completed
    task.completed_at = datetime.now(timezone.utc) if task.is_completed else None
    db.commit()
    return {
        "id": task.id,
        "is_completed": task.is_completed,
        "completed_at": task.completed_at.isoformat() if task.completed_at else None,
    }


@router.get("/reports/{session_id}/mobile-qr")
def get_mobile_report_qr(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.services.report_delivery import create_mobile_report_token

    session = db.query(InterviewSession).filter(InterviewSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")
    if session.user_id != current_user.id and current_user.role not in {"admin", "placement_officer"}:
        raise HTTPException(status_code=403, detail="Access denied.")
    if not session.report:
        raise HTTPException(status_code=404, detail="Report has not been generated for this session.")

    owner = db.query(User).filter(User.id == session.user_id).first() or current_user
    token = create_mobile_report_token(session.id, owner.id)
    return {
        "token": token,
        "mobile_path": f"/mobile-report?token={token}",
        "pdf_api_path": f"/api/reports/mobile-download/{token}/pdf",
        "recipient_email": owner.email,
    }


@router.post("/reports/{session_id}/email")
def send_report_email_endpoint(
    session_id: str,
    payload: EmailReportRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.core.config import get_settings
    from app.services.report_delivery import send_session_report_to_user_email

    session = db.query(InterviewSession).filter(InterviewSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")
    if session.user_id != current_user.id and current_user.role not in {"admin", "placement_officer"}:
        raise HTTPException(status_code=403, detail="Access denied.")
    if not session.report:
        raise HTTPException(status_code=404, detail="Report has not been generated for this session.")

    recipient_user = db.query(User).filter(User.id == session.user_id).first() or current_user
    base_url = (payload.mobile_base_url if payload else "") or get_settings().frontend_origin
    override_email = payload.recipient_email.strip() if payload and payload.recipient_email else ""
    return send_session_report_to_user_email(
        session_id=session.id,
        user=recipient_user,
        db=db,
        mobile_base_url=base_url,
        override_email=override_email,
    )


@router.get("/reports/mobile-view/{token}")
def get_mobile_report_view(token: str, db: Session = Depends(get_db)):
    from app.services.report_delivery import (
        decode_mobile_report_token,
        get_demo_mobile_report,
        load_session_report_bundle,
    )

    if token.startswith("demo-"):
        demo = get_demo_mobile_report(token)
        if not demo:
            raise HTTPException(status_code=404, detail="Demo mobile report expired or not found.")
        return {
            **demo,
            "pdf_download_path": f"/api/reports/mobile-download/{token}/pdf",
        }

    try:
        claims = decode_mobile_report_token(token)
    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Mobile report QR link is invalid or expired.",
        )

    bundle = load_session_report_bundle(claims.get("sub", ""), db)
    if not bundle:
        raise HTTPException(status_code=404, detail="Report not found.")

    session, _, session_data, report_data, turn_dicts = bundle
    owner = db.query(User).filter(User.id == session.user_id).first()
    return {
        "candidate_name": owner.full_name if owner else "Candidate",
        "candidate_email": owner.email if owner else "",
        "session": session_data,
        "report": report_data,
        "turns": turn_dicts,
        "pdf_download_path": f"/api/reports/mobile-download/{token}/pdf",
    }


@router.get("/reports/mobile-download/{token}/pdf")
def download_mobile_report_pdf(token: str, db: Session = Depends(get_db)):
    from app.services.report_delivery import (
        build_pdf_for_session,
        decode_mobile_report_token,
        get_demo_mobile_report,
    )

    if token.startswith("demo-"):
        demo = get_demo_mobile_report(token)
        if not demo:
            raise HTTPException(status_code=404, detail="Demo mobile report expired or not found.")
        pdf_bytes = generate_interview_report_pdf(
            candidate_name=demo.get("candidate_name") or "Candidate",
            session_data=demo.get("session") or {"role_title": "AI Mock Interview"},
            report_data=demo.get("report") or {"overall_score": 0},
            turns=demo.get("turns") or [],
        )
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": 'attachment; filename="placement-ai-report-demo.pdf"'},
        )

    try:
        claims = decode_mobile_report_token(token)
    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Mobile report download link is invalid or expired.",
        )

    session_id = claims.get("sub", "")
    session = db.query(InterviewSession).filter(InterviewSession.id == session_id).first()
    if not session or not session.report:
        raise HTTPException(status_code=404, detail="Report not found.")

    owner = db.query(User).filter(User.id == session.user_id).first()
    pdf_bytes = build_pdf_for_session(
        session_id=session.id,
        candidate_name=owner.full_name if owner else "Candidate",
        db=db,
    )
    if not pdf_bytes:
        raise HTTPException(status_code=404, detail="Report PDF unavailable.")

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="placement-ai-report-{session.id[:8]}.pdf"'
        },
    )


@router.get("/reports/smtp/status")
def get_smtp_status(current_user: User = Depends(get_current_user)):
    from app.core.config import get_settings

    s = get_settings()
    needs_auth = "gmail" in (s.smtp_host or "").lower() or int(s.smtp_port or 587) in {465, 587}
    has_creds = bool(s.smtp_password) if needs_auth else True
    return {
        "configured": bool(s.smtp_host and (s.smtp_user or s.smtp_from) and has_creds),
        "has_password": bool(s.smtp_password),
        "smtp_host": s.smtp_host,
        "smtp_port": s.smtp_port,
        "smtp_user": s.smtp_user,
        "smtp_from": s.smtp_from or s.smtp_user,
        "smtp_use_tls": s.smtp_use_tls,
        "smtp_default_to": s.smtp_default_to,
        "recipient_email": (s.smtp_default_to or current_user.email).strip(),
    }


@router.post("/reports/smtp/config")
def save_smtp_config(
    payload: SmtpConfigRequest,
    current_user: User = Depends(get_current_user),
):
    import os
    from pathlib import Path
    from app.core.config import BACKEND_DIR, get_settings
    from app.services.email_service import send_interview_report_email

    updates = {
        "SMTP_HOST": payload.smtp_host.strip(),
        "SMTP_PORT": str(int(payload.smtp_port or 587)),
        "SMTP_USER": payload.smtp_user.strip(),
        "SMTP_FROM": (payload.smtp_from or payload.smtp_user).strip(),
        "SMTP_USE_TLS": "true" if payload.smtp_use_tls else "false",
        "SMTP_DEFAULT_TO": payload.smtp_default_to.strip(),
    }
    if payload.smtp_password:
        updates["SMTP_PASSWORD"] = payload.smtp_password.strip()

    for k, v in updates.items():
        os.environ[k] = v

    env_path: Path = BACKEND_DIR / ".env"
    existing_lines = env_path.read_text(encoding="utf-8").splitlines() if env_path.exists() else []
    new_lines: list[str] = []
    seen_keys: set[str] = set()
    for line in existing_lines:
        stripped = line.strip()
        if "=" in stripped and not stripped.startswith("#"):
            key = stripped.split("=", 1)[0].strip()
            if key in updates:
                new_lines.append(f'{key}="{updates[key]}"')
                seen_keys.add(key)
                continue
        new_lines.append(line)
    for k, v in updates.items():
        if k not in seen_keys:
            new_lines.append(f'{k}="{v}"')
    env_path.write_text("\n".join(new_lines) + "\n", encoding="utf-8")

    get_settings.cache_clear()
    s = get_settings()
    needs_auth = "gmail" in (s.smtp_host or "").lower() or int(s.smtp_port or 587) in {465, 587}
    has_creds = bool(s.smtp_password) if needs_auth else True

    recipient = (updates["SMTP_DEFAULT_TO"] or current_user.email).strip()
    test_result = None
    if payload.send_test_email and updates["SMTP_HOST"]:
        test_result = send_interview_report_email(
            to_email=recipient,
            candidate_name=current_user.full_name,
            session_data={"id": "smtp-check", "role_title": "SMTP Connectivity Verification", "company_name": "PLACEMENT AI"},
            report_data={
                "overall_score": 100.0,
                "readiness_verdict": "SMTP Auto-Email Enabled",
                "executive_summary": "Automatic email report delivery to your signed-in account is now active.",
                "strengths": ["Instant PDF report delivery configured cleanly"],
                "learning_recommendations": [],
            },
            pdf_bytes=None,
        )

    return {
        "saved": True,
        "configured": bool(s.smtp_host and (s.smtp_user or s.smtp_from) and has_creds),
        "has_password": bool(s.smtp_password),
        "recipient_email": recipient,
        "test_delivery": test_result,
    }


@router.post("/reports/demo-mobile-qr")
def create_demo_mobile_qr(
    payload: DemoEmailReportRequest,
    current_user: User = Depends(get_current_user),
):
    from app.core.config import get_settings
    from app.services.report_delivery import create_demo_mobile_report

    recipient = (
        payload.recipient_email
        or get_settings().smtp_default_to
        or current_user.email
    ).strip()
    token = create_demo_mobile_report(
        candidate_name=current_user.full_name,
        candidate_email=recipient,
        session_data=payload.session or {"id": "demo", "role_title": "AI Mock Interview"},
        report_data=payload.report or {"overall_score": 0},
        turns=payload.turns or [],
    )
    return {
        "token": token,
        "mobile_path": f"/mobile-report?token={token}",
        "pdf_api_path": f"/api/reports/mobile-download/{token}/pdf",
        "recipient_email": recipient,
    }


@router.post("/reports/demo-pdf")
def download_demo_report_pdf(
    payload: DemoEmailReportRequest,
    current_user: User = Depends(get_current_user),
):
    pdf_bytes = generate_interview_report_pdf(
        candidate_name=current_user.full_name,
        session_data=payload.session or {"id": "demo", "role_title": "AI Mock Interview"},
        report_data=payload.report or {"overall_score": 0},
        turns=payload.turns or [],
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="placement-ai-report-demo.pdf"'},
    )


@router.post("/reports/demo-email")
def send_demo_report_email(
    payload: DemoEmailReportRequest,
    current_user: User = Depends(get_current_user),
):
    from app.core.config import get_settings
    from app.services.email_service import send_interview_report_email
    from app.services.report_delivery import create_demo_mobile_report

    recipient = (
        payload.recipient_email
        or get_settings().smtp_default_to
        or current_user.email
    ).strip()
    session_data = payload.session or {"id": "demo", "role_title": "AI Mock Interview"}
    report_data = payload.report or {"overall_score": 0}
    turns = payload.turns or []

    token = create_demo_mobile_report(
        candidate_name=current_user.full_name,
        candidate_email=recipient,
        session_data=session_data,
        report_data=report_data,
        turns=turns,
    )
    mobile_path = f"/mobile-report?token={token}"
    base = payload.mobile_base_url or get_settings().frontend_origin
    mobile_url = f"{base.rstrip('/')}{mobile_path}" if base else ""

    pdf_bytes = generate_interview_report_pdf(
        candidate_name=current_user.full_name,
        session_data=session_data,
        report_data=report_data,
        turns=turns,
    )
    delivery = send_interview_report_email(
        to_email=recipient,
        candidate_name=current_user.full_name,
        session_data=session_data,
        report_data=report_data,
        pdf_bytes=pdf_bytes,
        mobile_report_url=mobile_url,
    )
    return {
        "email_delivery": delivery,
        "token": token,
        "mobile_path": mobile_path,
    }
