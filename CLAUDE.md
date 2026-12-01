# House rules for SPRN-Data-Integration

1. Read BRIEF.md first. Anything listed as Out stays out; ask before adding scope.
2. Discuss the approach and wait for the owner's OK before writing code ("Let's discuss approach").
3. Never push or merge to `main` without the owner's explicit go-ahead in chat. Work on a branch, one ticket per branch.
4. Flags, permissions and money are decided only on the server; nothing in the browser is a security control. Money is whole sen (integers), never floating-point.
5. The audit log is append-only: no code path may update or delete an entry, and every change writes one.
6. No real tenant data and no real or full IC number, anywhere: code, seed data, logs, tests or chat.
7. Never put a secret in code, the repo or a `NEXT_PUBLIC_` variable; secrets live only in environment variables.
8. Once the database exists, database changes go through generated migration files (`npm run db:generate`), rehearsed on a Neon branch. Never `drizzle-kit push`, and never touch production data. Propose; the owner approves.
