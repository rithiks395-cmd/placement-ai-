from datetime import datetime, timezone
from fastapi import APIRouter, Body, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.ai_engine.engine import (
    PlacementAIEngine,
    compute_weighted_score,
    resolve_next_difficulty,
)
from app.ai_engine.llm_client import AIConfigurationError, AIProviderError, LLMClient
from app.core.deps import get_current_user, get_llm_override_headers
from app.database.session import get_db
from app.models import (
    ImprovementPlan,
    ImprovementTask,
    InterviewReport,
    InterviewSession,
    InterviewTurn,
    Resume,
    User,
)
from app.schemas.api import (
    AnswerSubmitRequest,
    InterviewCompleteRequest,
    InterviewConfigureRequest,
)
from app.services.avatar_provider import get_profile_by_id

FAREWELL_SPEECH = (
    "Thank you for attending the interview. It was nice speaking with you. "
    "Your performance report is being prepared. All the best for your placement preparation."
)

router = APIRouter(prefix="/interviews", tags=["AI Interview Engine"])


def _serialize_turn(t: InterviewTurn) -> dict:
    return {
        "id": t.id,
        "turn_number": t.turn_number,
        "question_text": t.question_text,
        "question_type": t.question_type,
        "difficulty_level": t.difficulty_level,
        "interviewer_emotion": getattr(t, "interviewer_emotion", "attentive") or "attentive",
        "conversational_reaction": getattr(t, "conversational_reaction", "") or "",
        "speaker_profile_id": getattr(t, "speaker_profile_id", "hr-1") or "hr-1",
        "expected_concepts": t.expected_concepts or [],
        "answer_text": t.answer_text,
        "answer_mode": t.answer_mode,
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
        "follow_up_triggered": t.follow_up_triggered,
        "created_at": t.created_at.isoformat(),
        "answered_at": t.answered_at.isoformat() if t.answered_at else None,
    }


def _serialize_session(s: InterviewSession, include_turns: bool = False) -> dict:
    data = {
        "id": s.id,
        "resume_id": s.resume_id,
        "job_role_id": s.job_role_id,
        "role_title": s.role_title,
        "company_name": s.company_name,
        "job_description": s.job_description,
        "selected_skills": s.selected_skills or [],
        "experience_level": s.experience_level,
        "interview_category": s.interview_category,
        "difficulty": s.difficulty,
        "mode": s.mode,
        "interviewer_profile": getattr(s, "interviewer_profile", "hr-1") or "hr-1",
        "panel_profiles": getattr(s, "interviewer_panel", None) or [getattr(s, "interviewer_profile", "hr-1") or "hr-1"],
        "interviewer_personality": getattr(s, "interviewer_personality", "hr") or "hr",
        "target_duration_minutes": getattr(s, "target_duration_minutes", 15) or 15,
        "total_questions": s.total_questions,
        "current_question_index": s.current_question_index,
        "status": s.status,
        "overall_score": s.overall_score,
        "technical_score": s.technical_score,
        "relevance_score": s.relevance_score,
        "completeness_score": s.completeness_score,
        "communication_score": s.communication_score,
        "problem_solving_score": s.problem_solving_score,
        "started_at": s.started_at.isoformat() if s.started_at else None,
        "completed_at": s.completed_at.isoformat() if s.completed_at else None,
        "duration_seconds": s.duration_seconds,
        "visual_metrics": getattr(s, "visual_metrics", None) or {},
        "created_at": s.created_at.isoformat(),
    }
    if include_turns:
        data["turns"] = [_serialize_turn(t) for t in s.turns]
        if s.report:
            data["report"] = {
                "id": s.report.id,
                "overall_score": s.report.overall_score,
                "strengths": s.report.strengths or [],
                "weaknesses": s.report.weaknesses or [],
                "skill_gaps": s.report.skill_gaps or [],
                "learning_recommendations": s.report.learning_recommendations or [],
                "executive_summary": s.report.executive_summary,
                "readiness_verdict": s.report.readiness_verdict,
                "ai_provider_used": s.report.ai_provider_used,
                "created_at": s.report.created_at.isoformat(),
            }
        else:
            data["report"] = None
    return data


