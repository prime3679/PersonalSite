# agents guide for adrianlumley.co

This repo is Adrian Lumley's public personal site. Treat it as a premium editorial/product-leader surface, not a terminal dashboard.

## stack
- Astro + TypeScript
- source pages: `src/pages/`
- content: `src/content/`
- global styles: `src/styles/tokens.css`, `src/styles/global.css`
- the lawn on the homepage: `src/park/` (tests: `src/park/*.test.ts`, `tests/e2e/park.spec.ts`)
- his jobs: `src/data/career.ts` (homepage, about, llms.txt) and `src/data/resume.ts` (the résumé page and its pdf)
- tests: Vitest and Playwright

For HTML, CSS, and client-side JavaScript, follow the Modern Web Guidance skill at `.agents/skills/modern-web-guidance` and prefer accessible, Baseline-supported platform features.

## canonical public nav
The only public nav labels, in order:

```text
writing · lab · about
```

Three items fit on one row at 320px, so there is no hamburger or mobile menu. The `adrian lumley` wordmark must not wrap. Use `contact` for links to the form in the footer and on about.

## homepage
One question, answered three times: by the lawn for a park, by the record for his own launches, by the last line for whoever is reading. It renders through `Base` with `chrome={false}`: no header, wordmark, or site footer. Text is there from the first paint with no fade-in. Dark mode follows the system setting, shows the same park at night, and must never leave light ink on light ground. There is no theme toggle and no easter-egg script.

In order: the lede with the work in it, currently/past, the shortcuts (work, résumé, writing, lab, contact), the lawn, the record (`src/components/Record.astro`), writing, lab, off the clock, compare notes, and the last line. Everything before the lawn stays above it on every screen, with the résumé on the first one. Writing shows a line from each essay (its `excerpt`, word for word). Lab shows the three tools with their pictures: meeting price tag, fork, and ink field. Adrian took past the pilot off the whole site on 2026-12-12; do not add it back. Do not restore a name-hero or add a contact pitch.

The record runs newest first, one fact a row, and answers "still live?" for each job from `src/data/career.ts`. A yes links to a public page that shows it, and `checked` is the day someone last opened all of them: open them again before changing it. Where nobody outside can tell, say so. Nothing about the current job beyond the title and the one line.

The last line (`src/lib/stayed.ts`) says roughly how long the reader stayed with each part. It counts in the browser and must never store or send anything. The privacy page says so too.

The lawn (`src/components/Park.astro`, `src/park/`) is a small simulation of a desire path: the planned way goes around, people cut across, the grass wears, others follow. That path is computed, never drawn. A visitor can draw one of their own, and the line under the lawn says how many still use it at six months, measured from the simulation; or pave where people walked. `copy link` puts the drawn line, any planted trees and the park dimensions in the address (`#path=`), so it opens already laid, with the same result, for whoever gets it; nothing is stored. The model is a simple version of Helbing, Keltsch and Molnár (1997), and the credit right under the answer stays. It falls back to a still without WebGL2 or script and holds still under reduced motion. Keep trees and lamps off the caption and controls. After changing how it looks, re-export the stills with `scripts/park/stills.mjs`.

It opens on the visitor's own date and runs six months on, so in January it goes from snow to July (`src/park/season.ts`). The season is only how the ground and trees look: it never reaches the simulation or a figure (`season.test.ts` holds this). Pin the date in any test or script that looks at colours. Two people spar on the most open ground (`src/park/bout.ts`); the one in the red gloves is Adrian, and the page says so. They wear the grass by the same rule as everyone else and are left out of every figure.

## type and layout on every page
One sans (Schibsted Grotesk) at weight 400 in three sizes, one ink on one flat ground, italic `.label`s for section names and keys, one twelve column grid, one link style. No uppercase or mono display text, no fade-in. Essays (`/writing/<slug>/`) read in Literata, title and prose; the writing index stays in the sans. Keep tag links working and show filters only above three essays. Never mix the two in one text. The margin of an essay wears where it is read (`src/components/Trail.astro`, `src/lib/trail.ts`), and one line at the end says where the reader stayed longest, if anywhere stood out. It must never store or send anything.

## résumé
`/resume/`, the printed page and `public/adrian-lumley-resume.pdf` are one document from `src/data/resume.ts`. After changing it or the page, run `npx astro dev --port 4410` and `node scripts/resume/pdf.mjs`; a unit test fails while the file is older than the words. Sentence case, because it is a document. No phone number, address or email on any of the three. Never add or change a figure on it without Adrian.

