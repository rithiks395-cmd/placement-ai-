import io
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

import docx
from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

# Configure isolated test SQLite DB before importing app
_TEMP_DIR = tempfile.mkdtemp(prefix="placement_ai_test_")
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_TEMP_DIR, 'test.db').as_posix()}"
os.environ["UPLOAD_DIR"] = str(Path(_TEMP_DIR, "uploads"))
os.environ["SECRET_KEY"] = "test-secret-key-for-unit-tests-only-64-chars-long-1234567890"
os.environ["RATE_LIMIT_DEFAULT"] = "1000/minute"
os.environ["GEMINI_API_KEY"] = ""
os.environ["OPENAI_API_KEY"] = ""
os.environ["ELEVENLABS_API_KEY"] = ""
os.environ["LLM_API_KEY"] = ""
os.environ["CODE_SANDBOX_PROVIDER"] = "disabled"

from app.ai_engine.schemas import (  # noqa: E402
    AIAnswerEvaluationSchema,
    AIGeneratedQuestionSchema,
    AIImprovementPlanSchema,
    AIInterviewReportSchema,
    AIPlanTaskItem,
    AIResumeAnalysisSchema,
    AIResumeExtractedSchema,
    ResumeProjectItem,
)
from app.core.config import get_settings  # noqa: E402

get_settings.cache_clear()
from main import app  # noqa: E402


def _make_sample_docx() -> bytes:
    doc = docx.Document()
    doc.add_paragraph("Rithik Kumar")
    doc.add_paragraph("rithik@example.com | +91 9876543210")
    doc.add_paragraph("Education")
    doc.add_paragraph("B.E. Computer Science & Engineering, SRIT (CGPA: 8.9)")
    doc.add_paragraph("Skills")
    doc.add_paragraph("Python, React, FastAPI, PostgreSQL, Docker, Machine Learning")
    doc.add_paragraph("Projects")
    doc.add_paragraph("Smart Campus Placement Coach built with React and FastAPI")
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def _make_sample_pdf() -> bytes:
    # Minimal valid PDF 1.4 with readable uncompressed text stream
    stream = b"BT /F1 12 Tf 72 720 Td (Aarav Student Python React FastAPI SQL) Tj ET"
    pdf = (
        b"%PDF-1.4\n"
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n"
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n"
        b"4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n"
        + f"5 0 obj << /Length {len(stream)} >>\nstream\n".encode("ascii")
        + stream
        + b"\nendstream endobj\n"
        b"xref\n0 6\n0000000000 65535 f \n"
        b"trailer << /Size 6 /Root 1 0 R >>\nstartxref\n0\n%%EOF"
    )
    return pdf


