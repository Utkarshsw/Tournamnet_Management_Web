// Sets a new password for someone who forgot theirs, and logs them out everywhere.
//   npm run reset-password -- name@example.com
// With the built-in database, stop the website first: only one program can use it at a time.
import { hashPassword, makeCode } from '../src/auth.js';
import { openDb } from '../src/db.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error('Say whose password to reset: npm run reset-password -- name@example.com');
  process.exit(1);
}
const db = await openDb({ url: process.env.DATABASE_URL, dir: process.env.DATA_DIR || './data' });
const password = makeCode(14);
const user = await db.one('UPDATE users SET password_hash = $1 WHERE email = $2 RETURNING id', [await hashPassword(password), email]);
if (user) await db.all('DELETE FROM sessions WHERE user_id = $1', [user.id]);
await db.close();
if (!user) {
  console.error(`There is no account for ${email}.`);
  process.exit(1);
}
console.log(`New password for ${email}: ${password}\nAsk them to change it on the Account page.`);
