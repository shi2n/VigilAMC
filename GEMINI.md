# MANDATORY WORKSPACE RULE: BUILD, FEATURE BRANCH, PULL REQUEST & APPROVED DEPLOY

Never push unreviewed changes directly to `main` or deploy directly to production without approval. For every code change in VigilAMC, follow all 5 steps:

1. **Secret Safety Check:** Confirm `.env`, `.env.local`, `.env.production`, keystores, and all API/DB credentials remain ignored in `.gitignore` and are NEVER staged in git.
2. **Local Production Build Check:** Run `npm run check-dates` and `npm run build` until they pass cleanly (`exit code 0`). Never push broken code to GitHub.
3. **Feature Branch & Commit:** Work on a descriptive feature branch (`feat/...`, `fix/...`, `chore/...`), inspect `git status` and `git diff`, commit with a clear message, and push the feature branch (`git push -u origin <branch>`).
4. **Open a Pull Request for Review:** Create a Pull Request targeting `main` via `gh pr create` with a summary of changes and local verification results. Wait for GitHub Actions CI (`CI Build & Safety Checks`), the Vercel Preview URL, and explicit user review/approval before merging into `main`.
5. **Post-Merge Production Verification:** Once the user approves and merges the PR into `main`, Vercel automatically deploys to `https://www.vigilamc.com`. Verify live endpoints (`curl -sL https://www.vigilamc.com/` and `https://www.vigilamc.com/api/health` returning HTTP `200`) and report:
   - Local Build (`npm run build`): Passed
   - GitHub Branch & PR: `<branch>` / PR `#<number>`
   - Production Status: Ready for review (or verified live at `https://www.vigilamc.com` after merge)