## public-surface rules
- all UI copy should be lowercase unless proper nouns require otherwise
- no em dashes in shipped public source/content
- no mockup scaffold labels such as `homepage / hero`, `lab / flagship card`, or `signal room / episode log`
- no public OpenClaw references
- no public Operator Stack, FamilyOS, bishop-bench, or retired Mission Control cards/routes/stat tiles
- Rogue is retired; no public Rogue references or running-agent claims
- no public Bishop or Mission Control references; the Signal Room serial that carried them is retired
- no paid offer, checkout link, or advisory pitch: the Past the Pilot offer pages are retired (past the pilot, including the lab's ledger, is off the site entirely as of 2026-12-12; the pastthepilot subdomain is separate and untouched)
- Hyperscience is listed in the career record again (Adrian, 2026-12-15: "We should put Hyperscience back"). It was taken off on 2026-11-10. Every list of his jobs runs newest first: Salesforce, SiriusXM, EA Sports, Hyperscience, Disney/ESPN.
- Apple may appear as a SiriusXM partner (Adrian, 2026-12-15: "At SXM we did partnerships with apple, Google, Tesla, ESPN and fox"), but Apple is still not listed as an employer or role
- the Trust Layer series is retired: no Claude connector teardown essays (Gmail, Drive, Slack, Calendar) and no Trust Layer references

## routes that matter
- `/`
- `/writing/`
- `/lab/`
- `/about/` (includes the work record)
- `/resume/`
- `/contact/`
- `/privacy/` (footer link)

Old `/blog/`, `/work/`, `/services/`, and `/now/` URLs must keep redirecting instead of 404ing.

## verification commands
Run these before pushing public-site changes:

```bash
npm run check
npm run build
npx vitest run
npx playwright test tests/mobile/mobile-nav.spec.ts tests/header.spec.ts tests/e2e/homepage.spec.ts --project=mobile-chrome --project=chromium
node .hermes/verifiers/public-surface-scan.mjs
node .hermes/verifiers/canonical-links.mjs
node .hermes/verifiers/mobile-homepage.mjs
```

## test commands for agents
One command runs every check, in order, and stops at the first failure without deploying anything:

```bash
npm run deploy:gate
```

It runs, in order: `npm run check` (types), `npx vitest run src` (unit tests, including the site-rules mutation tests), `npm run build`, the public surface scan, canonical links, `npm run site-rules`, Playwright on chromium and mobile-chrome (including the visitor journey), and the mobile homepage verifier. `npm run deploy:cloudflare` runs the same gate and deploys only if every step passes. Never deploy around a failed or skipped check.

Faster single checks while working:

```bash
npm run site-rules      # built-output site rules, needs a fresh npm run build
npm run test:journey    # mobile journey: home -> résumé -> work record -> writing -> essay -> contact
```

Site rules checked over `dist/` by `scripts/site-rules/check.mjs`:
- writing carries only the three essays: the-honest-record, meeting-cost, second-order-effects
- Past the Pilot never appears, including llms.txt
- @0h_adrian and x.com/0h_adrian are never linked or named
- Hyperscience appears only as a U.S. government project, with no agency named
- Apple appears only as a SiriusXM partner
- zero em dashes in rendered copy
- no broken internal links, missing fragments, or links that pay a 308
- contact field borders stay at least 3:1 against the paper in both modes

When you add or change a check, break the thing it guards on purpose and watch the check fail before you trust it.

## visual quality gates
For homepage/header/mobile changes verify 320, 375, 390, and 414px widths:
- no horizontal scroll
- no wrapping wordmark
- all three nav links on the wordmark's row
- nav links remain tappable
- hero type does not swallow the first screen
- no mockup scaffolding labels

## git/deploy
- direct-to-main pushes are allowed for verified private repo/site work
- Cloudflare Workers Assets is the authoritative production runtime for `adrianlumley.co/*`
- `npm run deploy:cloudflare` builds and deploys `dist/` through `wrangler.toml`; `npm run deploy:cloudflare:www` deploys the separate `www.adrianlumley.co/*` redirect Worker; `npm run deploy:cloudflare:all` performs both
- pushes to `main` run the Tests workflow and deploy nothing; production changes only through the Cloudflare deploy commands
- never report done at commit or push only; after an authorized production deploy, wait for it to complete and verify the live URL in browser or via fetch before declaring live

## zero-context contribution
For fresh-agent contribution work, read `REVIEW.md` first, then this file, `CLAUDE.md`, and `docs/zero-context-contribution.md`. Before implementation, read `.agent/contribution-contract.json` and `.agent/architecture.json`.

The repo-owned contract lives at `.agent/contribution-contract.json`, and the local gate lives at `.agent/contribution_gate.py`.

The synchronized human architecture map lives at `docs/architecture.html` and works when opened directly from disk.

Zero-context contribution work should tighten doctrine, contracts, tests, and verification without changing the public site surface unless the task explicitly asks for site changes.
