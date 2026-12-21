import io
import uuid
from pathlib import Path
import docx
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.ai_engine.engine import PlacementAIEngine
from app.ai_engine.llm_client import AIConfigurationError, AIProviderError, LLMClient
from app.core.config import get_settings
from app.core.deps import get_current_user, get_llm_override_headers
from app.database.session import get_db
from app.models import Resume, User
from app.schemas.api import ResumeUpdate
from app.services.resume_parser import (
    extract_baseline_resume_fields,
    extract_text_from_file,
)

router = APIRouter(prefix="/resumes", tags=["Resume Intelligence"])

ALLOWED_EXTENSIONS = {".pdf", ".docx"}


def _serialize_resume(r: Resume) -> dict:
    return {
        "id": r.id,
        "filename": r.filename,
        "file_type": r.file_type,
        "file_size": r.file_size,
        "raw_text_preview": (r.raw_text or "")[:1000],
        "extracted_data": r.extracted_data or {},
        "ai_analysis": r.ai_analysis or {},
        "created_at": r.created_at.isoformat(),
        "updated_at": r.updated_at.isoformat(),
    }


def _validate_magic_bytes(ext: str, content: bytes) -> None:
    if ext == ".pdf" and not content.startswith(b"%PDF"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is not a valid PDF document.",
        )
    if ext == ".docx" and not content.startswith(b"PK"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is not a valid DOCX archive.",
        )


@router.get("")
def list_resumes(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Resume)
        .filter(Resume.user_id == current_user.id)
        .order_by(Resume.created_at.desc())
        .all()
    )
    return [_serialize_resume(r) for r in rows]


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_resume(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    llm_headers: dict = Depends(get_llm_override_headers),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename.")
    ext = Path(file.filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Only PDF and DOCX files are supported.",
        )

    content = await file.read()
    max_bytes = settings.max_resume_size_mb * 1024 * 1024
    if len(content) == 0 or len(content) > max_bytes:
        raise HTTPException(
            status_code=400,
            detail=f"Resume size must be between 1 byte and {settings.max_resume_size_mb} MB.",
        )

    _validate_magic_bytes(ext, content)

    try:
        raw_text, file_type = extract_text_from_file(content, file.filename)
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Unable to parse resume document: {exc}",
        ) from exc

    upload_root = Path(settings.upload_dir) / current_user.id
    upload_root.mkdir(parents=True, exist_ok=True)
    safe_name = f"{uuid.uuid4().hex}{ext}"
    stored_path = upload_root / safe_name
    stored_path.write_bytes(content)

    baseline = extract_baseline_resume_fields(raw_text, fallback_name=current_user.full_name)

    ai_analysis: dict = {
        "ai_status": "not_run",
        "message": "Baseline PDF/DOCX text extraction succeeded.",
        "technical_questions": [],
        "project_questions": [],
        "skill_questions": [],
        "recommended_roles": [],
        "missing_skills": [],
        "ats_readiness_score": None,
        "summary": "",
    }
    extracted_final = baseline

    llm = LLMClient(
        override_key=llm_headers.get("api_key"),
        override_provider=llm_headers.get("provider"),
        override_model=llm_headers.get("model"),
    )
    if llm.is_configured() and raw_text.strip():
        engine = PlacementAIEngine(llm)
        try:
            ai_res = await engine.analyze_resume(raw_text, baseline)
            extracted_final = ai_res.extracted.model_dump()
            if not extracted_final.get("email"):
                extracted_final["email"] = baseline.get("email", "")
            if not extracted_final.get("phone"):
                extracted_final["phone"] = baseline.get("phone", "")
            ai_analysis = {
                "ai_status": "completed",
                "provider": llm.provider,
                "model": llm.model,
                "technical_questions": ai_res.technical_questions,
                "project_questions": ai_res.project_questions,
                "skill_questions": ai_res.skill_questions,
                "recommended_roles": ai_res.recommended_roles,
                "missing_skills": ai_res.missing_skills,
                "ats_readiness_score": ai_res.ats_readiness_score,
                "summary": ai_res.summary,
            }
        except (AIConfigurationError, AIProviderError) as exc:
            ai_analysis["ai_status"] = "provider_error"
            ai_analysis["message"] = str(exc)
    elif not llm.is_configured():
        ai_analysis["ai_status"] = "llm_not_configured"
        ai_analysis["message"] = (
            "Resume text parsed successfully. Configure GEMINI_API_KEY or OPENAI_API_KEY "
            "to run live LLM question & skill-gap intelligence."
        )

    resume = Resume(
        user_id=current_user.id,
        filename=Path(file.filename).name[:255],
        file_type=file_type,
        file_size=len(content),
        stored_path=str(stored_path),
        raw_text=raw_text,
        extracted_data=extracted_final,
        ai_analysis=ai_analysis,
    )
    db.add(resume)
    db.commit()
    db.refresh(resume)
    return _serialize_resume(resume)


