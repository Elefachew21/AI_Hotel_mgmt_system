import { Resend } from "resend";

let resendClient;
let configuredApiKey;

const getResendClient = () => {
  const apiKey = process.env.RESEND_API_KEY?.trim();

  if (!apiKey) {
    throw new Error("RESEND_API_KEY is not configured.");
  }

  if (!resendClient || configuredApiKey !== apiKey) {
    resendClient = new Resend(apiKey);
    configuredApiKey = apiKey;
  }

  return resendClient;
};

const getResendFromEmail = () => {
  const sender = process.env.RESEND_FROM_EMAIL?.trim();

  if (!sender) {
    throw new Error("RESEND_FROM_EMAIL is not configured.");
  }

  return sender;
};

const sendEmail = async ({ to, subject, text, html }) => {
  const resend = getResendClient();
  const sender = getResendFromEmail();
  const { data, error } = await resend.emails.send({
    from: sender,
    to,
    subject,
    text,
    html,
  });

  if (error) {
    throw Object.assign(new Error(`Email delivery failed: ${error.message || "Resend API returned an error."}`), {
      statusCode: 502,
      code: "EMAIL_DELIVERY_FAILED",
    });
  }

  if (!data?.id) {
    throw Object.assign(new Error("Email delivery failed: Resend did not return a message ID."), {
      statusCode: 502,
      code: "EMAIL_DELIVERY_FAILED",
    });
  }

  return data;
};

export { getResendClient, getResendFromEmail, sendEmail };
