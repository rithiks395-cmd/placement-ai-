from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.ai_engine.llm_client import LLMClient
from app.core.config import get_local_lan_ip, get_settings
from app.core.deps import get_current_user, get_llm_override_headers, require_roles
from app.database.session import get_db
from app.models import (
    AuditLog,
    CampaignAssignment,
    InterviewReport,
    InterviewSession,
    PlacementCampaign,
    QuestionBankItem,
    Resume,
    User,
)
from app.schemas.api import AdminRoleUpdate, CampaignCreate
from app.services.avatar_provider import resolve_avatar_provider
from app.services.code_sandbox import CodeSandboxService

router = APIRouter(tags=["Placement Officer, Admin & System"])


@router.get("/system/status")
def system_status(
    llm_headers: dict = Depends(get_llm_override_headers),
):
    settings = get_settings()
    llm = LLMClient(
        override_key=llm_headers.get("api_key"),
        override_provider=llm_headers.get("provider"),
        override_model=llm_headers.get("model"),
    )
    sandbox = CodeSandboxService().status()
    avatar = resolve_avatar_provider()
    db_dialect = "postgresql" if "postgresql" in settings.database_url else "sqlite"
    return {
        "app_name": settings.app_name,
        "environment": settings.environment,
        "database_dialect": db_dialect,
        "lan_ip": get_local_lan_ip(),
        "ai_engine": {
            "configured": llm.is_configured(),
            "provider": llm.provider,
            "model": llm.model,
        },
        "avatar_engine": {
            "provider": avatar.provider_name,
            "configured": avatar.is_configured(),
        },
        "neural_tts_configured": bool(settings.elevenlabs_api_key or settings.openai_api_key),
        "code_sandbox": sandbox,
    }


@router.get("/officer/overview")
def officer_overview(
    current_user: User = Depends(require_roles("officer", "admin")),
    db: Session = Depends(get_db),
):
    students = db.query(User).filter(User.role == "student").all()
    sessions = db.query(InterviewSession).all()
    completed = [s for s in sessions if s.status == "completed" and s.overall_score is not None]
    reports = db.query(InterviewReport).all()
    campaigns = db.query(PlacementCampaign).order_by(PlacementCampaign.created_at.desc()).all()

    student_metrics = []
    dept_stats: dict[str, list[float]] = {}
    for idx, st in enumerate(students, start=1):
        st_sessions = [s for s in completed if s.user_id == st.id]
        avg_sc = (
            round(sum(s.overall_score for s in st_sessions) / len(st_sessions), 1)
            if st_sessions
            else 0.0
        )
        dept_stats.setdefault(st.department, [])
        if st_sessions:
            dept_stats[st.department].append(avg_sc)
        consent = bool((st.preferences or {}).get("share_with_placement_cell", False))
        student_metrics.append(
            {
                "id": st.id,
                "full_name": st.full_name if consent else f"Student #{idx} (Private)",
                "email": st.email if consent else "Consent not granted",
                "department": st.department,
                "graduation_year": st.graduation_year,
                "cgpa": st.cgpa if consent else None,
                "interviews_completed": len(st_sessions),
                "average_score": avg_sc if consent else None,
                "consent_granted": consent,
                "target_roles": st.target_roles or [],
            }
        )

    gap_counts: dict[str, int] = {}
    for rep in reports:
        for gap in rep.skill_gaps or []:
            gap_counts[gap] = gap_counts.get(gap, 0) + 1

    participating_students = len({s.user_id for s in sessions})
    return {
        "kpis": {
            "total_students": len(students),
            "participating_students": participating_students,
            "participation_rate": round(
                (participating_students / len(students) * 100) if students else 0.0, 1
            ),
            "completed_interviews": len(completed),
            "campus_average_score": round(
                sum(s.overall_score for s in completed) / len(completed), 1
            )
            if completed
            else 0.0,
            "active_campaigns": len([c for c in campaigns if c.status == "active"]),
        },
        "department_performance": [
            {
                "department": dept,
                "average_score": round(sum(scores) / len(scores), 1) if scores else 0.0,
                "active_students": len(scores),
            }
            for dept, scores in dept_stats.items()
        ],
        "campus_skill_gaps": [
            {"skill": k, "count": v}
            for k, v in sorted(gap_counts.items(), key=lambda x: -x[1])[:8]
        ],
        "students": student_metrics,
        "campaigns": [
            {
                "id": c.id,
                "title": c.title,
                "description": c.description,
                "target_department": c.target_department,
                "target_role": c.target_role,
                "company_focus": c.company_focus,
                "status": c.status,
                "assignments_count": len(c.assignments),
                "created_at": c.created_at.isoformat(),
            }
            for c in campaigns
        ],
    }


