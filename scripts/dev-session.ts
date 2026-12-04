// Dev only: create a test user with a session in the local database and print the session token,
// so the signed-in pages can be checked without Google. Usage: npx tsx scripts/dev-session.ts [CODE...]
import { addWatch, createSession, upsertGoogleUser } from "../src/lib/users";

const u = upsertGoogleUser({ sub: "dev-tester", email: "dev.tester@example.com", name: "Dev Tester" });
for (const c of process.argv.slice(2)) addWatch(u, c.toUpperCase());
console.log(createSession(u.id));