async def _finalize_session(
    session: InterviewSession,
    db: Session,
    engine: PlacementAIEngine,
    user_id: str,
) -> InterviewReport:
    answered = [t for t in session.turns if t.weighted_score is not None]
    if not answered:
        raise HTTPException(
            status_code=400,
            detail="Cannot generate report without at least one evaluated answer.",
        )

    def _avg(attr: str) -> float:
        vals = [getattr(t, attr) for t in answered if getattr(t, attr) is not None]
        return round(sum(vals) / len(vals), 2) if vals else 0.0

    session.technical_score = _avg("technical_accuracy")
    session.relevance_score = _avg("relevance")
    session.completeness_score = _avg("completeness")
    session.communication_score = _avg("communication_clarity")
    session.problem_solving_score = _avg("problem_solving")
    session.overall_score = _avg("weighted_score")
    session.status = "completed"
    session.completed_at = datetime.now(timezone.utc)
    if session.started_at:
        started = session.started_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        session.duration_seconds = max(
            session.duration_seconds,
            int((session.completed_at - started).total_seconds()),
        )

    turns_summary = [
        {
            "turn": t.turn_number,
            "question": t.question_text,
            "type": t.question_type,
            "score": t.weighted_score,
            "correct_concepts": t.correct_concepts,
            "missing_concepts": t.missing_concepts,
            "suggested_next_topic": t.suggested_next_topic,
        }
        for t in answered
    ]
    dim_scores = {
        "technical_accuracy": session.technical_score,
        "relevance": session.relevance_score,
        "completeness": session.completeness_score,
        "communication_clarity": session.communication_score,
        "problem_solving": session.problem_solving_score,
    }

    ai_rep = await engine.generate_report(
        role_title=session.role_title,
        company_name=session.company_name,
        overall_score=session.overall_score,
        dimension_scores=dim_scores,
        turns_summary=turns_summary,
    )

    existing_report = (
        db.query(InterviewReport)
        .filter(InterviewReport.session_id == session.id)
        .first()
    )
    if existing_report:
        db.delete(existing_report)
        db.flush()

    report = InterviewReport(
        session_id=session.id,
        user_id=user_id,
        overall_score=session.overall_score,
        strengths=ai_rep.strengths,
        weaknesses=ai_rep.weaknesses,
        skill_gaps=ai_rep.skill_gaps,
        learning_recommendations=ai_rep.learning_recommendations,
        executive_summary=ai_rep.executive_summary,
        readiness_verdict=ai_rep.readiness_verdict,
        ai_provider_used=f"{engine.llm.provider}:{engine.llm.model}",
    )
    db.add(report)
    db.flush()

    # Generate updated personalized improvement plan
    try:
        weak_skills = ai_rep.skill_gaps or ai_rep.weaknesses or [session.role_title]
        ai_plan = await engine.generate_improvement_plan(
            role_title=session.role_title,
            weak_skills=weak_skills[:6],
            report_summary=ai_rep.executive_summary,
            skill_gaps=ai_rep.skill_gaps[:6],
        )
        plan = ImprovementPlan(
            user_id=user_id,
            source_report_id=report.id,
            weak_skills=ai_plan.weak_skills,
            recommended_topics=ai_plan.recommended_topics,
            daily_plan_summary=ai_plan.daily_plan_summary,
        )
        db.add(plan)
        db.flush()
        for task in ai_plan.tasks:
            db.add(
                ImprovementTask(
                    plan_id=plan.id,
                    user_id=user_id,
                    day_number=task.day_number,
                    title=task.title,
                    skill_tag=task.skill_tag,
                    task_type=task.task_type,
                    description=task.description,
                )
            )
    except Exception:
        # Do not block interview report delivery if plan generation hits transient rate limit
        pass

    db.commit()
    db.refresh(session)
    return report


