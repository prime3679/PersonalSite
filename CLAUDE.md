# PersonalSite, Project Context

Adrian Lumley's personal site. Live at https://adrianlumley.co. Cloudflare Workers Assets is the authoritative production runtime for the apex host. Nothing deploys on push: a production release is the explicit Cloudflare deploy below.

## Stack
- **Framework:** Astro + TypeScript + Tailwind CSS
- **Typography:** two languages, each internally consistent. The record (homepage and connected pages): one sans (Geist via `@fontsource-variable/geist`) at body size and weight 400, italic reserved for labels, one 1.5x size jump per page, one ink on flat paper. Essays (`/writing/<slug>/`): Newsreader title and prose via `src/styles/essay.css`, the only route that imports or preloads the serif. Lab tools in `public/lab/` keep their own look
- **Deploy:** Cloudflare Workers Assets for `adrianlumley.co/*`; a separate Cloudflare redirect Worker for `www.adrianlumley.co/*`; no other publication path
- **Style:** premium editorial/product-leader surface with subtle systems cues, not a terminal dashboard

For HTML, CSS, and client-side JavaScript, follow the Modern Web Guidance skill at `.agents/skills/modern-web-guidance` and prefer accessible, Baseline-supported platform features.

## Key Files
- `src/pages/` , all pages and routes
- `src/layouts/Base.astro` , shared head/OG shell, skip link, `<Header />`, `<main>`, and footer; `chrome={false}` drops header and footer, which the homepage uses
- `src/components/Header.astro` , header with wordmark and the three-item nav on one row at every width; no menu toggle
- `src/components/Redirect.astro` , meta-refresh stub for moved routes (`/work/`, `/services/`, `/now/`, `/blog/`)
- `src/data/nav.ts` , single source of truth for public nav
- `src/data/siteMetadata.ts` , title, description, social links, OG defaults
- `src/lib/content.ts` , canonical collection queries and route path helpers
- `src/lib/format.ts` , shared date formatting
- `src/content/blog/` , writing posts, still used as the content collection
- `src/lib/og-image.ts` and `src/pages/og/` , generated 1200x630 OG cards
- `src/styles/global.css` , global tokens, typography, layout, reduced-motion rules
- `public/lab/<slug>/` , self-contained HTML demos and toys
- `AGENTS.md` , agent-facing current operating guide
- `.hermes/verifiers/` , repo-local verification harness

## Canonical Public Nav
Defined once in `src/data/nav.ts` and rendered by the header and the footer.

```text
writing · lab · about
```

Rules:
- three items fit on one row at 320px, so there is no hamburger or mobile menu
- contact is the `email` link in the footer and on about
- `adrian lumley` wordmark must not wrap
- do not hardcode alternate nav labels in pages
- old `/blog/` URLs must keep redirecting/aliasing to `/writing/`

## Record Rules (every connected page)
The record does not stop at the homepage. Inner pages share one type system:
- body: the record sans at `--text-body`, weight 400, `--ink` on flat `--paper`; no `--ink-soft` text, no gradient
- the page title is the page's one size jump (`--text-feature`, same as the homepage feature title)
- section names, ledger keys, and eyebrows are italic `.label`s at body size; nothing uppercase, nothing tracked, nothing in mono outside code
- tables are `.rows` / `.row` (key column, value column), the same shape as the homepage ledger
- no reveal or fade-in animation, no view-transition crossfade, no hover lift
- one link style everywhere

One other language sits beside the record, whole on its own pages; do not mix it into the record or flatten it:
- essays (`/writing/<slug>/`) read in Newsreader, title and prose, inside record chrome (`src/styles/essay.css`, essay route only). The writing index stays a record table with its tag chips, per-post tag links, and `?tag=` deep links; no reading-time lines. List is record, article is essay.

## Homepage Rules
The homepage is the record, not an app shell:
- no site header, wordmark, or site footer on `/`
- dark ink on light paper from the first paint; no fade-in or reveal animation on the record
- dark mode follows the visitor's system setting (`prefers-color-scheme` in `tokens.css`) and remaps paper and ink together; never light ink on light ground. there is no toggle and no easter-egg script
- one lede line that names the work (enterprise ai adoption), the featured essay with date and dek, currently/past, writing, lab, then the four footer links
- no name-hero, no contact pitch