@router.post("/officer/campaigns", status_code=status.HTTP_201_CREATED)
def create_campaign(
    payload: CampaignCreate,
    current_user: User = Depends(require_roles("officer", "admin")),
    db: Session = Depends(get_db),
):
    campaign = PlacementCampaign(
        title=payload.title.strip(),
        description=payload.description.strip(),
        target_department=payload.target_department.strip(),
        target_role=payload.target_role.strip(),
        company_focus=payload.company_focus.strip(),
        deadline=payload.deadline,
        created_by_id=current_user.id,
    )
    db.add(campaign)
    db.flush()

    target_students = payload.student_ids
    if not target_students:
        q = db.query(User).filter(User.role == "student")
        if payload.target_department != "All Departments":
            q = q.filter(User.department == payload.target_department)
        target_students = [u.id for u in q.all()]

    for sid in target_students:
        db.add(CampaignAssignment(campaign_id=campaign.id, student_id=sid))

    db.commit()
    db.refresh(campaign)
    return {
        "id": campaign.id,
        "title": campaign.title,
        "assignments_count": len(target_students),
    }


@router.get("/student/campaigns")
def my_assigned_campaigns(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assigns = (
        db.query(CampaignAssignment)
        .filter(CampaignAssignment.student_id == current_user.id)
        .all()
    )
    return [
        {
            "assignment_id": a.id,
            "status": a.status,
            "campaign_id": a.campaign.id,
            "title": a.campaign.title,
            "target_role": a.campaign.target_role,
            "company_focus": a.campaign.company_focus,
            "description": a.campaign.description,
        }
        for a in assigns
        if a.campaign
    ]


@router.get("/admin/overview")
def admin_overview(
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    users = db.query(User).order_by(User.created_at.desc()).all()
    sessions_count = db.query(InterviewSession).count()
    resumes_count = db.query(Resume).count()
    questions_count = db.query(QuestionBankItem).count()
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(30).all()

    return {
        "metrics": {
            "total_users": len(users),
            "students": len([u for u in users if u.role == "student"]),
            "officers": len([u for u in users if u.role == "officer"]),
            "admins": len([u for u in users if u.role == "admin"]),
            "total_sessions": sessions_count,
            "total_resumes": resumes_count,
            "question_bank_count": questions_count,
        },
        "users": [
            {
                "id": u.id,
                "full_name": u.full_name,
                "email": u.email,
                "role": u.role,
                "department": u.department,
                "is_active": u.is_active,
                "created_at": u.created_at.isoformat(),
            }
            for u in users
        ],
        "audit_logs": [
            {
                "id": log.id,
                "user_id": log.user_id,
                "action": log.action,
                "resource": log.resource,
                "ip_address": log.ip_address,
                "created_at": log.created_at.isoformat(),
            }
            for log in logs
        ],
    }


@router.patch("/admin/users/{user_id}")
def admin_update_user(
    user_id: str,
    payload: AdminRoleUpdate,
    request: Request,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target.id == current_user.id and payload.is_active is False:
        raise HTTPException(status_code=400, detail="Cannot deactivate your own admin account.")

    if payload.role is not None:
        target.role = payload.role
    if payload.is_active is not None:
        target.is_active = payload.is_active

    db.add(
        AuditLog(
            user_id=current_user.id,
            action="admin.user_update",
            resource=f"user:{target.id}",
            details=payload.model_dump(exclude_none=True),
            ip_address=request.client.host if request.client else "",
        )
    )
    db.commit()
    return {
        "id": target.id,
        "role": target.role,
        "is_active": target.is_active,
    }
