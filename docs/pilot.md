# Atlas Team Pilot

The pilot lives at [atlas-vc-pilot.vercel.app](https://atlas-vc-pilot.vercel.app). Bookmark this address. It stays with the approved preview until an operator moves it. Opening a different preview gives you a different browser library.

## Access

- Use named Vercel accounts with individual deployment access. In Vercel, open the deployment assigned to the pilot alias, choose **Share** and invite only the approved accounts. Leave **Anyone with the link** off. Team-level roles extend to other projects. Keep deployment protection set to **Vercel Authentication → All Deployments**, including data routes.
- Confirm the firm's data rights and each participant's authorization before inviting anyone. Review existing Vercel team members and previous project or preview grants as well. Every person with access to this deployment can see full round records, download exports and edit every shared workspace. The pilot has no restricted viewer or workspace-specific permissions. Vercel handles sign-in. Atlas does not infer author identity.
- To offboard a participant, revoke the grant in **Deployment Protection → Access**, check for broader team access and confirm the account can no longer open the site or data routes. Treat existing downloads and browser storage as retained copies under firm policy. Use individual browser profiles.

## First Session

1. Open **Workspaces → Team → Investment Team**. Start with Market Map, Capital by Round Size or Largest Financings. The initial views follow the latest twelve months.
2. Choose a period and filters. **Save Current View** stores the selection in the chosen workspace. A live view follows the latest release for the displayed number of months and keeps the comparison lag. A fixed view keeps its release and dates. It becomes unavailable when that release leaves the site. It does not archive underlying rows. Use **Copy Link** for the currently open analysis.
3. Use **New Workspace** to organize a research topic. Everyone with pilot access can see it. **Manage** lets you rename a workspace and archive or restore views and workspaces. The core workspace always remains accessible.
4. **Team Watchlist** opens Companies using the current market selection. Add companies here. Only matching $100M+ records contribute to the watchlist. Out-of-scope entries stay saved. The watchlist picker switches between team lists and the browser's personal list.
5. **Personal** keeps saved views, scenarios and watches in this browser on this hostname. Personal taxonomy decisions stay local. Team views use the standard taxonomy. A user with local changes can explicitly apply them on their own screen.
6. An open team list refreshes on focus, on demand and every 45 seconds while visible. If another edit wins, review the refreshed list before resubmitting. If storage is unavailable, refresh to verify the last successful change. Do not put confidential free text in view names or search filters.

## Releasing Without Merging

- Run the [encrypted refresh checks](atlas-research.md#encrypted-refresh) when updating the dataset. Keep the pilot and the existing production target separate. Run `npm ci`, `npm run lint`, `npm test` and `npm run build`. The browser tests use synthetic data. The two-member test uses the compiled handler and an isolated test repository.
- Confirm that the linked project has authentication on all deployments, no public sharing exceptions, its existing server-only data key and a **private** Blob store. Use an approved clean checkout of the exact branch commit. Record the existing pilot target for rollback.
- Deploy **Preview** with `ATLAS_PILOT_HOST=atlas-vc-pilot.vercel.app` supplied to both build and runtime. Never pass secret values on the command line. The pilot build verifies the encrypted release, tests encrypted readback and competing writes on a temporary object, then checks the pilot library. A failed check must stop the release.
- Verify the candidate with `node scripts/check-protection.mjs https://<candidate>.vercel.app`. Only after the checks pass, use `vercel alias set <candidate>.vercel.app atlas-vc-pilot.vercel.app`. Repeat the check on the stable address. Verify the alias still belongs to the same project and production is unchanged. Check individual user grants after each release. If a candidate fails, point the alias back to the last verified pilot build and repeat the checks.
- The workspace endpoint is active on the configured pilot hostname only. The project depends on Vercel Deployment Protection for authorization. The application validates the request host and origin, bounds writes, and rejects stale revisions. A random preview URL cannot serve as the pilot link.
- The store holds one authenticated, encrypted document at `atlas/pilot/workspace-v1.enc`. It contains names, allowed URL filters, IDs and archive flags. There is no copy of the deal table in this document. The server derives a separate workspace key from the existing data key. Before rotating keys, migrate this object using the original key and verify readback. Preserve the same store across releases. Archives are reversible within the document. Rolling back the app does not roll back edits. Maintain separate backups if history or disaster recovery is required.
- Pilot bounds include 20 workspaces, 100 views and 150 watch entries per workspace, and 768 KiB overall. Archived items count toward these limits. Move to an identity-aware transactional database for per-user permissions, durable audit history or larger teams.
