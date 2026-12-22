**What changes for the people who use it?**

**How did you check it?**

- [ ] `npm run check` and `npm test` pass
- [ ] `npm run build:server && npm run test:all` passes, or I say below what I could not run
- [ ] Words on the screen are plain and short
- [ ] If it touches who can see what, there is a test that looks for a leak
- [ ] If the database changes, it is a new file in `migrations/`, and copies hold it (see `src/lib/shared/copy/tables.ts`)
