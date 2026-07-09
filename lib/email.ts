import nodemailer from "nodemailer";

type SendEmailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

type EmailSendResult = {
  ok: boolean;
  dryRun: boolean;
};

export async function sendEmail({ to, subject, text, html }: SendEmailInput): Promise<EmailSendResult> {
  const from = process.env.EMAIL_FROM || process.env.SMTP_USER || "ASC <no-reply@asc.local>";

  if (hasSmtpConfig()) {
    return sendSmtpEmail({ from, to, subject, text, html });
  }

  if (process.env.RESEND_API_KEY) {
    return sendResendEmail({ from, to, subject, text, html });
  }

  console.info("[email:dry-run]", { to, from, subject, text });
  return { ok: true, dryRun: true };
}

function hasSmtpConfig() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

async function sendSmtpEmail({
  from,
  to,
  subject,
  text,
  html,
}: SendEmailInput & { from: string }): Promise<EmailSendResult> {
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE !== "false" : port === 465;

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  try {
    await transporter.sendMail({ from, to, subject, text, html });
    return { ok: true, dryRun: false };
  } catch (error) {
    console.error("[email:smtp] failed to send", error);
    return { ok: false, dryRun: false };
  }
}

async function sendResendEmail({
  from,
  to,
  subject,
  text,
  html,
}: SendEmailInput & { from: string }): Promise<EmailSendResult> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to,
      subject,
      text,
      html,
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error("[email:resend] failed to send", response.status, body);
    return { ok: false, dryRun: false };
  }

  return { ok: true, dryRun: false };
}