## Live Routes That Matter
- `/`
- `/writing/`
- `/lab/`
- `/about/` (includes the work record; `/work/` redirects to `/about/#work`)
- `/contact/`
- `/privacy/` (footer link)
- `/rss.xml`

Legacy/support routes may exist for compatibility or toys, but they must not re-enter the primary public surface unless Adrian explicitly asks.

## Public-Surface Rules
- all UI copy should be lowercase unless proper nouns require otherwise
- no em dashes in shipped public source/content
- no mockup scaffold labels such as `homepage / hero`, `lab / flagship card`, or `signal room / episode log`
- no public OpenClaw references
- no active public Operator Stack, FamilyOS, bishop-bench, or retired Mission Control cards/routes/stat tiles
- Rogue is retired; no public Rogue references or running-agent claims
- no public Bishop or Mission Control references; the Signal Room serial that carried them is retired
- no paid offer, checkout link, or advisory pitch: the Past the Pilot offer pages are retired (past the pilot, including the lab's ledger, is off the site entirely as of 2026-12-12; the pastthepilot subdomain is separate and untouched)
- Hyperscience is listed in the career record again, between Disney/ESPN and EA Sports (Adrian, 2026-12-15: "We should put Hyperscience back"). It was taken off on 2026-11-10.
- Apple may appear as a SiriusXM partner (Adrian, 2026-12-15: "At SXM we did partnerships with apple, Google, Tesla, ESPN and fox"), but Apple is still not listed as an employer or role
- the Trust Layer series is retired: no Claude connector teardown essays (Gmail, Drive, Slack, Calendar) and no Trust Layer references
- keep public family details generic if encountered
- do not invent metrics or work outcomes

## Lab Rules
The Lab page (`src/pages/lab.astro`) is intentionally lean, in this order:
- one short section per surviving tool: fork, meeting price tag (with a link to its essay), ink field
- no toy cards, no stat tiles, no Operator Stack, no "also built" list
- the homepage lab rows link to these three tools; keep their hrefs pointing at live `public/lab/` pages. past the pilot is off the site entirely (Adrian, 2026-12-12)
- every page under `public/lab/` carries a visible `back to lab` link in its own type and ink
- the site is for people evaluating Adrian's work: add a tool only if it says something about how he builds or thinks

## Verification Commands
Before pushing public-site changes run:

```bash
npm run check
npm run build
npx vitest run
npx playwright test tests/mobile/mobile-nav.spec.ts tests/header.spec.ts tests/e2e/homepage.spec.ts --project=mobile-chrome --project=chromium
node .hermes/verifiers/public-surface-scan.mjs
node .hermes/verifiers/canonical-links.mjs
node .hermes/verifiers/mobile-homepage.mjs
```

For homepage/header/mobile changes verify 320, 375, 390, and 414px widths:
- no horizontal scroll
- no wrapping wordmark
- all three nav links on the wordmark's row
- nav links remain tappable
- hero type does not swallow the first screen
- no mockup scaffold labels

## Deploy

The authoritative production release uses the Cloudflare scripts:

```bash
npm run deploy:cloudflare
npm run deploy:cloudflare:www
npm run deploy:cloudflare:all
```

`deploy:cloudflare` builds and deploys `dist/` through `wrangler.toml` to the `adrianlumley.co/*` Worker route. `deploy:cloudflare:www` deploys the separate redirect Worker through `wrangler.www.toml`. `deploy:cloudflare:all` performs both in sequence.

A push to `main` deploys nothing; it only runs the Tests workflow (`.github/workflows/test.yml`), the same checks a pull request gets. After an authorized Cloudflare deploy, wait for completion and verify the live URL.

## zero-context contribution
For fresh-agent contribution work, start with `REVIEW.md`, then `AGENTS.md`, this file, and `docs/zero-context-contribution.md`. Before implementation, read `.agent/contribution-contract.json` and `.agent/architecture.json`.

Use `.agent/contribution-contract.json` as the enforceable contract and `.agent/contribution_gate.py` for local audit and verify runs.

Humans can open `docs/architecture.html` directly from disk for the synchronized visual architecture map.
