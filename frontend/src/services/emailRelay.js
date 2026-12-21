/**
 * No-SMTP client-side email relay helper using FormSubmit AJAX endpoint.
 * Delivers formatted placement report summaries from FormSubmit's mailer without requiring
 * the student's own college/Google Workspace SMTP App Password.
 */

export function parseRelayResponse(ok, data, recipient) {
  const msg = String(data?.message || "");
  const lower = msg.toLowerCase();
  const isSuccess = data?.success === true || data?.success === "true";

  if (lower.includes("activate") || lower.includes("activation")) {
    return {
      status: "activation_required",
      recipient,
      detail:
        `One-time confirmation sent to ${recipient} from FormSubmit! Open that inbox (check Spam too) and click "Activate Form" once — every future report will arrive automatically without needing SMTP or an App Password.`,
    };
  }

  if (ok && isSuccess) {
    return {
      status: "sent",
      recipient,
      detail: `Simple interview report summary sent to ${recipient} via FormSubmit mail relay (no App Password needed).`,
    };
  }

  return {
    status: "failed",
    recipient,
    detail:
      msg ||
      `Could not deliver via mail relay for ${recipient}. You can still scan the Phone QR code or download your PDF.`,
  };
}

export async function sendSimpleReportRelayEmail({
  toEmail,
  candidateName = "Candidate",
  roleTitle = "Mock Interview",
  companyName = "General Campus Placement",
  overallScore = 0,
  verdict = "Interview Complete",
  summary = "",
  strengths = [],
  improvements = [],
  mobileUrl = "",
}) {
  const recipient = String(toEmail || "").trim();
  if (!recipient || !recipient.includes("@")) {
    return {
      status: "failed",
      recipient,
      detail: "Enter a valid recipient email address (e.g. name@college.edu).",
    };
  }

  const endpoint = `https://formsubmit.co/ajax/${encodeURIComponent(recipient)}`;
  const rounded = Math.round(Number(overallScore || 0));

  const payload = {
    _subject: `PLACEMENT AI Report (${rounded}/100) — ${roleTitle}`,
    _template: "table",
    _captcha: "false",
    Candidate: candidateName,
    Target_Role: `${roleTitle} (${companyName || "General"})`,
    Overall_Score: `${rounded} / 100`,
    Readiness_Verdict: verdict,
    Executive_Summary: summary || "Evaluation completed in PLACEMENT AI.",
    Key_Strengths: (strengths || []).slice(0, 4).join(" | ") || "N/A",
    Next_Focus: (improvements || []).slice(0, 4).join(" | ") || "Continue practice.",
    Phone_Report_Link: mobileUrl || "Open Reports inside PLACEMENT AI",
  };

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }
    return parseRelayResponse(res.ok, data, recipient);
  } catch (err) {
    return {
      status: "failed",
      recipient,
      detail: err?.message || `Network error contacting mail relay for ${recipient}.`,
    };
  }
}
