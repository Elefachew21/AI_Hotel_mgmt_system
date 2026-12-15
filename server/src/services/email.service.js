import { getEmailTransporter } from "../config/email.js";

const getSender = () => {
  const sender = process.env.SMTP_FROM;

  if (!sender) {
    throw new Error("SMTP_FROM is not configured.");
  }

  return sender;
};

const sendOtpEmail = async ({ email, code, purpose, expiresAt }) => {
  const transporter = getEmailTransporter();
  const sender = getSender();

  const purposeMessages = {
    GUEST_REGISTRATION: {
      subject: "Verify your GetEva Hotel email",
      heading: "Email Verification",
      description: "Use this code to verify your hotel account.",
    },
    STAFF_EMAIL_VERIFICATION: {
      subject: "Verify your GetEva Hotel staff account",
      heading: "Staff Email Verification",
      description: "Use this code to verify your staff account.",
    },
    PASSWORD_RESET: {
      subject: "GetEva Hotel password reset",
      heading: "Password Reset",
      description: "Use this code to reset your password.",
    },
  };

  const message = purposeMessages[purpose];

  if (!message) {
    throw new Error("Unsupported OTP email purpose.");
  }

  const expiryText = new Date(expiresAt).toLocaleString();

  await transporter.sendMail({
    from: sender,
    to: email,
    subject: message.subject,
    text: `${message.description}\n\nYour verification code is: ${code}\n\nThis code expires at ${expiryText}.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 500px; margin: auto;">
        <h2>${message.heading}</h2>
        <p>${message.description}</p>
        <h1 style="letter-spacing: 8px;">${code}</h1>
        <p>This code expires at: ${expiryText}</p>
        <p>If you did not request this code, please ignore this email.</p>
      </div>
    `,
  });
};

const sendPasswordResetEmail = async ({ email, code, expiresAt }) => {
  return sendOtpEmail({
    email,
    code,
    purpose: "PASSWORD_RESET",
    expiresAt,
  });
};

const sendInquiryReplyEmail = async ({ email, reference, subject, body, link }) => {
  const transporter = getEmailTransporter();
  const sender = getSender();
  await transporter.sendMail({
    from: sender,
    to: email,
    subject: subject || `Reply to your Gethéva Hotel inquiry ${reference}`,
    text: `${body}\n\nView and reply securely: ${link}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto"><h2>Gethéva Hotel</h2><p>${body}</p><p><a href="${link}">View and reply to your inquiry</a></p></div>`,
  });
};

export { sendOtpEmail, sendPasswordResetEmail, sendInquiryReplyEmail };
