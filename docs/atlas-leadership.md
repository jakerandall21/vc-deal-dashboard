# Leadership in Atlas Research

Companies → Leadership ranks the full release by disclosed round size, then latest date, then ascending Deal ID. Keep the first round per PitchBook Company ID and stop at 250. The dashboard filter intersects those winning IDs. A smaller round in another period never replaces a winner. A public role belongs to the company and may differ at closing.

## Evidence

Company pages and public biographies supply the role and each earlier affiliation separately. Each citation is a direct HTTPS link. Earlier affiliations include prior ventures. A founding team contributes at most one company to each employer bar. Companies can occur in several bars. Profile counts are person-company roles, so a repeat founder can contribute to several companies. No match means unknown.

Only the reported financing enters totals. Test the public-source filter against selected deal IDs and reconcile the selected amount plus all other recorded rounds plus the below-floor residual to the market. Spot checks include “Who founded Stripe across all years?” and “Which founders previously worked at OpenAI?” The results export includes public references. Company Detail and Ask Atlas keep personal profiles separate from the grouped evidence under Role & Affiliation Sources.

A person's url is evidence of a role. The optional wikipedia.url is a reviewed personal biography. Capture the canonical URL only after following redirects, checking the article subject and corroborating the person's connection to that particular company. Exclude company redirects, namesakes and disambiguation pages. Use wikipedia.listedAs only for an independently verified variant of the person's name. Leave the personal link absent when uncertain. Never generate a link from a name or reuse a role citation as a fallback.

## Protected Releases

The candidate build uses NEXT_PUBLIC_ATLAS_LEADERSHIP=1 and ATLAS_LEADERSHIP_SHA256. Compute the second value independently from the workbook as SHA-256 of compact JSON arrays of company ID, winning deal ID, ISO date, integer cents and estimated flag, in rank order. Never use a previously published receipt for a changed ranking. The verifier checks every month and exercises the encrypted data route.

The protected build also requires ATLAS_BIOGRAPHIES_SHA256. After reviewing destinations, compute SHA-256 of the compact UTF-8 JSON list of [company ID, name, listedAs or null, canonical personal URL] in source order for roles with biographies. It binds each destination to its reviewed identity even if a different person has the same name. The v3 snapshot retains earlier role evidence and the original free profile receipts.

A first import takes a private JSON object containing checked (ISO day), receipt and companies as defined by LeadershipBook, without release or ids. Gzip it and encrypt with a random AES-256-GCM import key. Stage only IV (12 bytes), authentication tag (16 bytes) and ciphertext concatenated as work/models/people.enc. Supply the base64 key as the temporary sensitive build variable ATLAS_PEOPLE_IMPORT. Keep the key and private files outside Git. Subsequent builds recover an authenticated snapshot from private Blob using the release receipt and DATA_KEY. A changed public-source edition uses a new immutable path. Validate company and person matches again when carrying citations forward.

## Free Profile Checks

Only an explicit candidate build with ATLAS_MONID_RUN equal to the current UTC day (YYYY-MM-DD) starts a batch. Browsing, searching and ordinary deploys make no Monid requests. The sensitive key is monid_key or MONID_API_KEY on Preview. Never expose it to the browser.

The batch first reserves the day in private Blob. It checks one previously unchecked cited person per company, up to 24 searches and 24 profile reads. Free service limits are shared, so other workspace usage can stop it earlier. Only names and a public LinkedIn URL enter requests. Require a fixed zero USD offer, maxCost of zero and zero-cost receipts. Reject ambiguous matches and disagreement between search and profile on company, person, role or URL. Save only confirmed links and batch accounting. No raw profiles, paid alternatives or automatic retries. If a write fails after execution, review the atlas-leadership run receipts and recover by run ID without resubmission.

Run npm run test:semantic, npm run lint and the leadership browser check against an enabled build. The browser test injects synthetic responses and checks keyboard controls, citations, filters, history and accessibility through 320px.
