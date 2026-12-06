// Which optional services are configured: true/false only, never values. Also lists the *names* of
// environment variables that look like a misspelt setting, to make setup mistakes easy to spot.
import { NextResponse } from "next/server";
import { googleEnabled } from "@/lib/google";
import { mailEnabled } from "@/lib/mail";
import { botEnabled } from "@/lib/telegram";

export const dynamic = "force-dynamic";
const EXPECTED = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "SMTP_USER", "SMTP_PASS", "SMTP_URL", "TELEGRAM_BOT_TOKEN", "ANALYSIS_TOKEN", "PREMIUM_EMAILS", "ADMIN_EMAILS", "ANTHROPIC_API_KEY", "GEMINI_API_KEY"];

export async function GET() {
  const set = Object.fromEntries(EXPECTED.map((k) => [k, !!process.env[k]?.trim()]));
  const lookalikes = Object.keys(process.env)
    .filter((k) => /google|smtp|telegram|client_?(id|secret)|analysis|premium|admin|anthropic|gemini/i.test(k) && !EXPECTED.includes(k));
  return NextResponse.json({ google: googleEnabled(), email: mailEnabled(), telegram: botEnabled(), analysisPush: set.ANALYSIS_TOKEN, set, lookalikes });
}
