# Leadership in Atlas Research

In Companies → Leadership, each company contributes its largest qualifying $100M+ financing in the active market. Ties use the latest deal date, then ascending Deal ID. The second total includes every qualifying financing for the displayed companies. Both use distinct Deal IDs. A public role belongs to the company and may differ at closing.

- **Track All-Time Top 250** fixes membership by PitchBook Company ID using the largest financing across the release. A company stays visible whenever it raised a qualifying round in the selected period.
- **Top 250 in Period** applies the market filters first, then ranks up to 250 distinct companies. Research coverage is still concentrated in the all-time group. Companies without sourced roles remain in the ranking.
- **Follow the Talent** connects a prior organization to sourced people, companies, the selected financing and its reported leads. Select an exact organization or choose the combined Google network to include research teams and related entities. Group membership does not establish historical ownership or employment.
- **Open Leadership** preserves the exact answer using a release-bound list of financing IDs. Changing the market or opening the full directory clears the selection. A saved list cannot roll to another release. If any pinned financing is missing, the dashboard withholds the selection.

Try “What are the three largest rounds in 2025?” followed by “Who founded those companies?” and “Who led those rounds?” A fresh question starts from the dashboard. When multiple rounds belong to one company the leadership step selects its largest eligible round and reports the number of matched companies.

## Evidence

Company pages and public biographies supply the role and each earlier affiliation separately. Each citation is a direct HTTPS link. Earlier affiliations include prior ventures. A founding team contributes at most one company to each employer bar. Companies can occur in several bars. Profile counts are person-company roles, so a repeat founder can contribute to several companies. No match means unknown.

Only the reported financing enters totals. Test the public-source filter against selected deal IDs and reconcile the selected amount plus all other recorded rounds plus the below-floor residual to the market. Spot checks include “Who founded Stripe across all years?” and “Which founders previously worked at OpenAI?” The results export includes public references. Company Detail and Ask Atlas keep personal profiles separate from the grouped evidence under Role & Affiliation Sources.

A person's url is evidence of a role. The optional wikipedia.url is a reviewed personal biography. Capture the canonical URL only after following redirects, checking the article subject and corroborating the person's connection to that particular company. Exclude company redirects, namesakes and disambiguation pages. Use wikipedia.listedAs only for an independently verified variant of the person's name. Leave the personal link absent when uncertain. Never generate a link from a name or reuse a role citation as a fallback.

## Career Research

Review each public biography for the prior organization, relationship and sequence relative to the current company before adding it to `research/career-sources.json`. The key is the exact English Wikipedia article slug already bound to a verified person. The protected build joins by both article and subject. Ambiguous, missing and duplicate entries block deployment. Newly reviewed facts distinguish roles, ventures and internships. Legacy affiliations have no inferred type. The build joins the public additions to the encrypted source without changing the original snapshot.

## Protected Releases

The candidate build uses NEXT_PUBLIC_ATLAS_LEADERSHIP=1 and ATLAS_LEADERSHIP_SHA256. Compute the second value independently from the workbook as SHA-256 of compact JSON arrays of company ID, winning deal ID, ISO date, integer cents and estimated flag, in rank order. Never use a previously published receipt for a changed ranking. The verifier checks the encrypted data route, both rankings for every month and calendar year, the full release, four phrasings per sourced founder company, and the ordered destination IDs and amounts for every sourced CEO and founder affiliation. Synthetic browser checks cover stale filters, reload, keyboard navigation, export, reflow and accessibility.

The protected build also requires ATLAS_BIOGRAPHIES_SHA256. After reviewing destinations, compute SHA-256 of the compact UTF-8 JSON list of [company ID, name, listedAs or null, canonical personal URL] in source order for roles with biographies. It binds each destination to its reviewed identity even if a different person has the same name. The v3 snapshot retains earlier role evidence and the original free profile receipts.

A first import takes a private JSON object containing checked (ISO day), receipt and companies as defined by LeadershipBook, without release or ids. Gzip it and encrypt with a random AES-256-GCM import key. Stage only IV (12 bytes), authentication tag (16 bytes) and ciphertext concatenated as work/models/people.enc. Supply the base64 key as the temporary sensitive build variable ATLAS_PEOPLE_IMPORT. Keep the key and private files outside Git. Subsequent builds recover an authenticated snapshot from private Blob using the release receipt and DATA_KEY. A changed public-source edition uses a new immutable path. Validate company and person matches again when carrying citations forward.

## Free Profile Checks

Only an explicit candidate build with ATLAS_MONID_RUN equal to the current UTC day (YYYY-MM-DD) starts a batch. Browsing, searching and ordinary deploys make no Monid requests. The sensitive key is monid_key or MONID_API_KEY on Preview. Never expose it to the browser.

The batch first reserves the day in private Blob. It checks one previously unchecked cited person per company, up to 24 searches and 24 profile reads. Free service limits are shared, so other workspace usage can stop it earlier. Only names and a public LinkedIn URL enter requests. Require a fixed zero USD offer, maxCost of zero and zero-cost receipts. Reject ambiguous matches and disagreement between search and profile on company, person, role or URL. Save only confirmed links and batch accounting. No raw profiles, paid alternatives or automatic retries. If a write fails after execution, review the atlas-leadership run receipts and recover by run ID without resubmission.

Run npm run test:semantic, npm run lint and the leadership browser check against an enabled build. The browser test injects synthetic responses and checks keyboard controls, citations, filters, history and accessibility through 320px.
