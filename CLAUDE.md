# PersonalSite, Project Context

Adrian Lumley's personal site. Live at https://adrianlumley.co. Cloudflare Workers Assets is the authoritative production runtime for the apex host. Nothing deploys on push: a production release is the explicit Cloudflare deploy below.

## Stack
- **Framework:** Astro + TypeScript + Tailwind CSS
- **Typography:** two faces, never mixed in one text. Schibsted Grotesk (`@fontsource-variable/schibsted-grotesk`) for the whole site at weight 400, in three sizes: body, title, display (`tokens.css`). Literata with optical sizes for essays (`/writing/<slug>/`), title and prose, via `src/styles/essay.css`, the only route that imports or preloads the serif. Geist Mono for code. Lab tools in `public/lab/` keep their own look
- **Deploy:** Cloudflare Workers Assets for `adrianlumley.co/*`; a separate Cloudflare redirect Worker for `www.adrianlumley.co/*`; no other publication path
- **Style:** premium editorial/product-leader surface: quiet type, and one living picture on the homepage, not a terminal dashboard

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
- `src/lib/curl.ts` , straight quotes to curly, for essays written as html and for titles and descriptions
- `src/content/blog/` , writing posts, still used as the content collection
- `src/lib/og-image.ts` and `src/pages/og/` , generated 1200x630 OG cards
- `src/styles/tokens.css`, `global.css` , tokens, typography, the twelve column grid, reduced-motion rules
- `src/components/Park.astro` and `src/park/` , the lawn on the homepage: `sim.ts` (who walks where, the wear it leaves, and how many used the path), `path.ts` (from a drawn line to paving), `crowd.ts` and `figure.ts` (people, dogs, lamps), `layout.ts` (where trees stand), `scene.ts` and `shaders.ts` (WebGL2)
- `src/components/Trail.astro` and `src/lib/trail.ts` , the margin of an essay, worn where it is read
- `scripts/park/` , how the trees were path traced (Blender), packed, and exported as stills; nothing here runs at build time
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
The page is pavement: flat, one ground colour, one ink. Every page shares one grid and one type system:
- three sizes and no more: body (`--text-body`), title (`--text-title`), display (`--text-display`), all weight 400
- inner pages hang a page title and italic `.label`s in the left column and the text in the right one; below 60rem they stack
- section names, ledger keys, and eyebrows are italic `.label`s at body size; nothing uppercase, nothing tracked, nothing in mono outside code
- no reveal or fade-in animation on text, no view-transition crossfade, no hover lift
- one link style everywhere: ink, a hairline underline clear of the descenders (`--link-offset`)
- the earth colour (`--worn`) belongs to the path: the slider, a rule in an essay, the margin of an essay where it has been read. it is not an accent to spread around
- a single tree still may stand at the edge of an inner page (`PageTree.astro`); decoration, empty alt, never over text

Essays (`/writing/<slug>/`) read in Literata, title and prose, inside the same chrome (`src/styles/essay.css`, essay route only). The writing index is a dated list with its tag filter (words, not pills), per-post tag links, and `?tag=` deep links; no reading-time lines. The margin wears where the reader stays (`src/lib/trail.ts`) and a line at the end says where that was longest; nothing about it is stored or sent, and the page says so.

## Homepage Rules
The homepage is one line, one lawn, then the record:
- no site header, wordmark, or site footer on `/`
- one lede that names the work (enterprise ai adoption) and asks what people still use six months after launch; currently/past on the line under it, so where he works is in the first screen at every width; the featured essay with date and dek beside it from 59rem, the narrowest page on which its title keeps to one line there; the lawn; then writing, lab, and the four footer links. below 59rem the featured essay is the first item under writing instead, so the question runs straight into the lawn (it is in the page twice and shown once). writing and lab sit side by side from 40rem
- the lawn answers the question: the planned way goes around, people cut across, and over 26 weeks the grass wears into a path. the path is computed, never drawn. do not hard-code where it goes (`src/park/sim.test.ts` holds this)
- a visitor can draw a path and see who still uses it at six months, or pave where people walked. the paving is the page showing through the grass, never a texture. every figure on the line under the lawn is measured from the simulation on screen (`share()` in `sim.ts`), and `a simulation` stays beside it (`src/park/path.test.ts` holds this)
- a drawn path can be sent: `copy link` writes the line and any planted trees into the address (`#path=…&trees=…`, thousandths of the lawn, `write()` and `read()` in `path.ts`). what is laid on the lawn is always what the link says, so whoever opens it at the same size gets the same figure, and an address that holds a path keeps up with the lawn. nothing is stored, and analytics leave the hash out (`data-exclude-hash`)
- the credit to Helbing, Keltsch and Molnár, 1997, stays right under the sentence about the lawn, with `a simulation`: the lawn is a simple version of their model
- a finger draws only after `draw a path` is pressed; until then the lawn scrolls like the rest of the page. two taps, or the arrow keys and enter, do the same job as a drag
- nothing may hang over the caption or the controls: trees stay off the lower right of the lawn, and wherever the lawn is wider than it is tall the words sit under its right half (`tests/e2e/park.spec.ts` looks at the pixels)
- the lawn is drawn at the full resolution of the screen, up to 3 pixels to a css pixel, and at less only while the machine cannot keep up (`src/park/pace.ts`, held by `pace.test.ts`). change its size before a frame is drawn, never after, or that frame is empty
- the year runs on the clock, not on frames: a slow machine shows fewer pictures of it, not a longer one. when everything stops a few more frames are drawn, because safari can drop the first
- every light in the scene comes from one sun vector (`SUN` in `src/park/shaders.ts`, the same angles as `scripts/park/tree.py`)
- without WebGL2, without script, or if a file fails (the script itself included), the same moment shows as a still. reduced motion opens at six months, holding still
- every park and lab picture ships as avif with a webp beside it, and the lawn itself falls back to webp (`sheet()` in `src/park/index.ts`): never add one without the other
- after changing how the park looks, re-export the stills: `npx astro dev --port 4410`, then `node scripts/park/stills.mjs`
- dark mode follows the visitor's system setting (`prefers-color-scheme` in `tokens.css`): the same park at night. never light ink on light ground. there is no toggle and no easter-egg script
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
