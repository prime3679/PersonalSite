# agents guide for adrianlumley.co

This repo is Adrian Lumley's public personal site. Treat it as a premium editorial/product-leader surface, not a terminal dashboard. This is the one guide: `CLAUDE.md` only imports it, so every agent gets the same rules.

## stack
- Astro + TypeScript, Tailwind CSS plus tokens in `src/styles/tokens.css` and `src/styles/global.css`
- source pages: `src/pages/`; content: `src/content/` (writing posts live in `src/content/blog/`)
- the lawn on the homepage: `src/park/` (tests: `src/park/sim.test.ts`, `src/park/path.test.ts`, `tests/e2e/park.spec.ts`)
- the worn margin of an essay: `src/components/Trail.astro`, `src/lib/trail.ts`
- lab tools: `public/lab/<slug>/`, self-contained HTML
- tests: Vitest and Playwright
- component, route and data-flow map: `.agent/architecture.json`

## canonical public nav
Defined once in `src/data/nav.ts`, rendered by the header and the footer. The only public labels, in order:

```text
writing · lab · about
```

Three items fit on one row at 320px, so there is no hamburger or mobile menu. The `adrian lumley` wordmark must not wrap. Use `contact` for links to the form in the footer and on about. Do not hardcode other nav labels in pages.

## homepage
One line, one lawn, then the record; not an app shell. No header, wordmark, site footer, name-hero, contact pitch, theme toggle or fade-in. The path on the lawn is computed, never drawn, and nothing a visitor draws is stored or sent. **Read `docs/homepage.md` before changing it.**

## type and layout on every page
Two faces, never mixed in one text: Schibsted Grotesk for the whole site, Literata for essays only (`src/styles/essay.css`, the only route that loads it). Geist Mono for code. Lab tools keep their own look.

The page is pavement: flat, one ground colour, one ink. Every page shares one grid and one type system:
- three sizes and no more: body (`--text-body`), title (`--text-title`), display (`--text-display`), all weight 400
- inner pages hang a page title and italic `.label`s in the left column and the text in the right one; below 60rem they stack
- section names, ledger keys, and eyebrows are italic `.label`s at body size; nothing uppercase, nothing tracked, nothing in mono outside code
- no reveal or fade-in animation on text, no view-transition crossfade, no hover lift
- one link style everywhere: ink, a hairline underline clear of the descenders (`--link-offset`)
- the earth colour (`--worn`) belongs to the path: the slider, a rule in an essay, the margin of an essay where it has been read. it is not an accent to spread around
- a single tree still may stand at the edge of an inner page (`PageTree.astro`); decoration, empty alt, never over text

Essays (`/writing/<slug>/`) read in Literata, title and prose, inside the same chrome (`src/styles/essay.css`, essay route only). The dated writing index honors `?tag=` deep links. Show the tag filter and per-post tags when there are more than three essays. Omit reading times. The margin wears where the reader stays (`src/lib/trail.ts`) and a line at the end says where that was longest; nothing about it is stored or sent, and the page says so.

## public-surface rules
- all UI copy should be lowercase unless proper nouns require otherwise
- no em dashes in shipped public source/content
- no mockup scaffold labels such as `homepage / hero`, `lab / flagship card`, or `signal room / episode log`
- no public OpenClaw references
- no public Operator Stack, FamilyOS, bishop-bench, or retired Mission Control cards/routes/stat tiles
- Rogue is retired; no public Rogue references or running-agent claims
- no public Bishop or Mission Control references; the Signal Room serial that carried them is retired
- no paid offer, checkout link, or advisory pitch: the Past the Pilot offer pages are retired (past the pilot, including the lab's ledger, is off the site entirely as of 2026-12-12; the pastthepilot subdomain is separate and untouched)
- Hyperscience is listed in the career record again, between Disney/ESPN and EA Sports (Adrian, 2026-12-15: "We should put Hyperscience back"). It was taken off on 2026-11-10.
- Apple may appear as a SiriusXM partner (Adrian, 2026-12-15: "At SXM we did partnerships with apple, Google, Tesla, ESPN and fox"), but Apple is still not listed as an employer or role
- the Trust Layer series is retired: no Claude connector teardown essays (Gmail, Drive, Slack, Calendar) and no Trust Layer references
- keep public family details generic if encountered
- do not invent metrics or work outcomes

## lab
The Lab page (`src/pages/lab.astro`) is intentionally lean, in this order:
- one short section per surviving tool: fork, meeting price tag (with a link to its essay), ink field
- no toy cards, no stat tiles, no Operator Stack, no "also built" list
- the homepage lab rows link to these three tools; keep their hrefs pointing at live `public/lab/` pages. past the pilot is off the site entirely (Adrian, 2026-12-12)
- every page under `public/lab/` carries a visible `back to lab` link in its own type and ink
- the site is for people evaluating Adrian's work: add a tool only if it says something about how he builds or thinks

## routes that matter
- `/`
- `/writing/`
- `/lab/`
- `/about/` (includes the work record)
- `/contact/`
- `/privacy/` (footer link)
- `/rss.xml`

Old `/blog/`, `/work/`, `/services/`, and `/now/` URLs must keep redirecting instead of 404ing.

Legacy routes may exist for compatibility, but they must not re-enter the primary public surface unless Adrian explicitly asks.

## checks
One command runs every check, in order, and stops at the first failure without deploying anything:

```bash
npm run deploy:gate
```

It runs, in order: `npm run check` (types), `npx vitest run src` (unit tests, including the site-rules mutation tests), `npm run build`, the public surface scan, canonical links, `npm run site-rules`, Playwright on chromium and mobile-chrome (including the visitor journey), and the mobile homepage verifier. `npm run deploy:cloudflare` runs the same gate and deploys only if every step passes. Never deploy around a failed or skipped check.

Faster single checks while working:

```bash
npm run site-rules      # built-output site rules, needs a fresh npm run build
npm run test:journey    # mobile journey: home -> work record -> writing -> essay -> contact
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
For fresh-agent contribution work, read `REVIEW.md` first, then this file and `docs/zero-context-contribution.md`. Before implementation, read `.agent/contribution-contract.json` and `.agent/architecture.json`.

The repo-owned contract lives at `.agent/contribution-contract.json`, and the local gate lives at `.agent/contribution_gate.py`.

The synchronized human architecture map lives at `docs/architecture.html` and works when opened directly from disk.

Zero-context contribution work should tighten doctrine, contracts, tests, and verification without changing the public site surface unless the task explicitly asks for site changes.
