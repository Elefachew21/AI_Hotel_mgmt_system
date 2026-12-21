import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { resendSend } = vi.hoisted(() => ({ resendSend: vi.fn() }));

vi.mock("resend", () => ({
  Resend: class MockResend {
    constructor() {
      this.emails = { send: resendSend };
    }
  },
}));

import { sendInquiryReplyEmail, sendOtpEmail } from "../src/services/email.service.js";

const originalEnvironment = {
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
};

beforeEach(() => {
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.RESEND_FROM_EMAIL = "Gethéva Hotel <noreply@example.test>";
  resendSend.mockReset();
  resendSend.mockResolvedValue({ data: { id: "email_test_id" }, error: null });
});

afterAll(() => {
  if (originalEnvironment.RESEND_API_KEY === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = originalEnvironment.RESEND_API_KEY;
  if (originalEnvironment.RESEND_FROM_EMAIL === undefined) delete process.env.RESEND_FROM_EMAIL;
  else process.env.RESEND_FROM_EMAIL = originalEnvironment.RESEND_FROM_EMAIL;
});

describe("Resend email delivery", () => {
  it("sends the existing OTP content through Resend", async () => {
    const expiresAt = new Date("2026-12-21T12:00:00.000Z");

    await sendOtpEmail({ email: "guest@example.test", code: "123456", purpose: "GUEST_REGISTRATION", expiresAt });

    expect(resendSend).toHaveBeenCalledWith(expect.objectContaining({
      from: "Gethéva Hotel <noreply@example.test>",
      to: "guest@example.test",
      subject: "Verify your GetEva Hotel email",
      text: expect.stringContaining("Your verification code is: 123456"),
      html: expect.stringContaining("123456"),
    }));
  });

  it("fails clearly when Resend configuration is missing", async () => {
    delete process.env.RESEND_API_KEY;

    await expect(sendOtpEmail({ email: "guest@example.test", code: "123456", purpose: "PASSWORD_RESET", expiresAt: new Date() })).rejects.toThrow("RESEND_API_KEY is not configured.");

    delete process.env.RESEND_FROM_EMAIL;
    process.env.RESEND_API_KEY = "re_test_key";
    await expect(sendInquiryReplyEmail({ email: "guest@example.test", reference: "INQ-1", body: "Reply", link: "https://example.test/inquiry" })).rejects.toThrow("RESEND_FROM_EMAIL is not configured.");
  });

  it("surfaces Resend API delivery errors", async () => {
    resendSend.mockResolvedValue({ data: null, error: { message: "Invalid from address" } });

    await expect(sendInquiryReplyEmail({ email: "guest@example.test", reference: "INQ-1", body: "Reply", link: "https://example.test/inquiry" })).rejects.toMatchObject({ statusCode: 502, code: "EMAIL_DELIVERY_FAILED" });
  });
});