@router.post("/sample-demo", status_code=status.HTTP_201_CREATED)
async def create_sample_demo_resume(
    current_user: User = Depends(get_current_user),
    llm_headers: dict = Depends(get_llm_override_headers),
    db: Session = Depends(get_db),
):
    """Generates a genuine DOCX resume in memory and runs the real parser pipeline for judge demos."""
    doc = docx.Document()
    doc.add_paragraph(current_user.full_name or "Rithik Kumar")
    doc.add_paragraph(f"{current_user.email} | +91 9876543210")
    doc.add_paragraph("Education")
    doc.add_paragraph(
        f"B.E. / Diploma in {current_user.department}, {current_user.college_name} (CGPA: {current_user.cgpa})"
    )
    doc.add_paragraph("Skills")
    doc.add_paragraph("Python, Java, JavaScript, React, FastAPI, PostgreSQL, Docker, REST API, IoT, ESP32")
    doc.add_paragraph("Projects")
    doc.add_paragraph(
        "RFID Smart Campus Attendance System — ESP32 RFID reader synced via REST API to SQL database with duplicate-scan prevention."
    )
    doc.add_paragraph(
        "Full Stack Placement Portal — Built React + FastAPI web platform with JWT auth and real-time analytics."
    )
    doc.add_paragraph("Internships")
    doc.add_paragraph("Full Stack Web Engineering Intern — Built REST APIs and responsive React dashboards.")
    doc.add_paragraph("Certifications")
    doc.add_paragraph("AWS Cloud Foundations, Python Data Structures & Algorithms")

    buf = io.BytesIO()
    doc.save(buf)
    content = buf.getvalue()

    settings = get_settings()
    raw_text, file_type = extract_text_from_file(content, "Sample_Judge_Resume.docx")
    upload_root = Path(settings.upload_dir) / current_user.id
    upload_root.mkdir(parents=True, exist_ok=True)
    stored_path = upload_root / f"{uuid.uuid4().hex}.docx"
    stored_path.write_bytes(content)

    baseline = extract_baseline_resume_fields(raw_text, fallback_name=current_user.full_name)
    ai_analysis = {
        "ai_status": "llm_not_configured",
        "message": "Real DOCX sample parsed successfully. Configure GEMINI_API_KEY or OPENAI_API_KEY to run LLM enrichment.",
        "technical_questions": [],
        "project_questions": [],
        "skill_questions": [],
        "recommended_roles": [],
        "missing_skills": [],
        "ats_readiness_score": None,
        "summary": "",
    }
    extracted_final = baseline

    llm = LLMClient(
        override_key=llm_headers.get("api_key"),
        override_provider=llm_headers.get("provider"),
        override_model=llm_headers.get("model"),
    )
    if llm.is_configured():
        engine = PlacementAIEngine(llm)
        try:
            ai_res = await engine.analyze_resume(raw_text, baseline)
            extracted_final = ai_res.extracted.model_dump()
            ai_analysis = {
                "ai_status": "completed",
                "provider": llm.provider,
                "model": llm.model,
                "technical_questions": ai_res.technical_questions,
                "project_questions": ai_res.project_questions,
                "skill_questions": ai_res.skill_questions,
                "recommended_roles": ai_res.recommended_roles,
                "missing_skills": ai_res.missing_skills,
                "ats_readiness_score": ai_res.ats_readiness_score,
                "summary": ai_res.summary,
            }
        except (AIConfigurationError, AIProviderError) as exc:
            ai_analysis["ai_status"] = "provider_error"
            ai_analysis["message"] = str(exc)

    resume = Resume(
        user_id=current_user.id,
        filename="Sample_Judge_Resume.docx",
        file_type=file_type,
        file_size=len(content),
        stored_path=str(stored_path),
        raw_text=raw_text,
        extracted_data=extracted_final,
        ai_analysis=ai_analysis,
    )
    db.add(resume)
    db.commit()
    db.refresh(resume)
    return _serialize_resume(resume)


