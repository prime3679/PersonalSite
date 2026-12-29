<!-- DRAFT v3 for Adrian's review. Not committed. -->
# adrianlumley.co: goals (draft)

## Project goal
Help people evaluating Adrian's work understand his credibility quickly and reach the right page without friction. Source: .impeccable.md **(draft assumption: Adrian has not stated a success measure for the site)**.

No numeric targets have been set by Adrian. Where none exists, this file says "no target set".

## Whole-project criteria

| Criterion | How it is measured | Target | Current |
| --- | --- | --- | --- |
| Site rules hold on the live site | `npm run site-rules` and `node .hermes/verifiers/public-surface-scan.mjs` on the built site; fetch live pages | 0 violations | Not measured in this draft |
| Every check passes before deploy | `npm run deploy:gate` | All pass, none skipped | Not measured in this draft |
| Live matches what was shipped | Fetch the live URL after deploy and compare | Match | Not measured in this draft |
| Visitors reach the work record, writing and contact | `npm run test:journey` mobile journey | Pass | Not measured in this draft |
| Search and AI visibility | Monthly AEO rerun (evening note 2026-12-18) | no target set | 43/100 on 2026-12-18 (Kylon cross-check, judged not worth running regularly) |

## Subsystems

| Subsystem | Criterion | How it is measured | Target |
| --- | --- | --- | --- |
| Homepage | One line, one lawn, then the record; lawn works and falls back to a still | homepage e2e; mobile homepage verifier at 320, 375, 390, 414 px | Pass, no horizontal scroll |
| Lawn | Shared links open the same result on every screen | Lawn share tests (#125) | Pass |
| Writing | Only his own essays; essay pages readable | site-rules essay list check | Exactly the approved essays |
| About and career record | Matches his latest decisions | site-rules checks for Hyperscience and Apple; his review | His approval on any change |
| Lab | Three tools: meeting price tag, fork, ink field | Link checks | Live links |
| Contact | Field borders at least 3:1 in both modes | site-rules contrast check (#112) | Pass |
| Redirects | Old /blog/, /work/, /services/, /now/ redirect | canonical-links verifier | No 404s |
| Accessibility | Keyboard and screen reader support | e2e (#123 lawn arrow keys) | Pass |

## Open questions for Adrian
- What should the site achieve for him (job conversations, readers, credibility), and how would he measure it?
