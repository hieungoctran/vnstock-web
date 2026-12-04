// Dev only: create a test user with a session in the local database and print the session token,
// so the signed-in pages can be checked without Telegram. Usage: npx tsx scripts/dev-session.ts [CODE...]
import { addWatch, createSession, upsertTelegramUser } from "../src/lib/users";

const u = upsertTelegramUser({ id: 999000001, username: "dev_tester", first_name: "Dev", last_name: "Tester" });
for (const c of process.argv.slice(2)) addWatch(u, c.toUpperCase());
console.log(createSession(u.id));
