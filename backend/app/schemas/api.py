from datetime import datetime
import re
from typing import Annotated, Any, Literal
from pydantic import AfterValidator, BaseModel, Field


_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")


def _validate_email(value: str) -> str:
    cleaned = value.strip().lower()
    if not _EMAIL_RE.match(cleaned):
        raise ValueError("Invalid email address format")
    return cleaned


EmailString = Annotated[str, AfterValidator(_validate_email)]


class UserRegister(BaseModel):
    email: EmailString
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=160)
    role: Literal["student", "officer"] = "student"
    college_name: str = "SRIT Campus"
    department: str = "Computer Science & Engineering"
    graduation_year: int = Field(default=2027, ge=2020, le=2035)
    cgpa: float = Field(default=8.0, ge=0.0, le=10.0)


class UserLogin(BaseModel):
    email: EmailString
    password: str


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    college_name: str | None = None
    department: str | None = None
    graduation_year: int | None = Field(default=None, ge=2020, le=2035)
    cgpa: float | None = Field(default=None, ge=0.0, le=10.0)
    target_roles: list[str] | None = None
    bio: str | None = None
    linkedin_url: str | None = None
    github_url: str | None = None
    preferences: dict[str, Any] | None = None


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class UserOut(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    college_name: str
    department: str
    graduation_year: int
    cgpa: float
    target_roles: list[str]
    bio: str
    linkedin_url: str
    github_url: str
    preferences: dict[str, Any]
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ResumeExtractedData(BaseModel):
    student_name: str = ""
    email: str = ""
    phone: str = ""
    education: list[str] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    programming_languages: list[str] = Field(default_factory=list)
    projects: list[dict[str, Any] | str] = Field(default_factory=list)
    internships: list[str] = Field(default_factory=list)
    experience: list[str] = Field(default_factory=list)
    certifications: list[str] = Field(default_factory=list)
    achievements: list[str] = Field(default_factory=list)


class ResumeUpdate(BaseModel):
    extracted_data: ResumeExtractedData


class JobRoleCreate(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    category: str = "Custom Role"
    description: str = ""
    required_skills: list[str] = Field(default_factory=list)
    experience_levels: list[str] = Field(
        default_factory=lambda: ["Fresher / Entry", "Internship", "1-3 Years"]
    )


class InterviewConfigureRequest(BaseModel):
    resume_id: str | None = None
    job_role_id: str | None = None
    role_title: str = Field(min_length=2, max_length=160)
    company_name: str = ""
    job_description: str = ""
    selected_skills: list[str] = Field(default_factory=list)
    experience_level: str = "Fresher / Entry"
    interview_category: Literal["technical", "hr", "behavioural", "project_based", "mixed", "coding"] = "mixed"
    difficulty: Literal["beginner", "intermediate", "advanced", "easy", "medium", "hard", "adaptive"] = "adaptive"
    mode: Literal["voice", "text", "hybrid"] = "hybrid"
    interviewer_profile: Literal[
        "male-hr",
        "female-hr",
        "male-tech",
        "female-tech",
        "hr-1",
        "hr-2",
        "tech-1",
        "tech-2",
        "founder",
    ] = "male-hr"
    panel_profiles: list[str] = Field(default_factory=list)
    interviewer_personality: Literal["hr", "technical", "strict", "friendly"] = "hr"
    target_duration_minutes: int = Field(default=15, ge=5, le=60)
    total_questions: int = Field(default=6, ge=3, le=12)


class AnswerSubmitRequest(BaseModel):
    answer_text: str = Field(min_length=2, max_length=8000)
    answer_mode: Literal["voice", "text"] = "text"
    duration_seconds: int = Field(default=0, ge=0)
    visual_metrics: dict[str, Any] | None = None


class InterviewCompleteRequest(BaseModel):
    visual_metrics: dict[str, Any] | None = None


class CodeRunRequest(BaseModel):
    problem_id: str
    language: Literal["python", "java", "javascript", "c"]
    source_code: str = Field(min_length=1, max_length=50000)
    submit: bool = False


class CampaignCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    description: str = ""
    target_department: str = "All Departments"
    target_role: str = "Full Stack Developer"
    company_focus: str = "General"
    deadline: datetime | None = None
    student_ids: list[str] = Field(default_factory=list)


class QuestionCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    question_text: str = Field(min_length=10, max_length=4000)
    category: str = "Technical"
    role_slug: str = "full-stack-developer"
    company_tag: str = "General"
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    key_concepts: list[str] = Field(default_factory=list)
    sample_answer: str = ""
    is_ai_generated: bool = True


class AdminRoleUpdate(BaseModel):
    role: Literal["student", "officer", "admin"] | None = None
    is_active: bool | None = None


class GeneratePlanRequest(BaseModel):
    role_title: str = "Full Stack Developer"
    weak_skills: list[str] = Field(default_factory=list)


class EmailReportRequest(BaseModel):
    mobile_base_url: str = ""
    recipient_email: str = ""


class SmtpConfigRequest(BaseModel):
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_use_tls: bool = True
    smtp_default_to: str = ""
    send_test_email: bool = False


class DemoEmailReportRequest(BaseModel):
    session: dict[str, Any] = Field(default_factory=dict)
    report: dict[str, Any] = Field(default_factory=dict)
    turns: list[dict[str, Any]] = Field(default_factory=list)
    mobile_base_url: str = ""
    recipient_email: str = ""
