import { Resend } from "resend";

export const resend = new Resend(process.env.RESEND_API_KEY);

export const emailAdapter = {
  async send(to: string, subject: string, html: string): Promise<void> {
    await resend.emails.send({
      from: process.env.EMAIL_FROM!,
      to,
      subject,
      html,
    });
  },
};
