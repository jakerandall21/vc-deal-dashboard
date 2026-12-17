# Atlas Research

See [Team Pilot](pilot.md) for shared workspaces, access controls and protected releases.

## Ask Atlas

Open **Search or Ask** with ⌘K or Ctrl K. Select a named profile, type a product phrase to discover companies, or ask a question. The action shown above the list tells you how Atlas will use the text. Standalone questions start from the dashboard filters and dates. A question about Seed deals leaves the next question about total VC free of the Seed filter. **New Chat** clears the transcript.

After “Top 10 Series A rounds last year”, try any of these as the next question.

| Question | Scope |
| --- | --- |
| How many deals were there? | Dashboard market and dates, including aggregate-only rounds where applicable. |
| Who led those rounds? | **Follow-Up** uses the same financing IDs. |
| Only US | **Follow-Up** keeps the US subset of those ten. |
| What about the US? | **Recalculated** ranks all eligible US Series A rounds for that year. |
| Same for 2026 | **Recalculated** repeats the ranking in the available 2026 months. |

Choose **Use Last Answer** to apply the most recent verified selection to one question. The button resets after submission, including a refusal. Suggested follow-up buttons use their answer’s context. A refusal never becomes the target of a reference.

On the [research preview](https://atlas-vc-research.vercel.app), **Ask Atlas** opens a ChatKit conversation. The strip above it shows the starting market for new questions. The selection can differ from the period and filters of a prior answer. Every answer keeps its own scope, period and coverage. **Full Answer & Sources** opens the entire ranking alongside the conversation on desktop and in place of it on mobile. Expand **Sources & Calculation** to check the selected IDs. Earlier answers remain inspectable. Only the latest answer offers follow-ups and filter changes.

**Undo** removes one step. **Edit Last Question** reinterprets the edited wording. References point to the answer before the edit. **Cancel Edit** restores the original answer. **New Chat** starts again from the dashboard filters. Closing and reopening retains up to twelve steps in the current tab while the dashboard context stays the same. **Standard View** keeps the thread in the original Atlas interface. Use **Save Team View** in the full answer for a reproducible team handoff.

| Try This | What to Check |
| --- | --- |
| Show the top five rounds in 2025 | Follow with “Who led these rounds?” Compare **Selected IDs** with the five original rounds. **All Matches** includes the larger eligible population. |
| Median post-money valuation | Review the priced sample, missing records and middle observations. |
| What drove the change in funding in November 2026? | Compare company contributions with the same month a year earlier. The aggregate remainder stays visible. |
| Exclude the three largest rounds | Each period drops its own largest matching financings. Expand **Sources & Calculation** to see the IDs, amounts and both original totals. |
| Which industries gained share with fewer deals? | Each change is in percentage points of the selected market's capital. |
| Find companies building insurance software | Matches include the field and an excerpt. Select a company to open a supporting financing. Follow up with “Who led these rounds?” |
| Show valuation discrepancies across all history | Inspect the difference between post-money, pre-money and reported round size. Flags are review leads. |

**Coverage.** Market totals use the same validated monthly cubes as the dashboard. Company, investor, theme, valuation and keyword questions cover recorded $100M+ rounds only. A named investor's round size represents the full financing. Similarity uses shared terms from the named company's latest recorded round. The time since a raise uses the latest recorded $100M+ round through the end of the release. Smaller financings may have occurred since.

**Research Threads**

Ask “Show me the largest Series A rounds last year”. A ranking without a number defaults to ten. Try “Exclude biotech”, “Which investors appeared multiple times?”, “Compare their activity with 2024” and “Show me the underlying companies”. The example assumes the November 2026 release. Each earlier answer can be opened or restored with **Undo**. Connect up to five steps with “then” to run the same sequence in one submission.

Exclusions intersect a fixed list in each window using the exact PitchBook primary industry code. “Biotech” means Biotechnology. No backfill occurs. Repeat participation means a reported name appears in two or more current rounds. Prior counts use those names within the prior period’s independently ranked selection. These are appearances within the selection. A zero can mean a name was unreported. The same financing may appear under several investors. Use the underlying deal IDs to check the overlap.

For buyers, ask “Find companies selling to hospitals”. For financing purposes, ask “Find rounds with proceeds for acquisitions”. These require explicit source clauses. Missing disclosures cannot establish that the relationship is absent. When the request also requires undisclosed earlier funding or a first-time lead, Atlas explains the gap. Where a narrower query is available, **Run This Search** submits it separately.

**Question Interpretation**

The research preview can use OpenAI to interpret a standalone financing question. **AI Parsing On** in Ask Atlas turns this off for the current dashboard session. Atlas resolves supported financial questions locally first. When enabled, only eligible standalone financial paraphrases that need interpretation go to OpenAI through Vercel AI Gateway. Atlas requests a single structured tool call with storage disabled. The planner request contains no release ID, records, source passages, selected IDs, dashboard state or previous turns. The hosted ChatKit interface separately receives the questions and display summaries described in [Team Pilot](pilot.md#chatkit-on-the-research-preview). Avoid putting confidential details into the question itself. Provider retention policies still apply.

Atlas checks the proposed operation, stage, region, date phrase and ranking limit against the question before calculating. Unsupported filters stay on the existing Atlas path. **Atlas Rules** indicates local interpretation. The fallback label indicates that the service was unavailable or the proposed plan failed checks. If there is no verified interpretation, revise the question. Company and investor lookups, product retrieval, follow-ups and saved views use their existing paths.

For example, ask “What were the top 10 seed deals in 2026?” Seed resolves to a distinct published category. A combined Pre-Seed & Angel bucket cannot satisfy Seed or either of its two parts alone. The ranking includes reported deals of at least $100M through the release month. A short list explains its coverage. **Who led these rounds?** retains the selected IDs. **Adjust Filters** and **Update Ranking** deliberately rank the new scope from scratch without changing dashboard filters or the original turn.

**Financing Series**

“What are the ten largest Series A rounds from last year?” ranks completed $100M+ financings for the calendar year before the last release month’s year. Atlas uses the exact reported Series field. Series A1, A2 and AA are distinct. A round can carry a Series A label at any VC stage. A blank label or a mention in a synopsis cannot establish the series.

Use **Adjust Filters → Reported Series** to change the ranking. **Sources & Calculation** shows the matching amount and how many source records lack a series before applying deal-level filters. **Selected IDs** and **All Matches** include the source series. Market cubes have no Series field, so a series-specific count, amount or comparison always covers recorded $100M+ rounds. **Open Source Market** opens the broader market.

**Search and Privacy**

The browser runs the financial ledger. Search uses field-weighted BM25, a versioned concept dictionary and BGE-small similarity. An MS MARCO cross-encoder scores the 24 closest distinct descriptions to refine ordering. Only source-supported matches enter the ledger. The shortlist never limits the eligible deal rows. The private semantic endpoint receives the product topic and release. It returns scores aligned to the encrypted release. Atlas ranks eligible records in the selected periods, fuses rankings and checks the source text. An embeddings outage leaves a labeled keyword and concept search available. Related candidates never enter the calculation. Descriptions reflect the available profile and cannot establish what was sold at an earlier date.

**Ask the Sources.** Pick Product, Customers, Use of Funds or Round Terms to inspect up to three cited companies. The browser sends only a question type, release and selected deal IDs. Local FLAN-T5 proposes a phrase from the description or financing synopsis. The server and browser both check character offsets and context. The browser can also highlight an explicitly worded product, audience, spending plan or round term. The label identifies the reader or the source wording rule. Only original text appears. Highlighting is a reading aid. Check the full passage for timing and customer fit. Missing text, abstentions and outages are explicit. The model never supplies deal amounts, row IDs or calculations. Issuer announcements and SEC filings are separate references in the evidence inspector.

**Sharing.** The latest 12 turns stay in tab memory. **Save Team View** stores a name, normalized plan including the topic and any frozen selections, fixed dates, release, retrieval mode and a SHA-256 digest in the private team library. It does not save chats, model highlights or source passages. A teammate opens a link with an opaque answer ID, fixed dates and measure. The app checks the active workspace, link and release, reruns the same search and checks the original IDs, source fields, cube cells and outputs against the digest. A difference withholds the answer. Team views use the shared taxonomy. **Open Source Market** deliberately opens the broader market for analysis that cannot be represented by page filters. **Sources & Calculation** separates result, selection, all-match and source-cell exports. Keep these downloads private.

**Benchmark.** Run `npm run test:semantic` with the verified public models. The labeled development set has 30 topics and 10 alternate phrasings against 180 synthetic documents. Count relevant, confirmed hits in the first five slots per query. Missing slots count as misses. The minimums are 143/150 and 48/50. This is a development benchmark and cannot establish relevance on unlabeled PitchBook records. For a model-only comparison run `node scripts/search-models.mjs --benchmark` and `node scripts/benchmark-search.mjs` after compiling with the semantic test.

The financial test matrix spans 2019–2026, each year and January plus Q1–Q3. Ten prompts per window cover market capital and count, rank, Seed, Series A, US, US Series A, strict size threshold, median post-money and participants. Five invalid requests per year test refusal. That gives 400 positive and 40 negative checks on the November 2026 release. Timing measures in-process execution including the answer audit. It excludes browser paint, network and cold starts.

**Release checks.** The protected build asks one question for every month and every full trailing year. It compares both sides against independently summed source cells in cents, checks the latest exclusions, verifies full-history deal IDs and recomputes every valuation flag. The build separately checks the Seed ranking against the original deal types, dates, ordered IDs and dollar amounts. Verification logs omit questions, deal records and financial values.

## How Periods Compare

- **1M**, **3M**, **YTD** and **12M** presets pair the same calendar months one year apart when available. **3Y** uses 36 months and the preceding 36 months. **All** has no prior period. **Period** also offers a previous period and custom disjoint ranges of equal length. Existing links with explicit dates and no comparison keep their preceding-period basis.
- An LTM ending in November 2026 compares December 2025 through November 2026 with December 2024 through November 2025. **Monthly Roll-Forward** separately starts with November 2025 through October 2026, subtracts November 2025, adds November 2026 and accounts for any changes in exclusions. Eleven months carry over. Never use this one-month difference as year-over-year growth.
- **Monthly Changes** opens at the selected end month. Returning to another report restores the original multi-month period. **Compare Markets** permits overlapping markets but rejects overlapping months when comparing dates. A zero base has no growth rate. Missing comparisons stay blank in CSV downloads.
- **Export Market Totals** includes the months, amounts, deal counts and preliminary status of each paired period. CSV files distinguish row-level fields from same-named dashboard metadata with a Dashboard prefix.

## Market Map and Financings

- **Market** shows monthly totals for the entire release. Drag across the chart or choose dates in **Period**. Keyboard users can inspect months with the arrow keys, hold Shift to select a range, press Enter to apply or Escape to cancel. **Compare** lists earlier, non-overlapping windows of equal length. A custom lag follows a date change while it still fits. Otherwise the preceding period is used if available.
- Choose **Capital Invested** or **Deal Count** to change the timeline and **Market Map**. Each industry’s width shows its share of the selection. A tile’s height shows the sub-industry’s share within that industry. Color shows the change in the tile’s share of the entire selection in percentage points. **All Sub-Industries** includes small and zero-area tiles and a CSV. The map is available above the sub-industry level with at most one stage, geography or size dimension.
- Select a tile to inspect the largest recorded round, its share of sub-industry capital and the reported lead investors. With no stage, geography or size filter, compare deal counts under $100M from the industry-by-size cube. Theme tags narrow the financing list only.
- Under **Financings**, choose **Largest** for a size ranking or **First $100M+** for the latest companies to reach that threshold in the release. The first date for a company ID is determined across the full recorded history before any filters or exclusions. Rounds before the release are unknown. **First Round Details** separates unique first observations, repeat rounds, ties on the first date and missing IDs. Only unique first observations enter the list.
- Select a financing to highlight that company’s qualifying $100M+ rounds across history. Select it again to clear the highlight. A missing company ID limits the highlight to one round. The chevron opens the profile. In the full list, select a reported lead to open the investor profile.
- Fixed thresholds and custom exclusions apply across the timeline. **Exclude Global Top 10** and **Exclude Global Top 50** rank each of the two windows separately. Outside them, the chart shows the reported market. An unavailable month is withheld. **Data Table** includes exact monthly values, preliminary status and an export.
- Choose **Industry Breakdown** to switch to stage, geography, deal size or overlapping themes. Only supported intersections are available. Theme shares use the recorded $100M+ denominator.
- In **Research → Market Structure**, select a company in **Capital Concentration** to see capital and growth without its recorded rounds. Clear that choice to preview excluding the largest three identified companies combined. Both periods remove the same IDs. The other companies and unrecorded remainder stay in the market. **Apply to Dashboard** adds the selection to the current custom exclusions. With a preset, the panel previews an additional removal only.
- **Saved Views → Scenarios** searches across recorded history. The initial list ranks the active market. Select companies, individual rounds or both, up to 50 choices. Each selected Deal ID is removed once in each window, including a deal already covered by its Company ID. A custom scenario replaces a preset. Missing IDs block a partial reconstruction. Unknown stages remain subject to the existing coverage checks. Unidentifiable amounts below $100M stay in the aggregates.
- Open **Calculation** on Market or select the change beside a headline number to inspect the calculation. **Impact** opens the selected market calculation. Source amounts are available in millions. Rounded numbers displayed in billions can differ by a rounding unit when added.
- Save an exclusion list by name inside the model. **Workspaces → Personal** stores a complete view and offers **Copy Link**. The link contains identifiers, release ID, dates and URL filters. Keep it private. A changed release triggers a warning. A link cannot transfer local classifications or restore an unavailable dataset. Browser saves are specific to the preview hostname.
- **Research → Market Structure** compares identified company concentration, inter-round timing, valuation step-ups, named investor breadth and round sizes. Select a metric to inspect the observations. HHI is the sum of squared percentage shares of identified $100M+ capital. Distribution quartiles interpolate at (n − 1) × p. Returning companies require a strictly earlier recorded date before their first included financing. Investor counts use reported names. **Industry Acceleration** compares three equal windows with a constant lag and leaves growth undefined on a zero base.
- **Research → Monthly Changes → Snapshot Revisions** compares first observed vs. latest monthly totals. Future encrypted refreshes append ID-level changes, affected field names, numeric differences in size and valuations, and the preliminary cutoff. Existing encrypted snapshots are unchanged. Single-release history has no revision rate. Software review history and reversals are separately exportable on the browser that recorded them.

## Release Assurance

`scripts/reference.mjs` is independent of Atlas's production planner, ranking and ledger. It builds month-level marginal cells directly from each source, compares every supported market and rejects prohibited industry crosses. Separately it uses the industry-by-size cube and recorded IDs for each trailing window, including one combined company and ID scenario. Values are checked in integer cents using BigInt. The protected build calls these checks on the decrypted release and logs only counts.

The release check in `scripts/verify-release.mjs` also reconstructs the Market chart from all four cubes. It compares each month and its highlighted company with the displayed series, then checks both complete windows against the ledger.

The CI workflow uses synthetic records for browser tests. Run `python -B tests/visual.py` after starting the local production build. It checks layout at six widths, axe at both endpoints and local readiness and interaction budgets. Screenshots are for visual review. Run `node scripts/check-protection.mjs https://<preview-host>` after deployment. This check requires an anonymous redirect to Vercel authentication for pages and data, and never follows it.


## Monthly Workflow

- In **Research**, use **Monthly Changes** for the last reporting month or **Attribution** to explain the current range. The attribution waterfall and Changes Only use identical amounts. The bridge starts at the prior selection and includes every residual. Selecting a bar follows the industry path. Change the primary measure to switch between counts and capital.
- In **Industries**, open a branch or leaf for its time series, global share, composition, concentration and company records. Global share uses the worldwide denominator for that period and exclusion setting. Changing the composition dimension clears any existing single-dimension filter on that industry.
- In **Companies**, look up an investor by name or add companies in **Compare**. Lead and participant rankings overlap. A co-led round contributes its full value to each applicable name. Never sum across investors to estimate market capital. Unmapped company IDs stay separate. The funding history includes recorded rounds outside the filter and omits all rounds below the reporting threshold.
- **Saved Views** and **Watchlist** are browser- and origin-specific. They persist names, filter parameters and identifiers locally. Rolling views move by month count and retain an explicit comparison lag. Fixed views preserve dates. Keep saved names and exported files private. PNG exports render in the browser and reflect the current layout and active chart controls.

## Rolling Trends

- Open **Research → Rolling Trends**. Each bar ends one month later than its predecessor and covers the same number of months as the selection. A 12-month selection over 95 months has 95 − 12 + 1 = 84 complete windows. Hover to preview. Use the chart, arrow keys, Home, End or **Ending** to inspect a window. **Use This Window** applies it to the dashboard and link. **Window Data** exposes exact values and a CSV for both measures.
- **Rank to Date** includes the inspected window. **Earlier Peak**, **Earlier Median** and percentile use all earlier endpoints, including overlapping windows. Ties get half weight in the percentile. Each window ranks global exclusions independently. A stage-filtered window with an excluded round of unknown stage retains a gap on the timeline and stays out of the benchmark.
- Expand **Monthly Roll-Forward**. **Rolling In** and **Rolling Out** show the months entering and leaving versus the previous endpoint. With Top 10 or Top 50 excluded, **Exclusion Changes** tracks deals that stayed in the shared months but moved across the exclusion cutoff. Prior endpoint − outgoing + incoming + restored − newly excluded = inspected endpoint. **Comparison** and **Change by Company** use the selected comparison lag instead. These are comparisons within the same dataset. Revisions across different snapshots are shown separately.
- The size bands reconcile capital and counts. An industry combined with stage or geography has no independent size control. Its residual is **Unverified Remainder**. **Unmapped Stage** keeps verified gaps separate. Company differences group recorded rounds by company ID, keep missing IDs separate and include changes outside recorded rounds. Theme and segment tags apply to records only and do not change the rolling market.
- **Capital Quality** flags whole recorded rounds using the estimate field, synopsis and matching public disclosures. Flags can overlap. **Any Signal** counts each flagged deal once. **No Signal** means no evidence was detected in these fields. Neither category measures cash received or net equity. Open a round for evidence. No flag, component or public announcement changes reported size.
- The authenticated preview verifies every 12-month endpoint for every exclusion against a fresh dashboard query, including the deal IDs, size buckets, first and last months, company differences and deduplicated quality totals. It also checks selected markets and known stage differences. A failed reconciliation blocks the build.

## Software, Themes and Investors

- **Industries → Software Taxonomy** assigns one product segment to each recorded software round. Open **Classification Evidence** to inspect competing rules and the shift from v3. Specific structured products outrank broad labels. Equally supported products go into one **Needs Review** bucket. A segment row opens all of its deals. Use the separate theme subset link to narrow to a tag. Review changes apply to the company ID within this leaf, or one round when an ID is absent. Review the impact inside and outside the selection, then apply. Use **Undo** immediately or apply **Automatic** later. The browser stores decisions for the current site, snapshot and rule version. Use **Export All Decisions** before changing previews or releases. A link includes a fingerprint of the decisions. It does not transfer them. A mismatch displays a warning.
- **Research → Themes** compares tagged and untagged rounds in the $100M+ records. Rounds with no descriptors stay in their own bucket. Stage differences have their own row. Only a verified size split earns the label **Deals Under $100M**. An industry with stage or geography uses **Unverified Remainder**. Export period values to trace the entire selection. Theme shares use all recorded capital or rounds. The period chart covers described rounds. Select a theme intersection to see the underlying deals. Recurring descriptors count distinct rounds and require at least two matches in either period. Declining includes disappeared descriptors. On narrow screens, step through periods or use Home and End without changing the interval.
- **Investors** ranks exact reported names. Switch roles to compare participants or leads. Select an overlap cell to inspect shared rounds. Co-investors include participants alongside the selected investor even when the matrix is restricted to co-leads. **Mix Overlap** compares investors with at least three rounds, averaging the overlapping shares of industry, geography and stage. Fixed dimensions are omitted. Search narrows the ranking and leaves the active investor pinned. The URL retains the role, panel, mix axis and new-investor filter. Transaction navigation follows that investor’s round history. The activity chart recalculates exclusions in each trailing year. Repeat backing requires the same company ID in at least two rounds.
- The preview build exercises the encrypted data handler, checks the cubes against source coverage, and tests six exclusions over the current year-length selection, its prior period and full history. It checks month-by-leaf bounds for stage and geography separately, software drill paths and theme subsets, stage differences, the union of named participant and lead rounds, and the most active histories for each role. Build logs contain counts only. Review any source flags and unmapped stages in **Methods**.

## Encrypted Refresh

1. On the authorized ingestion machine, retain the current encrypted files and the matching ignored local key. Keep the previous release in version control. Never put the private key or source JSON in Git. Ensure the new run has a unique ID, chronological pull date and the same $100M floor.
2. Stage the complete new meta, cubes and deals JSON in the ignored data directory. Run `node scripts/encrypt-data.mjs` from the repository root. This checks monthly cube totals and compares the size-band monthly counts and capital against recorded rows. The previous complete release is the initial reference. The encrypted versions file contains run dates, worldwide monthly totals and the IDs newly present since the last release. It does not archive investor or company details. The three original encrypted files hold the current full snapshot.
3. Keep all four ciphertext files together. Run `npm test`, `npm run lint` and `npm run build`. Deploy only to an authenticated preview with the matching server-side DATA_KEY. In **Methods**, check source flags and run **Check All Exclusions**. Verify deployment protection for the page and data endpoints before sharing.
4. In **Research → Monthly Changes**, check **Snapshot Revisions**. These are worldwide source changes across shared months, before exclusions. A newly recorded deal ID may be a backfill or a changed ID. It does not establish when the financing occurred. No revision comparison appears without two verified releases. Earlier Git revisions retain full ciphertext for authorized historical review.

## Market Intelligence

- Open **Research → Breadth**. Choose **Capital Growth** and a benchmark. Each monthly point compares the same position in the prior window. A zero denominator yields a gap. **Top 10 Share** uses the global top ten over the whole period, held fixed across the months, with a separate list for the comparison period.
- In **Momentum**, switch between branches and sub-industries. Move the period slider or step one month at a time. **Show Trail** re-ranks worldwide exclusions independently for each earlier pair and leaves unavailable points blank. The table retains new categories and aggregate residuals. At a leaf, the plot covers recorded segments only.
- **Compare Markets** changes one dimension, preserving the others. Market A is the active dashboard selection. Market B uses the same length and its own audit. Use **Swap Markets** to make B active. Avoid summing overlapping markets. Themes apply only to recorded deal views.
- Use **⌘ K** or **Ctrl K** to search. Arrow keys move through results, Enter selects, and Escape closes. **Pin** keeps a destination in search. **Watch** adds a company to the separate watchlist. Use **Clear Recent** to remove the local search history. Search stores selected destinations, never unsubmitted queries.
- Open a research drawer from the Overview allocation or largest rounds, Momentum, an investor profile, or by enabling **Quick View** in Deals. Browse related entities and use Back within the drawer. Industry reports follow compatible dashboard filters. Company and investor profiles open the full recorded history and disclose coverage.


## Regression Checks

Run `npm test`, `npm run lint` and `npm run build`. With the local build running on the loopback interface, use `python3 tests/atlas_browser.py` in an environment with Python Playwright and Chromium. Set `PORT` if the server uses a port other than 3000. Set `CHROMIUM` for an existing browser executable. The browser test intercepts all dashboard data requests with generated fixtures. It checks the stage partition, segment path and overlay, local reviews and undo, investor history, saved URL state, CSV contents, focus and narrow-screen navigation.

## Evidence

Open **Research → Round Evidence**. The link preserves the market, comparison dates, exclusions, review queue and concentration selection. Search text stays local to the open queue. The queue and export use all recorded rounds in the market before any theme overlay. Each row appears once even when several signals apply. Keep queue exports private.

- **Capital Coverage** and **Deal Coverage** partition the active ledger into records without an estimate flag, records with an estimated size, any unresolved stage difference and the existing residual. An unflagged amount can still be inaccurate. Where no size control exists the remainder stays unverified.
- **Concentration Test** independently removes the largest 1, 5 or 10 recorded rounds **inside** the selection from both selected and worldwide totals. Active worldwide exclusions apply first. Select **Inspect Removed Rounds** to see the exact list for each window. The test is unavailable without a reconciled size control or with an unresolved stage difference.
- **Valuation Gap** requires positive pre- and post-money values. Absolute post minus pre minus size must exceed the larger of $1M and 5% of size. **Post Below Round Size** can also flag records missing pre-money values. Check the financing structure before interpreting either signal.
- **Repeat Financing** uses earlier dates for the same company ID in the full recorded history. The company page lists returning participants by exact reported name. Same-day financings stay separate. “First Observed” refers to the first visible $100M+ round. It cannot establish the company's first financing.
- **Software Review** includes unresolved, mixed and changed automatic classifications without a manual selection. **AI in Description Only** flags a text match without a structured AI tag. Both use current profile attributes. Only dated sources can support a claim about the historical business.

### Financing Review

**Largest Financings** ranks the largest 50 recorded rounds by size after exclusions, within the market. Its nested Top 10, 25 and 50 amounts overlap. The denominator is recorded capital. Rankings require an exact size control. Use **Valuation Gap** in the evidence filter to see the exceptions inside that list. Selection ranks survive filtering.

**Valuation Gap** uses the signed difference (post − pre) − size. Rank by **Absolute Gap** to review material discrepancies first. The three directions partition flags into a positive change below size, change above size and flat or falling valuation. Pairs without two positive values remain untested. Both count and recorded capital must reconcile across the directions and separately across these five evidence levels, in order of priority.

1. **Amount Lead** checks shortfalls for a stated equity amount close to the increase, a labeled debt, credit, loan or secondary amount close to the remainder, or sales close to the increase in a matching equity-only Form D.
2. **Number Only** finds a dollar figure near either amount without establishing its role.
3. **Term Clue** finds financing language such as debt or secondary sales. A term can refer to other activity.
4. **Public Source Only** provides an issuer or SEC candidate with none of the preceding evidence.
5. **No Lead** leaves a review outstanding. Public coverage is incomplete.

**Both Components** is a subset of Amount Lead with two amounts in the recorded synopsis. The equity, other amount and sum must each fit their respective targets within the larger of 1% or $10,000. Confirm the currency, date and scope of each component. Even an exact sum cannot establish that the amounts belong to the same close. Debt Mention and Public Match overlap the levels. The URL retains the queue, evidence filter and ordering. Export Queue contains the selected rows with unrounded source inputs, dates, evidence and source links. Treat exports as private.

### Public Evidence Maintenance

The versioned catalog in `src/lib/announcements.ts` stores public facts with dates, source links, amounts in millions, qualifications and valuation basis where disclosed. Preserve the distinction between a commitment, an interim announcement, the final close, a single investor check and employee liquidity. Keep original currencies. Never insert private identifiers here.

Issuer matches require a normalized name or reviewed alias, one company ID in the full history, compatible headquarters country (US by default) and a release within 45 days. Multiple rounds in the window require a single matching unqualified whole-round USD amount within $10,000. Multiple releases may reference one financing. Never add them.

Download [SEC Form D quarterly ZIPs](https://www.sec.gov/data-research/sec-markets-data/form-d-data-sets) once, retaining files named `2019q1_d.zip` onward outside Git. Add new quarters to that cache. Run `python3 scripts/form_d.py /path/to/quarterly-zips 2026q3` from the repo root, replacing the end quarter as coverage advances. Commit only the refreshed compressed public index and SHA-256 manifest under `research/`. The builder uses the Python standard library. It keeps the latest eligible live observation per CIK and SEC file number, excludes pooled funds by flag and requires a first sale from October 2018 and at least $25M offered or sold. A filing may span multiple closes. Offered and sold amounts are separate. Amendments are never summed.

Form D matching uses the entire snapshot in memory. A normalized name must map to one issuer. First sale must be within 14 days for city alone or 45 days for amount alone. Matching city and size allow 90 days. A legal name variant needs both city and amount within 30 days. Competing matches are withheld on either side. Unmatched rounds can reflect issuer naming, jurisdiction, archive cutoff or thresholds. No private company lists leave the dashboard.

Verify each new release with the regression suite and protected build. Only counts enter verification logs. No paid lookups, new database, credentials or background service are required. Public observations remain separate from the encrypted source ledger and never change market totals.

### Offline Field Review

Run `python3 scripts/header_inventory.py /path/to/DEALS_ge100.xlsx` from this checkout. The reader resolves Data row 8 header references from the workbook and compares candidate fields with `src/lib/types.ts`. It does not open external links, evaluate formulas, extract deal records or change the workbook. It handles the known shared-string layout, suppresses unknown labels and rejects a missing or unrecognized header. A changed template needs a local review. Keep raw workbooks and any deal-level review material out of Git.

A **Mapped** result indicates a compatible field in the current deal schema. **Reduced** indicates that the estimate flag can lose detail from the source status. **No Raw Field** indicates that no dedicated property exists. A header inventory cannot verify how a separate pipeline transforms or discards inputs. Preserve raw secondary deal type and status separately in a future authorized intake. Do not override the primary stage, assume amounts share a currency or infer a debt amount from a valuation gap.

### Public Research and Quality

In **Research → Evidence**, open **Issuer Library**. Select a company to view the financing history, or choose an investor to follow reported roles across companies. The public set is deliberately separate from private investor rankings. The name map groups selected public spelling variants for discovery. A fund, an adviser and a parent company can have different roles. A named credit provider does not automatically participate in equity.

Each breakdown in `src/lib/publicResearch.ts` references exactly one public statement by issuer, date and label. A null component means undisclosed. A control reconciles only the listed component indexes to an independently reported figure. Never total a parent and its components. Company milestones remain outside financing records. The product descriptions are current research labels, not historical classifications.

Open **Data Quality** to see count and capital for each check in the current market. Choose a check to clear any prior queue search and inspect its rows. Checks overlap. The valuation-pair coverage test separately reconciles paired and unpaired rounds to the recorded total.

### Staging a Refresh

Use synthetic releases for development. Do not ingest or redeploy licensed data during the entitlement review. The in-memory helper `stageRefresh(previous, {base, meta, cubes, upserts, removals})` in `scripts/refresh.mjs` accepts a prior run ID, new metadata, four complete control cubes, full replacement or new rows and optional explicit removals with ID and reason. Unmentioned IDs remain. An index rearrangement requires a complete release. The helper validates monthly count and capital across the four cubes and the recorded floor by month and leaf. It neither fetches data nor writes releases.

The return value includes a candidate, aggregate change counts, newly present IDs and a private in-memory rollback record of affected rows. Discard a rejected candidate to retain the original snapshot. Keep any rollback data local and out of logs. A removal reason records an operator decision. Verify it against source evidence separately. Staging does not replace the full release audit.

**Monthly Changes → Snapshot Revisions** shows the latest two complete releases. The two identity checks are prior count = unchanged + changed + absent, and current count = unchanged + changed + newly present. Field counts overlap. A deal may be revised with no net change in monthly capital. Only fields actually supplied can be compared. Equal pivots cannot establish the absence of upstream changes. A later full export or authorized change feed is required to detect corrections to untouched IDs. Earlier release pairs without revision metadata remain readable.

### Market Review

Open **Research → Review**. Each scenario starts independently from the source snapshot. The global top ten are ranked separately for each window, before applying industry and other market filters. Select a scenario to update the dashboard. The change chart shows the net capital or count difference and links to the associated research drawer. When the industry cut would need two additional dimensions the chart stays unavailable. The investor list uses reported names in recorded rounds. It counts appearances and includes no estimate of check size.

Choose **Repeat Pricing** under **Financings**. Atlas compares positive current pre-money with positive post-money from the immediately preceding observed $100M+ financing for the same company ID. It uses full recorded history, including prior observations outside the active market. If either date has multiple rounds or the preceding valuation is missing, the comparison is withheld. It never searches further back for a more convenient valuation. The higher, flat and lower groups partition the comparisons in both count and recorded capital. Prices can reflect different securities or undisclosed intervening rounds.

The review URL retains the list and selected round. Changing the market clears the selected ID. Use the arrows to move through the list, or focus the financing panel and press Left or Right. Escape returns to the selected row. Open the queue for a scoped export. The public **Financings** tab has its own issuer and investor navigation, a breakdown filter and a statement export. These are independent of the market controls.

## Repeatable Coverage Review

Use **Research → Coverage** after each release. Start with the same saved period and selection. Export Summary to retain one row per rule, with the run ID, source cutoffs and both denominators. The change column compares time periods within one snapshot. Comparing snapshots requires two exports with the same dates and filters. A change in reported coverage may reflect changing company mix. Compare the same month and sub-industry before attributing it to a refresh.

- Each rule partitions recorded $100M+ deals and their capital into covered, outside and unavailable. The last bucket isolates a missing source. Measures overlap. The headline shows recorded vs selected totals, including any stage difference. No record attributes are imputed below the floor.
- Choose a field to inspect either side. Export Groups by month, year or sub-industry to check sparse cohorts. A group without observations has no denominator. Export Coverage includes each selected round ID and its source status. Keep these files private.
- Website normalization checks exact host uniqueness after removing www. No redirects, parent-company inference or web requests. Investor roster caps flag potential truncation. Positive valuation pairs are a completeness measure. Use Evidence for agreement checks.
- Issuer candidates use original, live, non-pooled Form D filings of any size. Match a normalized name (at least four characters, common legal suffix removed) and city (at least three) against the full snapshot. Withhold duplicate keys, multiple CIKs per Company ID and multiple Company IDs per CIK. Same-CIK registration dates are the earliest observed S-1 or F-1 in this archive. These links are retrospective. They can include later filings and cannot be used as point-in-time predictors. The round-level evidence algorithm remains separate.
- **Market Context** aligns monthly VC with independent US signals. Count original live Form D notices identifying venture capital funds and distinct EDGAR S-1/F-1 accessions by filing month. Neither measures completed fundraising or exits. Rates use the last observation of the preceding month. This avoids later-in-month yields and does not reconstruct vintage revisions. Unavailable months stay blank. Only the VC series responds to market cuts and exclusions.

### Public Refresh

Maintain a private cache outside Git with sec/, edgar/ and treasury/ folders. Reuse the Form D ZIPs described above. For a new quarter, first update sec/ and run the existing Form D builder. For a month-only update leave that receipt alone. Substitute the latest completed month and an actual SEC contact in the following commands.

```sh
python3 -B scripts/context.py /path/to/cache --through 2026-11 --fetch "Organization Name contact@example.org"
python3 -B scripts/context.py /path/to/cache --through 2026-11 --check
npm test
npm run lint
npm run build
```

The fetch option retrieves missing EDGAR master ZIPs and Treasury XML and refreshes the final Treasury year. A run without that option is offline. Use the same Python and gzip implementation for byte checks. Archive hashes in research/context-manifest.json tie both outputs to the Form D receipt and the exact public inputs. Preserve the original inputs per release when replacing a year or accepting historical revisions. Check any changed historical hash and the resulting counts before accepting the diff. The source code, manifests, compressed public issuer file and monthly reference JSON are sufficient to serve Atlas. Raw archives stay out of the deployment.

The build checks receipts. The protected preview also validates the issuer registry and joins against the encrypted release, reconciles every rule by month, year and leaf, and checks selected totals against monthly context across exclusion scenarios. An incomplete reference fails verification. New sources should declare grain, unit, observation and publication dates, deduplication key, coverage boundary and whether they can be used as of the deal date. Keep external measures out of all four VC cubes.