@router.get("")
def list_interviews(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(InterviewSession)
        .filter(InterviewSession.user_id == current_user.id)
        .order_by(InterviewSession.created_at.desc())
        .all()
    )
    return [_serialize_session(s, include_turns=False) for s in rows]


@router.post("/configure", status_code=status.HTTP_201_CREATED)
def configure_interview(
    payload: InterviewConfigureRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.resume_id:
        res = (
            db.query(Resume)
            .filter(Resume.id == payload.resume_id, Resume.user_id == current_user.id)
            .first()
        )
        if not res:
            raise HTTPException(status_code=404, detail="Selected resume not found.")

    cleaned_panel = list(
        dict.fromkeys([p for p in (payload.panel_profiles or []) if isinstance(p, str) and p.strip()])
    )[:3]
    if not cleaned_panel:
        cleaned_panel = [payload.interviewer_profile]

    session = InterviewSession(
        user_id=current_user.id,
        resume_id=payload.resume_id,
        job_role_id=payload.job_role_id,
        role_title=payload.role_title.strip(),
        company_name=payload.company_name.strip(),
        job_description=payload.job_description.strip(),
        selected_skills=payload.selected_skills,
        experience_level=payload.experience_level,
        interview_category=payload.interview_category,
        difficulty=payload.difficulty,
        mode=payload.mode,
        interviewer_profile=cleaned_panel[0],
        interviewer_panel=cleaned_panel,
        interviewer_personality=payload.interviewer_personality,
        target_duration_minutes=payload.target_duration_minutes,
        total_questions=payload.total_questions,
        status="configured",
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return _serialize_session(session, include_turns=True)


@router.post("/{session_id}/start")
async def start_interview(
    session_id: str,
    current_user: User = Depends(get_current_user),
    llm_headers: dict = Depends(get_llm_override_headers),
    db: Session = Depends(get_db),
):
    session = (
        db.query(InterviewSession)
        .filter(
            InterviewSession.id == session_id,
            InterviewSession.user_id == current_user.id,
        )
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Interview session not found.")

    if session.turns:
        return _serialize_session(session, include_turns=True)

    llm = LLMClient(
        override_key=llm_headers.get("api_key"),
        override_provider=llm_headers.get("provider"),
        override_model=llm_headers.get("model"),
    )
    if not llm.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Live AI Interview requires configured LLM credentials (GEMINI_API_KEY or OPENAI_API_KEY). "
                "Add a key in `.env` or Settings -> AI Provider."
            ),
        )

    resume_summary = None
    if session.resume_id:
        res = db.query(Resume).filter(Resume.id == session.resume_id).first()
        if res:
            resume_summary = res.extracted_data

    diff_alias = {"beginner": "easy", "intermediate": "medium", "advanced": "hard"}
    initial_diff = "medium" if session.difficulty == "adaptive" else diff_alias.get(session.difficulty, session.difficulty)
    panel = getattr(session, "interviewer_panel", None) or [getattr(session, "interviewer_profile", "hr-1") or "hr-1"]
    active_speaker_id = panel[0]
    profile = get_profile_by_id(active_speaker_id)
    engine = PlacementAIEngine(llm)
    try:
        q = await engine.generate_next_question(
            role_title=session.role_title,
            company_name=session.company_name,
            interview_category=session.interview_category,
            difficulty_level=initial_diff,
            experience_level=session.experience_level,
            selected_skills=session.selected_skills or [],
            job_description=session.job_description or "",
            resume_summary=resume_summary,
            prior_turns=[],
            turn_number=1,
            total_questions=session.total_questions,
            interviewer_name=f"{profile['name']} ({profile['role']})",
            interviewer_personality=getattr(session, "interviewer_personality", "hr") or "hr",
            candidate_name=current_user.full_name,
        )
    except (AIConfigurationError, AIProviderError) as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    q_text = (
        f"{q.interviewer_transition.strip()} {q.question_text.strip()}".strip()
        if q.interviewer_transition
        else q.question_text.strip()
    )
    turn = InterviewTurn(
        session_id=session.id,
        turn_number=1,
        question_text=q_text,
        question_type=q.question_type,
        difficulty_level=q.difficulty_level,
        interviewer_emotion=getattr(q, "interviewer_emotion", "greeting") or "greeting",
        speaker_profile_id=active_speaker_id,
        expected_concepts=q.expected_concepts,
    )
    session.status = "in_progress"
    session.current_question_index = 1
    session.started_at = datetime.now(timezone.utc)
    db.add(turn)
    db.commit()
    db.refresh(session)
    return _serialize_session(session, include_turns=True)


@router.post("/{session_id}/answer")
async def submit_answer(
    session_id: str,
    payload: AnswerSubmitRequest,
    current_user: User = Depends(get_current_user),
    llm_headers: dict = Depends(get_llm_override_headers),
    db: Session = Depends(get_db),
):
    session = (
        db.query(InterviewSession)
        .filter(
            InterviewSession.id == session_id,
            InterviewSession.user_id == current_user.id,
        )
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    if session.status == "completed":
        raise HTTPException(status_code=400, detail="Interview is already completed.")

    pending_turn = next((t for t in session.turns if t.answer_text is None), None)
    if not pending_turn:
        raise HTTPException(status_code=400, detail="No pending question to answer.")

    llm = LLMClient(
        override_key=llm_headers.get("api_key"),
        override_provider=llm_headers.get("provider"),
        override_model=llm_headers.get("model"),
    )
    if not llm.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="LLM API credentials are not configured.",
        )

    engine = PlacementAIEngine(llm)
    personality = getattr(session, "interviewer_personality", "hr") or "hr"
    profile = get_profile_by_id(getattr(session, "interviewer_profile", "female-hr") or "female-hr")
    prior_context = [
        {"turn": t.turn_number, "question": t.question_text, "answer": t.answer_text}
        for t in session.turns
        if t.answer_text is not None
    ]
    allow_follow_up = len(session.turns) < session.total_questions and not pending_turn.follow_up_triggered
    try:
        ev = await engine.evaluate_answer(
            role_title=session.role_title,
            question_text=pending_turn.question_text,
            question_type=pending_turn.question_type,
            difficulty_level=pending_turn.difficulty_level,
            expected_concepts=pending_turn.expected_concepts or [],
            answer_text=payload.answer_text.strip(),
            allow_follow_up=allow_follow_up,
            interviewer_personality=personality,
            prior_turns=prior_context,
        )
    except (AIConfigurationError, AIProviderError) as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    weighted = compute_weighted_score(ev)
    pending_turn.answer_text = payload.answer_text.strip()
    pending_turn.answer_mode = payload.answer_mode
    pending_turn.technical_accuracy = ev.technical_accuracy
    pending_turn.relevance = ev.relevance
    pending_turn.completeness = ev.completeness
    pending_turn.communication_clarity = ev.communication_clarity
    pending_turn.problem_solving = ev.problem_solving
    pending_turn.weighted_score = weighted
    pending_turn.correct_concepts = ev.correct_concepts
    pending_turn.missing_concepts = ev.missing_concepts
    pending_turn.incorrect_info = ev.incorrect_info
    pending_turn.improved_sample_answer = ev.improved_sample_answer
    pending_turn.explanation = ev.explanation
    pending_turn.suggested_next_topic = ev.suggested_next_topic
    pending_turn.conversational_reaction = getattr(ev, "conversational_reaction", "") or ""
    pending_turn.interviewer_emotion = getattr(ev, "interviewer_emotion", "approving") or "approving"
    pending_turn.answered_at = datetime.now(timezone.utc)
    if payload.duration_seconds > 0:
        session.duration_seconds = payload.duration_seconds
    if payload.visual_metrics and payload.visual_metrics.get("camera_enabled"):
        session.visual_metrics = payload.visual_metrics

    db.flush()

    next_turn_obj = None
    if len(session.turns) < session.total_questions:
        next_diff = (
            resolve_next_difficulty(
                pending_turn.difficulty_level, weighted, ev.difficulty_adjustment
            )
            if session.difficulty == "adaptive"
            else session.difficulty
        )
        next_num = len(session.turns) + 1
        panel = getattr(session, "interviewer_panel", None) or [getattr(session, "interviewer_profile", "hr-1") or "hr-1"]
        next_speaker_id = panel[(next_num - 1) % len(panel)]
        next_speaker_prof = get_profile_by_id(next_speaker_id)
        speaker_personality = next_speaker_prof.get("default_personality") or personality
        critical_emotions = {"disapproving", "concerned", "serious", "skeptical", "corrective", "thoughtful"}
        eval_emotion = getattr(ev, "interviewer_emotion", "inquisitive") or "inquisitive"
        is_corrective = bool(ev.incorrect_info) or weighted < 62.0 or eval_emotion in critical_emotions
        reaction_prefix = (getattr(ev, "conversational_reaction", "") or "").strip()

        if allow_follow_up and ev.should_follow_up and ev.follow_up_question and len(panel) == 1:
            prev_speaker_id = getattr(pending_turn, "speaker_profile_id", panel[0]) or panel[0]
            fu_text = (
                f"{reaction_prefix} {ev.follow_up_question.strip()}".strip()
                if reaction_prefix
                else ev.follow_up_question.strip()
            )
            fu_emotion = eval_emotion if (is_corrective or eval_emotion in {"encouraging", "approving"}) else "inquisitive"
            next_turn_obj = InterviewTurn(
                session_id=session.id,
                turn_number=next_num,
                question_text=fu_text,
                question_type="follow_up",
                difficulty_level=next_diff,
                interviewer_emotion=fu_emotion,
                conversational_reaction=reaction_prefix,
                speaker_profile_id=prev_speaker_id,
                expected_concepts=ev.follow_up_expected_concepts,
                follow_up_triggered=True,
            )
        else:
            resume_summary = None
            if session.resume_id:
                res = db.query(Resume).filter(Resume.id == session.resume_id).first()
                if res:
                    resume_summary = res.extracted_data
            prior = [
                {
                    "turn": t.turn_number,
                    "question": t.question_text,
                    "answer": t.answer_text,
                    "score": t.weighted_score,
                    "incorrect_info": t.incorrect_info,
                    "evaluation_emotion": t.interviewer_emotion,
                }
                for t in session.turns
            ]
            # Tailor category focus dynamically for multi-interviewer panels (HR -> Tech/Project -> Founder)
            turn_category = session.interview_category
            if len(panel) > 1:
                if "hr" in next_speaker_id:
                    turn_category = "hr"
                elif "tech" in next_speaker_id:
                    turn_category = "project_based" if resume_summary else "technical"
                elif next_speaker_id == "founder":
                    turn_category = "mixed"
            try:
                nq = await engine.generate_next_question(
                    role_title=session.role_title,
                    company_name=session.company_name,
                    interview_category=turn_category,
                    difficulty_level=next_diff,
                    experience_level=session.experience_level,
                    selected_skills=session.selected_skills or [],
                    job_description=session.job_description or "",
                    resume_summary=resume_summary,
                    prior_turns=prior,
                    turn_number=next_num,
                    total_questions=session.total_questions,
                    interviewer_name=f"{next_speaker_prof['name']} ({next_speaker_prof['role']})",
                    interviewer_personality=speaker_personality,
                    candidate_name=current_user.full_name,
                )
            except (AIConfigurationError, AIProviderError) as exc:
                raise HTTPException(status_code=502, detail=str(exc)) from exc

            if is_corrective and reaction_prefix:
                transition = reaction_prefix
            else:
                transition = (nq.interviewer_transition or reaction_prefix).strip()
            q_text = (
                f"{transition} {nq.question_text.strip()}".strip()
                if transition
                else nq.question_text.strip()
            )
            nq_emotion = getattr(nq, "interviewer_emotion", "attentive") or "attentive"
            final_emotion = eval_emotion if (is_corrective and nq_emotion not in critical_emotions) else nq_emotion
            next_turn_obj = InterviewTurn(
                session_id=session.id,
                turn_number=next_num,
                question_text=q_text,
                question_type=nq.question_type,
                difficulty_level=nq.difficulty_level,
                interviewer_emotion=final_emotion,
                conversational_reaction=transition,
                speaker_profile_id=next_speaker_id,
                expected_concepts=nq.expected_concepts,
            )

        session.current_question_index = next_num
        db.add(next_turn_obj)
        db.commit()
        db.refresh(session)
        return {
            "evaluated_turn": _serialize_turn(pending_turn),
            "next_turn": _serialize_turn(next_turn_obj),
            "session": _serialize_session(session, include_turns=True),
        }

    # Final turn answered -> finalize session & generate report
    try:
        await _finalize_session(session, db, engine, current_user.id)
    except AIProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    from app.core.config import get_settings
    from app.services.report_delivery import send_session_report_to_user_email

    delivery_bundle = send_session_report_to_user_email(
        session_id=session.id,
        user=current_user,
        db=db,
        mobile_base_url=get_settings().frontend_origin,
    )

    return {
        "evaluated_turn": _serialize_turn(pending_turn),
        "next_turn": None,
        "farewell_message": FAREWELL_SPEECH,
        "session": _serialize_session(session, include_turns=True),
        "email_delivery": delivery_bundle["email_delivery"],
        "mobile_report_path": delivery_bundle["mobile_path"],
        "mobile_report_token": delivery_bundle["token"],
    }


@router.post("/{session_id}/complete")
async def complete_interview(
    session_id: str,
    payload: InterviewCompleteRequest | None = Body(default=None),
    current_user: User = Depends(get_current_user),
    llm_headers: dict = Depends(get_llm_override_headers),
    db: Session = Depends(get_db),
):
    session = (
        db.query(InterviewSession)
        .filter(
            InterviewSession.id == session_id,
            InterviewSession.user_id == current_user.id,
        )
        .first()
    )
    if not session:
        raise HTTPException(status_code=404, detail="Interview session not found.")

    if payload and payload.visual_metrics:
        if payload.visual_metrics.get("camera_enabled") or not session.visual_metrics:
            session.visual_metrics = payload.visual_metrics

    if session.status == "completed" and session.report:
        db.commit()
        db.refresh(session)
        return _serialize_session(session, include_turns=True)

    llm = LLMClient(
        override_key=llm_headers.get("api_key"),
        override_provider=llm_headers.get("provider"),
        override_model=llm_headers.get("model"),
    )
    if not llm.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="LLM API credentials are not configured.",
        )

    engine = PlacementAIEngine(llm)
    try:
        await _finalize_session(session, db, engine, current_user.id)
    except AIProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    from app.core.config import get_settings
    from app.services.report_delivery import send_session_report_to_user_email

    delivery_bundle = send_session_report_to_user_email(
        session_id=session.id,
        user=current_user,
        db=db,
        mobile_base_url=get_settings().frontend_origin,
    )

    out = _serialize_session(session, include_turns=True)
    out["farewell_message"] = FAREWELL_SPEECH
    out["email_delivery"] = delivery_bundle["email_delivery"]
    out["mobile_report_path"] = delivery_bundle["mobile_path"]
    out["mobile_report_token"] = delivery_bundle["token"]
    return out


@router.get("/{session_id}")
def get_interview(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(InterviewSession).filter(InterviewSession.id == session_id)
    if current_user.role == "student":
        query = query.filter(InterviewSession.user_id == current_user.id)
    session = query.first()
    if not session:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    if current_user.role == "officer" and session.user_id != current_user.id:
        owner = db.query(User).filter(User.id == session.user_id).first()
        if not owner or not (owner.preferences or {}).get("share_with_placement_cell", False):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Student has not authorized sharing individual interview sessions with the Placement Cell.",
            )
    return _serialize_session(session, include_turns=True)
