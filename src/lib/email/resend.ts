import { Resend } from "resend";

export interface EmailSendResult {
  attempted: boolean;
  acceptedByProvider: boolean;
  note: string;
}

/**
 * Sends transactional email via Resend on the server.
 * An accepted API call indicates provider acceptance only, not guaranteed inbox delivery.
 */
export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || "KAMPUSHUB <onboarding@resend.dev>";

  if (!apiKey) {
    return {
      attempted: false,
      acceptedByProvider: false,
      note: "RESEND_API_KEY is not configured; email skipped safely.",
    };
  }

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from,
      to: params.to,
      subject: params.subject,
      html: params.html,
    });

    if (error) {
      return {
        attempted: true,
        acceptedByProvider: false,
        note: `Provider rejected request: ${error.message}`,
      };
    }

    return {
      attempted: true,
      acceptedByProvider: true,
      note: "Email request accepted by Resend API (inbox delivery depends on domain verification and recipient filters).",
    };
  } catch (err) {
    return {
      attempted: true,
      acceptedByProvider: false,
      note: err instanceof Error ? err.message : "Email request failed.",
    };
  }
}