class PlacementAITestSuite(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        cls.client.__enter__()

    @classmethod
    def tearDownClass(cls):
        cls.client.__exit__(None, None, None)

    def _auth_header(self, email: str, password: str) -> dict:
        resp = self.client.post("/api/auth/login", json={"email": email, "password": password})
        self.assertEqual(resp.status_code, 200, resp.text)
        token = resp.json()["access_token"]
        return {"Authorization": f"Bearer {token}"}

    def test_01_health_and_system_status(self):
        r = self.client.get("/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "ok")

        s = self.client.get("/api/system/status")
        self.assertEqual(s.status_code, 200)
        data = s.json()
        self.assertFalse(data["ai_engine"]["configured"])
        self.assertFalse(data["code_sandbox"]["configured"])

    def test_02_register_login_and_rbac(self):
        reg = self.client.post(
            "/api/auth/register",
            json={
                "email": "newstudent@srit.edu",
                "password": "StrongPassword123",
                "full_name": "Neha Sharma",
                "role": "student",
                "college_name": "SRIT Campus",
                "department": "CSE",
                "graduation_year": 2027,
                "cgpa": 8.7,
            },
        )
        self.assertEqual(reg.status_code, 201, reg.text)
        student_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

        me = self.client.get("/api/auth/me", headers=student_headers)
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()["email"], "newstudent@srit.edu")

        # Student cannot access officer or admin routes
        self.assertEqual(self.client.get("/api/officer/overview", headers=student_headers).status_code, 403)
        self.assertEqual(self.client.get("/api/admin/overview", headers=student_headers).status_code, 403)

        # Seeded officer can access officer overview, not admin overview
        officer_headers = self._auth_header("officer@srit.edu", "Officer@123")
        off_res = self.client.get("/api/officer/overview", headers=officer_headers)
        self.assertEqual(off_res.status_code, 200)
        self.assertIn("kpis", off_res.json())
        self.assertEqual(self.client.get("/api/admin/overview", headers=officer_headers).status_code, 403)

        # Seeded admin can access admin overview
        admin_headers = self._auth_header("admin@srit.edu", "Admin@123")
        adm_res = self.client.get("/api/admin/overview", headers=admin_headers)
        self.assertEqual(adm_res.status_code, 200)
        self.assertGreaterEqual(adm_res.json()["metrics"]["total_users"], 4)

    def test_03_resume_upload_parse_edit_and_mocked_ai(self):
        headers = self._auth_header("student@srit.edu", "Student@123")

        # Reject invalid extension
        bad = self.client.post(
            "/api/resumes/upload",
            headers=headers,
            files={"file": ("malware.exe", b"MZ...", "application/octet-stream")},
        )
        self.assertEqual(bad.status_code, 400)

        # Upload real DOCX
        up_docx = self.client.post(
            "/api/resumes/upload",
            headers=headers,
            files={
                "file": (
                    "rithik_resume.docx",
                    _make_sample_docx(),
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                )
            },
        )
        self.assertEqual(up_docx.status_code, 201, up_docx.text)
        res_data = up_docx.json()
        self.assertEqual(res_data["file_type"], "docx")
        self.assertIn("Python", res_data["extracted_data"]["programming_languages"])
        self.assertEqual(res_data["ai_analysis"]["ai_status"], "llm_not_configured")

        # Upload real PDF
        up_pdf = self.client.post(
            "/api/resumes/upload",
            headers=headers,
            files={"file": ("aarav_resume.pdf", _make_sample_pdf(), "application/pdf")},
        )
        self.assertEqual(up_pdf.status_code, 201, up_pdf.text)
        self.assertIn("React", up_pdf.json()["extracted_data"]["skills"])

        # Edit extracted resume data
        resume_id = res_data["id"]
        edited = dict(res_data["extracted_data"])
        edited["skills"] = list(set(edited.get("skills", []) + ["Kubernetes"]))
        put_res = self.client.put(
            f"/api/resumes/{resume_id}",
            headers=headers,
            json={"extracted_data": edited},
        )
        self.assertEqual(put_res.status_code, 200)
        self.assertIn("Kubernetes", put_res.json()["extracted_data"]["skills"])

        # Mock LLM analysis
        mock_ai = AIResumeAnalysisSchema(
            extracted=AIResumeExtractedSchema(
                student_name="Rithik Kumar",
                education=["B.E. CSE, SRIT"],
                skills=["React", "FastAPI", "Docker", "Kubernetes"],
                programming_languages=["Python"],
                projects=[ResumeProjectItem(name="Smart Campus Coach", tech_stack=["React", "FastAPI"], summary="AI Coach")],
            ),
            technical_questions=["How does FastAPI manage async dependency injection?"],
            project_questions=["How did you structure database transactions in Smart Campus Coach?"],
            skill_questions=["Compare Docker multi-stage builds with standard builds."],
            recommended_roles=["Full Stack Developer", "Backend Developer"],
            missing_skills=["Redis", "CI/CD"],
            ats_readiness_score=84.5,
            summary="Strong full-stack fundamentals.",
        )
        with patch("app.ai_engine.llm_client.LLMClient.is_configured", return_value=True), patch(
            "app.ai_engine.engine.PlacementAIEngine.analyze_resume",
            new=AsyncMock(return_value=mock_ai),
        ):
            ai_res = self.client.post(f"/api/resumes/{resume_id}/analyze", headers=headers)
            self.assertEqual(ai_res.status_code, 200, ai_res.text)
            self.assertEqual(ai_res.json()["ai_analysis"]["ai_status"], "completed")
            self.assertEqual(ai_res.json()["ai_analysis"]["ats_readiness_score"], 84.5)

    def test_04_roles_interview_evaluation_report_and_pdf(self):
        headers = self._auth_header("student@srit.edu", "Student@123")
        roles_res = self.client.get("/api/roles", headers=headers)
        self.assertEqual(roles_res.status_code, 200)
        self.assertGreaterEqual(len(roles_res.json()), 10)

        custom = self.client.post(
            "/api/roles",
            headers=headers,
            json={
                "title": "Robotics Firmware Engineer",
                "category": "Embedded",
                "description": "Real-time control loops",
                "required_skills": ["C", "RTOS"],
            },
        )
        self.assertEqual(custom.status_code, 201)

        cfg = self.client.post(
            "/api/interviews/configure",
            headers=headers,
            json={
                "role_title": "Full Stack Developer",
                "company_name": "ZOHO",
                "selected_skills": ["React", "FastAPI", "PostgreSQL"],
                "interview_category": "technical",
                "difficulty": "adaptive",
                "mode": "hybrid",
                "total_questions": 3,
            },
        )
        self.assertEqual(cfg.status_code, 201, cfg.text)
        session_id = cfg.json()["id"]

        # Without LLM key, start returns explicit 503 configuration message
        no_key = self.client.post(f"/api/interviews/{session_id}/start", headers=headers)
        self.assertEqual(no_key.status_code, 503)

        q1 = AIGeneratedQuestionSchema(
            question_text="Explain how PostgreSQL B-Tree indexes speed up queries.",
            question_type="technical",
            difficulty_level="medium",
            expected_concepts=["Logarithmic lookup", "Sorted keys", "Write overhead"],
            interviewer_transition="Welcome to PLACEMENT AI.",
        )
        ev1 = AIAnswerEvaluationSchema(
            technical_accuracy=90.0,
            relevance=85.0,
            completeness=80.0,
            communication_clarity=88.0,
            problem_solving=82.0,
            correct_concepts=["Logarithmic lookup", "Sorted leaf pointers"],
            missing_concepts=["Write amplification on INSERT/UPDATE"],
            incorrect_info=[],
            improved_sample_answer="B-Trees maintain balanced sorted pages allowing O(log N) lookups while adding page maintenance cost on writes.",
            explanation="Strong explanation of read paths; mention write tradeoffs.",
            suggested_next_topic="Database Connection Pooling",
            should_follow_up=True,
            follow_up_question="How would composite index column order affect a query filtering on B without A?",
            follow_up_expected_concepts=["Leftmost prefix rule"],
            difficulty_adjustment="increase",
        )
        ev_final = AIAnswerEvaluationSchema(
            technical_accuracy=80.0,
            relevance=80.0,
            completeness=80.0,
            communication_clarity=80.0,
            problem_solving=80.0,
            correct_concepts=["Leftmost prefix"],
            missing_concepts=[],
            incorrect_info=[],
            improved_sample_answer="Composite index (A, B) cannot efficiently seek on B alone without A.",
            explanation="Clear understanding.",
            suggested_next_topic="Caching",
            should_follow_up=False,
            difficulty_adjustment="maintain",
        )
        rep = AIInterviewReportSchema(
            strengths=["Strong SQL indexing fundamentals"],
            weaknesses=["Elaborate on write overhead"],
            skill_gaps=["Query Plan Profiling"],
            learning_recommendations=["Practice EXPLAIN ANALYZE on composite indexes"],
            executive_summary="Solid readiness for Zoho Full Stack technical rounds.",
            readiness_verdict="Strong Contender",
        )
        plan = AIImprovementPlanSchema(
            weak_skills=["Query Plan Profiling"],
            recommended_topics=["PostgreSQL EXPLAIN ANALYZE"],
            daily_plan_summary="Focused 7-day backend optimization sprint.",
            tasks=[
                AIPlanTaskItem(
                    day_number=1,
                    title="Profile slow SQL queries with EXPLAIN",
                    skill_tag="PostgreSQL",
                    task_type="practice",
                    description="Run EXPLAIN ANALYZE on 3 sample joins.",
                )
            ],
        )

        with patch("app.ai_engine.llm_client.LLMClient.is_configured", return_value=True), patch(
            "app.ai_engine.engine.PlacementAIEngine.generate_next_question",
            new=AsyncMock(return_value=q1),
        ), patch(
            "app.ai_engine.engine.PlacementAIEngine.evaluate_answer",
            new=AsyncMock(side_effect=[ev1, ev_final]),
        ), patch(
            "app.ai_engine.engine.PlacementAIEngine.generate_report",
            new=AsyncMock(return_value=rep),
        ), patch(
            "app.ai_engine.engine.PlacementAIEngine.generate_improvement_plan",
            new=AsyncMock(return_value=plan),
        ):
            started = self.client.post(f"/api/interviews/{session_id}/start", headers=headers)
            self.assertEqual(started.status_code, 200, started.text)
            self.assertEqual(len(started.json()["turns"]), 1)

            ans1 = self.client.post(
                f"/api/interviews/{session_id}/answer",
                headers=headers,
                json={"answer_text": "B-Tree keeps sorted balanced nodes for fast binary search.", "answer_mode": "text"},
            )
            self.assertEqual(ans1.status_code, 200, ans1.text)
            # Weighted = 0.35*90 + 0.25*85 + 0.20*80 + 0.10*88 + 0.10*82 = 31.5 + 21.25 + 16 + 8.8 + 8.2 = 85.75
            self.assertAlmostEqual(ans1.json()["evaluated_turn"]["weighted_score"], 85.75, places=2)
            self.assertEqual(ans1.json()["next_turn"]["question_type"], "follow_up")
            self.assertEqual(ans1.json()["next_turn"]["difficulty_level"], "hard")

            ans2 = self.client.post(
                f"/api/interviews/{session_id}/answer",
                headers=headers,
                json={"answer_text": "Leftmost prefix rule requires column A first.", "answer_mode": "voice"},
            )
            self.assertEqual(ans2.status_code, 200)

            done = self.client.post(f"/api/interviews/{session_id}/complete", headers=headers)
            self.assertEqual(done.status_code, 200, done.text)
            self.assertEqual(done.json()["status"], "completed")
            self.assertEqual(done.json()["report"]["readiness_verdict"], "Strong Contender")

        # Verify PDF report generation
        pdf_res = self.client.get(f"/api/reports/{session_id}/pdf", headers=headers)
        self.assertEqual(pdf_res.status_code, 200)
        self.assertEqual(pdf_res.headers["content-type"], "application/pdf")
        self.assertTrue(pdf_res.content.startswith(b"%PDF-1.4"))

        # Verify dashboard & improvement plan task toggle
        dash = self.client.get("/api/dashboard/student", headers=headers)
        self.assertEqual(dash.status_code, 200)
        self.assertGreaterEqual(dash.json()["stats"]["completed_interviews"], 1)

        plan_res = self.client.get("/api/improvement-plan", headers=headers)
        self.assertEqual(plan_res.status_code, 200)
        task_id = plan_res.json()["plan"]["tasks"][0]["id"]
        tog = self.client.patch(f"/api/improvement-plan/tasks/{task_id}/toggle", headers=headers)
        self.assertEqual(tog.status_code, 200)
        self.assertTrue(tog.json()["is_completed"])

    def test_05_question_bank_companies_and_coding_sandbox(self):
        headers = self._auth_header("student@srit.edu", "Student@123")
        q_res = self.client.get("/api/questions", headers=headers)
        self.assertEqual(q_res.status_code, 200)
        self.assertGreaterEqual(len(q_res.json()), 15)

        qid = q_res.json()[0]["id"]
        bm = self.client.post(f"/api/questions/{qid}/bookmark", headers=headers)
        self.assertEqual(bm.status_code, 200)
        self.assertTrue(bm.json()["bookmarked"])

        comp = self.client.get("/api/companies", headers=headers)
        self.assertEqual(comp.status_code, 200)
        names = {c["slug"] for c in comp.json()}
        self.assertEqual(names, {"TCS", "INFOSYS", "WIPRO", "ACCENTURE", "COGNIZANT", "CAPGEMINI", "ZOHO"})
        for c in comp.json():
            self.assertIn("not verified official", c["disclaimer"].lower())

        prob_res = self.client.get("/api/coding/problems", headers=headers)
        self.assertEqual(prob_res.status_code, 200)
        prob = prob_res.json()["problems"][0]

        # Disabled sandbox never runs untrusted code on server
        run_disabled = self.client.post(
            "/api/coding/execute",
            headers=headers,
            json={
                "problem_id": prob["id"],
                "language": "python",
                "source_code": "print('0 1')",
                "submit": False,
            },
        )
        self.assertEqual(run_disabled.status_code, 503)

        # Mocked sandbox provider run
        mock_exec = {
            "status": "passed",
            "passed_count": 2,
            "total_count": 2,
            "execution_time_ms": 18.4,
            "test_results": [
                {"case": 1, "hidden": False, "passed": True, "input": "4...", "expected": "0 1", "actual": "0 1", "stderr": "", "time_ms": 9.1},
                {"case": 2, "hidden": False, "passed": True, "input": "3...", "expected": "1 2", "actual": "1 2", "stderr": "", "time_ms": 9.3},
            ],
            "stdout": "0 1",
            "stderr": "",
        }
        with patch(
            "app.services.code_sandbox.CodeSandboxService.execute_against_test_cases",
            new=AsyncMock(return_value=mock_exec),
        ):
            run_ok = self.client.post(
                "/api/coding/execute",
                headers=headers,
                json={
                    "problem_id": prob["id"],
                    "language": "python",
                    "source_code": "print('0 1')",
                    "submit": False,
                },
            )
            self.assertEqual(run_ok.status_code, 200)
            self.assertEqual(run_ok.json()["status"], "passed")

    def test_06_avatar_profiles_fallback_and_provider_mock(self):
        headers = self._auth_header("student@srit.edu", "Student@123")
        prof = self.client.get("/api/avatars/profiles", headers=headers)
        self.assertEqual(prof.status_code, 200)
        data = prof.json()
        self.assertFalse(data["photorealistic_configured"])
        profile_ids = {p["id"] for p in data["profiles"]}
        self.assertEqual(profile_ids, {"female-hr", "male-hr", "male-tech", "female-tech", "founder"})
        personality_ids = {p["id"] for p in data["personalities"]}
        self.assertEqual(personality_ids, {"hr", "technical", "strict", "friendly"})

        # Without keys -> transparent 3D human fallback
        sess = self.client.post(
            "/api/avatars/sessions",
            headers=headers,
            json={"profile_id": "male-tech", "personality_id": "technical", "role_title": "Java Developer"},
        )
        self.assertEqual(sess.status_code, 200)
        self.assertEqual(sess.json()["mode"], "fallback_3d_human")
        self.assertTrue(sess.json()["demo_mode"])

        # Configure interview with explicit interviewer profile & personality
        cfg = self.client.post(
            "/api/interviews/configure",
            headers=headers,
            json={
                "role_title": "IoT Engineer",
                "interviewer_profile": "male-tech",
                "interviewer_personality": "strict",
                "total_questions": 4,
            },
        )
        self.assertEqual(cfg.status_code, 201, cfg.text)
        self.assertEqual(cfg.json()["interviewer_profile"], "male-tech")
        self.assertEqual(cfg.json()["interviewer_personality"], "strict")

        # Mock Tavus photorealistic provider abstraction
        mock_tavus = {
            "mode": "webrtc_photorealistic",
            "provider": "tavus",
            "configured": True,
            "stream_id": "conv_mock_123",
            "conversation_url": "https://tavus.daily.co/conv_mock_123",
            "transport": "daily_webrtc_iframe",
        }
        with patch("app.services.avatar_provider.TavusAvatarProvider.is_configured", return_value=True), patch(
            "app.services.avatar_provider.TavusAvatarProvider.create_session",
            new=AsyncMock(return_value=mock_tavus),
        ):
            with patch.dict(os.environ, {"AVATAR_PROVIDER": "tavus"}):
                get_settings.cache_clear()
                av_live = self.client.post(
                    "/api/avatars/sessions",
                    headers=headers,
                    json={"profile_id": "female-hr", "personality_id": "hr", "role_title": "Full Stack Developer"},
                )
                get_settings.cache_clear()
                self.assertEqual(av_live.status_code, 200)
                self.assertEqual(av_live.json()["provider"], "tavus")
                self.assertEqual(av_live.json()["mode"], "webrtc_photorealistic")

    def test_07_sample_resume_duration_and_officer_privacy(self):
        student_headers = self._auth_header("student@srit.edu", "Student@123")
        officer_headers = self._auth_header("officer@srit.edu", "Officer@123")

        # 1. Sample DOCX generator endpoint works through real parser
        sample = self.client.post("/api/resumes/sample-demo", headers=student_headers)
        self.assertEqual(sample.status_code, 201, sample.text)
        self.assertEqual(sample.json()["filename"], "Sample_Judge_Resume.docx")
        self.assertIn("Python", sample.json()["extracted_data"]["programming_languages"])

        # 2. Project-based interview with Beginner difficulty and 25-minute duration
        cfg = self.client.post(
            "/api/interviews/configure",
            headers=student_headers,
            json={
                "role_title": "Full Stack Developer",
                "interview_category": "project_based",
                "difficulty": "beginner",
                "target_duration_minutes": 25,
                "total_questions": 4,
            },
        )
        self.assertEqual(cfg.status_code, 201, cfg.text)
        self.assertEqual(cfg.json()["interview_category"], "project_based")
        self.assertEqual(cfg.json()["target_duration_minutes"], 25)

        # 3. Officer sees aggregate KPIs, but individual student scores are private by default
        off = self.client.get("/api/officer/overview", headers=officer_headers)
        self.assertEqual(off.status_code, 200)
        students = off.json()["students"]
        st_row = next(s for s in students if "Private" in s["full_name"] or s["email"] == "student@srit.edu")
        self.assertFalse(st_row["consent_granted"])
        self.assertIsNone(st_row["average_score"])

        # Officer blocked from individual student report without authorization
        reps = self.client.get("/api/reports", headers=student_headers).json()
        if reps:
            sid = reps[0]["session_id"]
            self.assertEqual(
                self.client.get(f"/api/reports/{sid}", headers=officer_headers).status_code,
                403,
            )
            # Student grants placement cell sharing consent
            self.client.put(
                "/api/auth/me",
                headers=student_headers,
                json={"preferences": {"share_with_placement_cell": True}},
            )
            self.assertEqual(
                self.client.get(f"/api/reports/{sid}", headers=officer_headers).status_code,
                200,
            )

    def test_08_neural_tts_guard_and_status(self):
        headers = self._auth_header("student@srit.edu", "Student@123")
        status_resp = self.client.get("/api/system/status")
        self.assertEqual(status_resp.status_code, 200)
        self.assertFalse(status_resp.json()["neural_tts_configured"])

        unconfigured = self.client.post(
            "/api/avatars/tts",
            headers=headers,
            json={"text": "Tell me about your recent RFID project.", "voice_gender": "female"},
        )
        self.assertEqual(unconfigured.status_code, 503)

        class _MockAudioResp:
            status_code = 200
            content = b"ID3-MOCK-MP3"

        with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=_MockAudioResp())) as mock_post:
            ok_resp = self.client.post(
                "/api/avatars/tts",
                headers={**headers, "X-LLM-Provider": "openai", "X-LLM-API-Key": "sk-test-demo"},
                json={"text": "Great explanation. What database schema did you choose?", "voice_gender": "male"},
            )
            self.assertEqual(ok_resp.status_code, 200)
            self.assertEqual(ok_resp.headers["content-type"], "audio/mpeg")
            self.assertEqual(ok_resp.content, b"ID3-MOCK-MP3")
            mock_post.assert_awaited_once()
            self.assertEqual(mock_post.call_args.kwargs["json"]["voice"], "onyx")

    def test_09_wrong_reply_preserves_corrective_emotion(self):
        headers = self._auth_header("student@srit.edu", "Student@123")
        cfg = self.client.post(
            "/api/interviews/configure",
            headers=headers,
            json={
                "role_title": "Backend Developer",
                "interview_category": "technical",
                "total_questions": 4,
            },
        )
        self.assertEqual(cfg.status_code, 201, cfg.text)
        sid = cfg.json()["id"]

        q1 = AIGeneratedQuestionSchema(
            question_text="What constraints does a SQL primary key enforce?",
            question_type="technical",
            difficulty_level="medium",
            expected_concepts=["unique", "non-null"],
            interviewer_emotion="attentive",
        )
        ev_wrong = AIAnswerEvaluationSchema(
            technical_accuracy=15,
            relevance=40,
            completeness=20,
            communication_clarity=55,
            problem_solving=20,
            correct_concepts=[],
            missing_concepts=["Uniqueness and NOT NULL constraint"],
            incorrect_info=["Claimed primary keys can contain NULL and duplicates"],
            improved_sample_answer="A primary key uniquely identifies each row and rejects NULL values.",
            explanation="Misstated fundamental primary key rule.",
            suggested_next_topic="Database Constraints",
            conversational_reaction="Hold on—that's incorrect. Primary keys enforce uniqueness and cannot be NULL.",
            interviewer_emotion="disapproving",
            should_follow_up=True,
            follow_up_question="Keeping that in mind, when would you use a UNIQUE constraint instead?",
            difficulty_adjustment="decrease",
        )
        ev_wrong_next = AIAnswerEvaluationSchema(
            technical_accuracy=20,
            relevance=15,
            completeness=20,
            communication_clarity=45,
            problem_solving=20,
            incorrect_info=["Off-topic answer"],
            conversational_reaction="That doesn't answer the question on constraints.",
            interviewer_emotion="concerned",
            should_follow_up=False,
            difficulty_adjustment="decrease",
        )
        q_next_bland = AIGeneratedQuestionSchema(
            question_text="How does an HTTP cookie differ from a JWT token?",
            question_type="technical",
            difficulty_level="easy",
            expected_concepts=["stateless", "header"],
            interviewer_transition="Great!",
            interviewer_emotion="attentive",
        )

        with patch("app.ai_engine.llm_client.LLMClient.is_configured", return_value=True), patch(
            "app.ai_engine.engine.PlacementAIEngine.generate_next_question",
            new=AsyncMock(side_effect=[q1, q_next_bland]),
        ), patch(
            "app.ai_engine.engine.PlacementAIEngine.evaluate_answer",
            new=AsyncMock(side_effect=[ev_wrong, ev_wrong_next]),
        ):
            self.client.post(f"/api/interviews/{sid}/start", headers=headers)
            ans1 = self.client.post(
                f"/api/interviews/{sid}/answer",
                headers=headers,
                json={"answer_text": "Primary keys allow duplicates and null.", "answer_mode": "text"},
            )
            self.assertEqual(ans1.status_code, 200)
            self.assertEqual(ans1.json()["next_turn"]["interviewer_emotion"], "disapproving")
            self.assertIn("Hold on—that's incorrect", ans1.json()["next_turn"]["question_text"])

            ans2 = self.client.post(
                f"/api/interviews/{sid}/answer",
                headers=headers,
                json={"answer_text": "I like pizza", "answer_mode": "text"},
            )
            self.assertEqual(ans2.status_code, 200)
            self.assertEqual(ans2.json()["next_turn"]["interviewer_emotion"], "concerned")
            self.assertTrue(ans2.json()["next_turn"]["question_text"].startswith("That doesn't answer the question"))

    def test_10_default_male_hr_did_ice_and_heygen_start(self):
        headers = self._auth_header("student@srit.edu", "Student@123")
        prof = self.client.get("/api/avatars/profiles", headers=headers)
        self.assertEqual(prof.status_code, 200)
        self.assertEqual(prof.json()["profiles"][0]["id"], "male-hr")
        self.assertIn("Navy-Blue", prof.json()["profiles"][0]["attire"])

        cfg = self.client.post(
            "/api/interviews/configure",
            headers=headers,
            json={"role_title": "Graduate Engineer Trainee"},
        )
        self.assertEqual(cfg.status_code, 201, cfg.text)
        self.assertEqual(cfg.json()["interviewer_profile"], "male-hr")

        with patch("app.services.avatar_provider.DIDStreamsAvatarProvider.is_configured", return_value=True), patch(
            "app.services.avatar_provider.DIDStreamsAvatarProvider.exchange_ice",
            new=AsyncMock(return_value={"ok": True}),
        ) as mock_ice, patch.dict(os.environ, {"AVATAR_PROVIDER": "did"}):
            get_settings.cache_clear()
            ice_resp = self.client.post(
                "/api/avatars/sessions/str_mock_1/ice",
                headers=headers,
                json={
                    "candidate": "candidate:1 1 UDP 2122260223 192.168.1.1 54321 typ host",
                    "sdp_mid": "0",
                    "sdp_m_line_index": 0,
                    "provider_session_id": "AWSALB=mock",
                },
            )
            get_settings.cache_clear()
            self.assertEqual(ice_resp.status_code, 200)
            mock_ice.assert_awaited_once()

        class _MockJsonResp:
            def __init__(self, payload):
                self.status_code = 200
                self._payload = payload
                self.text = ""

            def json(self):
                return self._payload

        with patch.dict(
            os.environ,
            {
                "AVATAR_PROVIDER": "heygen",
                "HEYGEN_API_KEY": "hg-test-key",
                "HEYGEN_AVATAR_ID": "av-male-hr-1",
            },
        ), patch(
            "httpx.AsyncClient.post",
            new=AsyncMock(
                side_effect=[
                    _MockJsonResp({"data": {"session_token": "tok_hg_1", "session_id": "sess_hg_1"}}),
                    _MockJsonResp(
                        {
                            "data": {
                                "session_id": "sess_hg_1",
                                "livekit_url": "wss://livekit.example.invalid",
                                "livekit_client_token": "lk_client_jwt",
                                "ws_url": "wss://api.liveavatar.com/v1/ws/sess_hg_1",
                            }
                        }
                    ),
                ]
            ),
        ):
            get_settings.cache_clear()
            hg_resp = self.client.post(
                "/api/avatars/sessions",
                headers=headers,
                json={"profile_id": "male-hr", "personality_id": "hr", "role_title": "HR Round"},
            )
            get_settings.cache_clear()
            self.assertEqual(hg_resp.status_code, 200, hg_resp.text)
            self.assertEqual(hg_resp.json()["provider"], "heygen")
            self.assertEqual(hg_resp.json()["livekit_url"], "wss://livekit.example.invalid")

    def test_11_visual_body_language_metrics_persistence_and_pdf(self):
        headers = self._auth_header("student@srit.edu", "Student@123")
        cfg = self.client.post(
            "/api/interviews/configure",
            headers=headers,
            json={"role_title": "Full Stack Developer", "total_questions": 4},
        )
        self.assertEqual(cfg.status_code, 201)
        sid = cfg.json()["id"]

        q1 = AIGeneratedQuestionSchema(question_text="Tell me about yourself.", question_type="intro")
        ev1 = AIAnswerEvaluationSchema(
            technical_accuracy=85,
            relevance=90,
            completeness=80,
            communication_clarity=88,
            problem_solving=84,
            explanation="Strong intro.",
            should_follow_up=False,
        )
        rep = AIInterviewReportSchema(
            strengths=["Composed delivery"],
            weaknesses=["Elaborate on scaling"],
            skill_gaps=["Caching"],
            learning_recommendations=["Practice system design"],
            executive_summary="Solid candidate with composed presence.",
            readiness_verdict="Strong Contender",
        )
        plan = AIImprovementPlanSchema(weak_skills=["Caching"], recommended_topics=["Redis"], tasks=[])

        vm_payload = {
            "camera_enabled": True,
            "samples_analyzed": 48,
            "overall_visual_score": 86.5,
            "posture_stability": 89.0,
            "framing_presence": 88.0,
            "eye_camera_alignment": 84.0,
            "lighting_clarity": 85.0,
            "face_detected_ratio": 96,
            "strengths": ["Steady upper-body posture"],
            "improvements": ["Maintain eye level"],
            "privacy_note": "Computed locally in browser.",
        }

        with patch("app.ai_engine.llm_client.LLMClient.is_configured", return_value=True), patch(
            "app.ai_engine.engine.PlacementAIEngine.generate_next_question",
            new=AsyncMock(return_value=q1),
        ), patch(
            "app.ai_engine.engine.PlacementAIEngine.evaluate_answer",
            new=AsyncMock(return_value=ev1),
        ), patch(
            "app.ai_engine.engine.PlacementAIEngine.generate_report",
            new=AsyncMock(return_value=rep),
        ), patch(
            "app.ai_engine.engine.PlacementAIEngine.generate_improvement_plan",
            new=AsyncMock(return_value=plan),
        ):
            self.client.post(f"/api/interviews/{sid}/start", headers=headers)
            self.client.post(
                f"/api/interviews/{sid}/answer",
                headers=headers,
                json={"answer_text": "I build React and FastAPI apps with SQLite.", "answer_mode": "voice"},
            )
            done = self.client.post(
                f"/api/interviews/{sid}/complete",
                headers=headers,
                json={"visual_metrics": vm_payload},
            )
            self.assertEqual(done.status_code, 200, done.text)
            self.assertEqual(done.json()["visual_metrics"]["overall_visual_score"], 86.5)

        det = self.client.get(f"/api/reports/{sid}", headers=headers)
        self.assertEqual(det.status_code, 200)
        self.assertEqual(det.json()["visual_metrics"]["samples_analyzed"], 48)
        self.assertEqual(det.json()["visual_metrics"]["posture_stability"], 89.0)

        pdf = self.client.get(f"/api/reports/{sid}/pdf", headers=headers)
        self.assertEqual(pdf.status_code, 200)
        self.assertTrue(pdf.content.startswith(b"%PDF-1.4"))

    def test_09_qr_mobile_resume_and_email_report_delivery(self):
        headers = self._auth_header("student@srit.edu", "Student@123")

        # 1. Create QR upload token & verify phone session without bearer header
        tok_res = self.client.post("/api/resumes/mobile-token", headers=headers)
        self.assertEqual(tok_res.status_code, 200, tok_res.text)
        mobile_tok = tok_res.json()["token"]

        sess_res = self.client.get(f"/api/resumes/mobile-session/{mobile_tok}")
        self.assertEqual(sess_res.status_code, 200, sess_res.text)
        self.assertTrue(sess_res.json()["valid"])

        # 2. Upload DOCX via phone endpoint using signed token
        up = self.client.post(
            f"/api/resumes/mobile-upload/{mobile_tok}",
            files={
                "file": (
                    "phone_scanned_resume.docx",
                    _make_sample_docx(),
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                )
            },
        )
        self.assertEqual(up.status_code, 201, up.text)
        self.assertEqual(up.json()["filename"], "phone_scanned_resume.docx")

        # 3. Verify report email dispatch + mobile QR view + mobile PDF download
        reps = self.client.get("/api/reports", headers=headers).json()
        self.assertGreater(len(reps), 0)
        sid = reps[0]["session_id"]

        qr = self.client.get(f"/api/reports/{sid}/mobile-qr", headers=headers)
        self.assertEqual(qr.status_code, 200, qr.text)
        rep_token = qr.json()["token"]

        mob_view = self.client.get(f"/api/reports/mobile-view/{rep_token}")
        self.assertEqual(mob_view.status_code, 200, mob_view.text)
        self.assertIn("report", mob_view.json())

        mob_pdf = self.client.get(f"/api/reports/mobile-download/{rep_token}/pdf")
        self.assertEqual(mob_pdf.status_code, 200)
        self.assertTrue(mob_pdf.content.startswith(b"%PDF-1.4"))

        # Honest SMTP status when SMTP_HOST is not configured
        with patch.dict(os.environ, {"SMTP_HOST": "", "SMTP_PASSWORD": "", "SMTP_DEFAULT_TO": ""}):
            get_settings.cache_clear()
            try:
                em = self.client.post(f"/api/reports/{sid}/email", headers=headers, json={})
                self.assertEqual(em.status_code, 200, em.text)
                self.assertEqual(em.json()["email_delivery"]["status"], "smtp_not_configured")
                self.assertEqual(em.json()["email_delivery"]["recipient"], "student@srit.edu")
            finally:
                get_settings.cache_clear()

    def test_12_multi_interviewer_panel_and_smtp_status(self):
        headers = self._auth_header("student@srit.edu", "Student@123")
        cfg = self.client.post(
            "/api/interviews/configure",
            headers=headers,
            json={
                "role_title": "Full Stack Developer",
                "company_name": "ZOHO",
                "selected_skills": ["React", "FastAPI", "SQL"],
                "interview_category": "mixed",
                "difficulty": "adaptive",
                "mode": "hybrid",
                "interviewer_profile": "hr-1",
                "panel_profiles": ["hr-1", "tech-1", "founder"],
                "interviewer_personality": "hr",
                "total_questions": 3,
            },
        )
        self.assertEqual(cfg.status_code, 201, cfg.text)
        sid = cfg.json()["id"]
        self.assertEqual(cfg.json()["panel_profiles"], ["hr-1", "tech-1", "founder"])

        q1 = AIGeneratedQuestionSchema(question_text="HR Turn 1: Tell me about yourself.", question_type="intro")
        q2 = AIGeneratedQuestionSchema(question_text="Tech Turn 2: Explain database indexing.", question_type="technical")
        ev = AIAnswerEvaluationSchema(
            technical_accuracy=85,
            relevance=88,
            completeness=82,
            communication_clarity=90,
            problem_solving=85,
            explanation="Good answer.",
            should_follow_up=False,
        )
        with patch("app.ai_engine.llm_client.LLMClient.is_configured", return_value=True), patch(
            "app.ai_engine.engine.PlacementAIEngine.generate_next_question",
            new=AsyncMock(side_effect=[q1, q2]),
        ), patch(
            "app.ai_engine.engine.PlacementAIEngine.evaluate_answer",
            new=AsyncMock(return_value=ev),
        ):
            st = self.client.post(f"/api/interviews/{sid}/start", headers=headers)
            self.assertEqual(st.status_code, 200, st.text)
            self.assertEqual(st.json()["turns"][0]["speaker_profile_id"], "hr-1")

            ans = self.client.post(
                f"/api/interviews/{sid}/answer",
                headers=headers,
                json={"answer_text": "I build scalable full-stack web apps with React and FastAPI.", "answer_mode": "text"},
            )
            self.assertEqual(ans.status_code, 200, ans.text)
            self.assertEqual(ans.json()["next_turn"]["speaker_profile_id"], "tech-1")

        smtp = self.client.get("/api/reports/smtp/status", headers=headers)
        self.assertEqual(smtp.status_code, 200)
        self.assertIn("configured", smtp.json())

        demo_payload = {
            "session": {"id": "demo", "role_title": "Full Stack Developer", "overall_score": 82},
            "report": {"overall_score": 82, "readiness_verdict": "Interview Ready", "executive_summary": "Solid demo"},
            "turns": [],
            "mobile_base_url": "http://localhost:5290",
            "recipient_email": "demo-candidate@example.com",
        }
        demo_email = self.client.post("/api/reports/demo-email", headers=headers, json=demo_payload)
        self.assertEqual(demo_email.status_code, 200, demo_email.text)
        demo_data = demo_email.json()
        self.assertEqual(demo_data["email_delivery"]["recipient"], "demo-candidate@example.com")
        self.assertTrue(demo_data["token"].startswith("demo-"))

        mview = self.client.get(f"/api/reports/mobile-view/{demo_data['token']}")
        self.assertEqual(mview.status_code, 200, mview.text)
        mpdf = self.client.get(f"/api/reports/mobile-download/{demo_data['token']}/pdf")
        self.assertEqual(mpdf.status_code, 200)
        self.assertTrue(mpdf.content.startswith(b"%PDF"))

        direct_demo_pdf = self.client.post("/api/reports/demo-pdf", headers=headers, json=demo_payload)
        self.assertEqual(direct_demo_pdf.status_code, 200)
        self.assertTrue(direct_demo_pdf.content.startswith(b"%PDF"))


if __name__ == "__main__":
    unittest.main()
