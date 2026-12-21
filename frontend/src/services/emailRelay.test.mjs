import test from "node:test";
import assert from "node:assert/strict";
import { parseRelayResponse } from "./emailRelay.js";

test("parseRelayResponse recognizes FormSubmit first-time activation reply", () => {
  const res = parseRelayResponse(
    true,
    {
      success: "false",
      message: "This form needs Activation. We've sent you an email containing an 'Activate Form' link.",
    },
    "24di42@psgpolytech.ac.in"
  );
  assert.equal(res.status, "activation_required");
  assert.equal(res.recipient, "24di42@psgpolytech.ac.in");
  assert.match(res.detail, /Activate Form/);
});

test("parseRelayResponse reports sent when FormSubmit confirms delivery", () => {
  const res = parseRelayResponse(
    true,
    { success: "true", message: "The form was submitted successfully." },
    "candidate@example.com"
  );
  assert.equal(res.status, "sent");
  assert.equal(res.recipient, "candidate@example.com");
});

test("parseRelayResponse reports failed cleanly when relay fails", () => {
  const res = parseRelayResponse(false, { success: "false", message: "Rate limit" }, "x@example.com");
  assert.equal(res.status, "failed");
});
