// Outgoing email over SMTP. With a Gmail account: create an App Password (Google Account → Security →
// 2-Step Verification → App passwords) and set SMTP_USER=<address>, SMTP_PASS=<app password>.
// Any other provider: SMTP_URL=smtps://user:pass@host:465. Optional MAIL_FROM="Chungkhoan247 <addr>".
import nodemailer, { type Transporter } from "nodemailer";

export interface Mail { to: string; subject: string; html: string; text: string }
export type Mailer = (m: Mail) => Promise<void>;

export const mailEnabled = () => !!(process.env.SMTP_URL || (process.env.SMTP_USER && process.env.SMTP_PASS));

let transport: Transporter | null = null;
function getTransport(): Transporter {
  if (!transport) {
    transport = process.env.SMTP_URL
      ? nodemailer.createTransport(process.env.SMTP_URL)
      : nodemailer.createTransport({
          host: process.env.SMTP_HOST ?? "smtp.gmail.com",
          port: Number(process.env.SMTP_PORT ?? 465),
          secure: Number(process.env.SMTP_PORT ?? 465) === 465,
          auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        });
  }
  return transport;
}

export const sendMail: Mailer = async (m) => {
  const from = process.env.MAIL_FROM ?? `Chungkhoan247 <${process.env.SMTP_USER}>`;
  await getTransport().sendMail({ from, to: m.to, subject: m.subject, html: m.html, text: m.text });
};