@router.get("/{resume_id}")
def get_resume(
    resume_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")
    return _serialize_resume(resume)


@router.put("/{resume_id}")
def update_resume(
    resume_id: str,
    payload: ResumeUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")
    resume.extracted_data = payload.extracted_data.model_dump()
    db.commit()
    db.refresh(resume)
    return _serialize_resume(resume)


@router.post("/{resume_id}/analyze")
async def analyze_resume(
    resume_id: str,
    current_user: User = Depends(get_current_user),
    llm_headers: dict = Depends(get_llm_override_headers),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")

    llm = LLMClient(
        override_key=llm_headers.get("api_key"),
        override_provider=llm_headers.get("provider"),
        override_model=llm_headers.get("model"),
    )
    if not llm.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "LLM API credentials are not configured. Set GEMINI_API_KEY or OPENAI_API_KEY "
                "in .env or configure a session key in Settings -> AI Provider."
            ),
        )

    engine = PlacementAIEngine(llm)
    try:
        ai_res = await engine.analyze_resume(
            resume.raw_text or str(resume.extracted_data), resume.extracted_data or {}
        )
    except AIProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    merged = ai_res.extracted.model_dump()
    if not merged.get("email") and resume.extracted_data:
        merged["email"] = resume.extracted_data.get("email", "")
    if not merged.get("phone") and resume.extracted_data:
        merged["phone"] = resume.extracted_data.get("phone", "")

    resume.extracted_data = merged
    resume.ai_analysis = {
        "ai_status": "completed",
        "provider": llm.provider,
        "model": llm.model,
        "technical_questions": ai_res.technical_questions,
        "project_questions": ai_res.project_questions,
        "skill_questions": ai_res.skill_questions,
        "recommended_roles": ai_res.recommended_roles,
        "missing_skills": ai_res.missing_skills,
        "ats_readiness_score": ai_res.ats_readiness_score,
        "summary": ai_res.summary,
    }
    db.commit()
    db.refresh(resume)
    return _serialize_resume(resume)


@router.delete("/{resume_id}")
def delete_resume(
    resume_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")
    try:
        p = Path(resume.stored_path)
        if p.exists():
            p.unlink()
    except Exception:
        pass
    db.delete(resume)
    db.commit()
    return {"message": "Resume deleted."}


@router.post("/mobile-token")
def create_mobile_resume_token(
    current_user: User = Depends(get_current_user),
):
    from app.core.security import create_action_token

    token = create_action_token(
        purpose="mobile_resume_upload",
        subject=current_user.id,
        extra={"email": current_user.email, "name": current_user.full_name},
        expires_minutes=60,
    )
    return {
        "token": token,
        "expires_in_seconds": 3600,
        "upload_path": f"/mobile-upload?token={token}",
    }


@router.get("/mobile-session/{token}")
def verify_mobile_resume_session(token: str, db: Session = Depends(get_db)):
    from app.core.security import decode_action_token

    try:
        payload = decode_action_token(token, "mobile_resume_upload")
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="QR upload link is invalid or expired. Generate a fresh QR code on your computer.",
        )

    user = db.query(User).filter(User.id == payload.get("sub")).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student account not found.")

    settings = get_settings()
    return {
        "valid": True,
        "student_name": user.full_name,
        "email": user.email,
        "max_size_mb": settings.max_resume_size_mb,
    }


@router.post("/mobile-upload/{token}", status_code=status.HTTP_201_CREATED)
async def mobile_upload_resume(
    token: str,
    file: UploadFile = File(...),
    llm_headers: dict = Depends(get_llm_override_headers),
    db: Session = Depends(get_db),
):
    from app.core.security import decode_action_token

    try:
        payload = decode_action_token(token, "mobile_resume_upload")
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="QR upload link is invalid or expired. Generate a new QR code on your computer.",
        )

    target_user = db.query(User).filter(User.id == payload.get("sub")).first()
    if not target_user or not target_user.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student account not found.")

    raw_name = Path(file.filename or "mobile_resume.pdf").name
    ext = Path(raw_name).suffix.lower()
    if ext not in {".pdf", ".docx"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF and DOCX files are supported.",
        )

    settings = get_settings()
    content = await file.read()
    max_bytes = settings.max_resume_size_mb * 1024 * 1024
    if not content or len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Resume size must be between 1 byte and {settings.max_resume_size_mb} MB.",
        )

    _validate_magic_bytes(ext, content)

    try:
        raw_text, file_type = extract_text_from_file(content, raw_name)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Could not extract text from uploaded file: {exc}",
        ) from exc

    if not raw_text or len(raw_text.strip()) < 15:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file appears empty or scanned without readable text.",
        )

    upload_root = Path(settings.upload_dir) / target_user.id
    upload_root.mkdir(parents=True, exist_ok=True)
    safe_name = f"{uuid.uuid4().hex}{ext}"
    stored_path = upload_root / safe_name
    stored_path.write_bytes(content)

    baseline = extract_baseline_resume_fields(raw_text, fallback_name=target_user.full_name)
    ai_analysis = {
        "ai_status": "not_configured",
        "technical_questions": [],
        "project_questions": [],
        "skill_questions": [],
        "recommended_roles": [],
        "missing_skills": [],
        "ats_readiness_score": None,
        "summary": "",
    }
    extracted_final = baseline

    llm = LLMClient(
        override_key=llm_headers.get("api_key"),
        override_provider=llm_headers.get("provider"),
        override_model=llm_headers.get("model"),
    )
    if llm.is_configured():
        engine = PlacementAIEngine(llm)
        try:
            ai_res = await engine.analyze_resume(raw_text, baseline)
            extracted_final = ai_res.extracted.model_dump()
            ai_analysis = {
                "ai_status": "completed",
                "provider": llm.provider,
                "model": llm.model,
                "technical_questions": ai_res.technical_questions,
                "project_questions": ai_res.project_questions,
                "skill_questions": ai_res.skill_questions,
                "recommended_roles": ai_res.recommended_roles,
                "missing_skills": ai_res.missing_skills,
                "ats_readiness_score": ai_res.ats_readiness_score,
                "summary": ai_res.summary,
            }
        except (AIConfigurationError, AIProviderError) as exc:
            ai_analysis["ai_status"] = "provider_error"
            ai_analysis["message"] = str(exc)

    resume = Resume(
        user_id=target_user.id,
        filename=raw_name,
        file_type=file_type,
        file_size=len(content),
        stored_path=str(stored_path),
        raw_text=raw_text,
        extracted_data=extracted_final,
        ai_analysis=ai_analysis,
    )
    db.add(resume)
    db.commit()
    db.refresh(resume)
    return _serialize_resume(resume)
