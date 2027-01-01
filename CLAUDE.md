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
- `src/components/Park.astro` and `src/park/` , the lawn on the homepage: `sim.ts` (who walks where, the wear it leaves, and how many used the path), `path.ts` (from a drawn line to paving), `season.ts` (what the day of the year does to the look), `crowd.ts` and `figure.ts` (people, dogs, lamps, footprints), `bout.ts` (the two people sparring), `layout.ts` (where trees stand), `scene.ts` and `shaders.ts` (WebGL2)
- `src/components/Record.astro` and `src/data/career.ts` , his launches and whether each is still live
- `src/pages/resume.astro`, `src/data/resume.ts` and `scripts/resume/pdf.mjs` , the résumé: page, print and pdf from one source
- `src/components/Trail.astro` and `src/lib/trail.ts` , the margin of an essay, worn where it is read
- `scripts/park/` , how the trees were path traced (Blender), packed, and exported as stills; nothing here runs at build time
- `public/lab/<slug>/` , self-contained HTML demos and toys: fork, the meeting price tag, ink field. `scripts/lab/capture.mjs` takes their pictures and share cards
- `AGENTS.md` , agent-facing current operating guide
- `.hermes/verifiers/` , repo-local verification harness

## Canonical Public Nav
Defined once in `src/data/nav.ts` and rendered by the header and the footer.

```text
writing · lab · about
```

Rules:
- three items fit on one row at 320px, so there is no hamburger or mobile menu
- the `contact` link in the footer and on about opens the form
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

Essays (`/writing/<slug>/`) read in Literata, title and prose, inside the same chrome (`src/styles/essay.css`, essay route only). The dated writing index honors `?tag=` deep links. Show the tag filter and per-post tags when there are more than three essays. Omit reading times. The margin wears where the reader stays (`src/lib/trail.ts`) and a line at the end says where that was longest; nothing about it is stored or sent, and the page says so.

## Homepage Rules
The homepage is one question, answered twice: by the lawn for a park, and by the record for his own launches:
- no site header, wordmark, or site footer on `/`
- the lede names the work (enterprise AI adoption) and asks what people still use six months after launch. currently/past and the shortcuts (work, résumé, writing, lab, contact) come before the lawn at every width, and the résumé link is always on the first screen. from 59rem the shortcuts are a column beside the lede. on smaller screens they are one row, with a drawing invitation under them
- after the lawn: the record, writing, lab, off the clock, compare notes, in that order at every width
- the record (`src/components/Record.astro`) runs newest first, one fact a row, and says for each job whether the thing is still live. every yes links to a public page that shows it, and what has ended says so, with a link too. a row that names partners answers for each of them, or says how many the answer covers. `checked` in `src/data/career.ts` is the day somebody last opened them all: open them again before you change it. where nobody outside can tell, it says that. for the current job, the title and one line, nothing else
- writing shows a line from each essay, word for word (`excerpt`), and lab shows each tool's picture. both headings link to their indexes
- do not time the reader here. a closing line that told people how long they had stayed was tried on 2026-12-31, and everyone who read it cold disliked it
- the lawn answers the question: the planned way goes around, people cut across, and over 26 weeks the grass wears into a path. the path is computed, never drawn. do not hard-code where it goes (`src/park/sim.test.ts` holds this)
- a visitor can draw a path and see who still uses it at six months, or pave where people walked. the paving is the page showing through the grass, never a texture. every figure on the line under the lawn is measured from the simulation on screen (`share()` in `sim.ts`), and `a simulation` stays beside it (`src/park/path.test.ts` holds this)
- `copy link` writes the line and planted trees in thousandths of the lawn and the park dimensions in millimetres (`#path=…&trees=…&park=…`, `parkLink()` and `readPark()` in `path.ts`). the result stays the same across screens. older links use a common layout. the address keeps up with edits. nothing is stored and analytics leave the hash out (`data-exclude-hash`)
- the credit to Helbing, Keltsch and Molnár, 1997, stays right under the sentence about the lawn, with `a simulation`: the lawn is a simple version of their model
- a finger draws only after `draw a path` is pressed; until then the lawn scrolls like the rest of the page. two taps, or the arrow keys and enter, do the same job as a drag
- nothing may hang over the caption or the controls: trees stay off the lower right of the lawn, and wherever the lawn is wider than it is tall the words sit under its right half (`tests/e2e/park.spec.ts` looks at the pixels)
- the lawn is drawn at the full resolution of the screen, up to 3 pixels to a css pixel, and at less only while the machine cannot keep up (`src/park/pace.ts`, held by `pace.test.ts`). change its size before a frame is drawn, never after, or that frame is empty
- the year runs on the clock, not on frames: a slow machine shows fewer pictures of it, not a longer one. when everything stops a few more frames are drawn, because safari can drop the first
- it opens on the visitor's own date and runs six months on: snow in January, then a thaw that starts where people walk, mud, blossom and July (`src/park/season.ts`). the season is only a look. it never reaches the simulation or a figure (`season.test.ts` holds this), and the captions say snow only when there is snow. any test or script that looks at colours pins the date
- the winter trees and the summer ones are separate sheets, and the ones the opening needs load first (`dress()` in `src/park/index.ts`). the ground is white from the first paint when it will open white (`data-snow`)
- two people spar on the most open ground (`src/park/bout.ts`). the one in the red gloves is Adrian, and off the clock says so. they wear the grass by the same rule as everyone else, make way for a path, and are left out of every figure (`bout.test.ts` holds this)
- every light in the scene comes from one sun vector (`SUN` in `src/park/shaders.ts`, the same angles as `scripts/park/tree.py`)
- without WebGL2, without script, or if a file fails (the script itself included), the same moment shows as a still. reduced motion opens at six months, holding still
- every park and lab picture ships as avif with a webp beside it, and the lawn itself falls back to webp (`sheet()` in `src/park/index.ts`): never add one without the other
- after changing how the park looks, re-export the stills: `npx astro dev --port 4410`, then `node scripts/park/stills.mjs`. they are always taken from the same date, so six months in is October
- dark mode follows the visitor's system setting (`prefers-color-scheme` in `tokens.css`): the same park at night. never light ink on light ground. there is no toggle and no easter-egg script
- no name-hero, no contact pitch

## Live Routes That Matter
- `/`
- `/writing/`
- `/lab/`
- `/about/` (includes the work record; `/work/` redirects to `/about/#work`)
- `/resume/` (and `/adrian-lumley-resume.pdf`)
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
- Hyperscience is listed in the career record again (Adrian, 2026-12-15: "We should put Hyperscience back"). It was taken off on 2026-11-10. Every list of his jobs runs newest first.
- Apple may appear as a SiriusXM partner (Adrian, 2026-12-15: "At SXM we did partnerships with apple, Google, Tesla, ESPN and fox"), but Apple is still not listed as an employer or role
- the Trust Layer series is retired: no Claude connector teardown essays (Gmail, Drive, Slack, Calendar) and no Trust Layer references
- keep public family details generic if encountered
- do not invent metrics or work outcomes. every figure about his work is one from his own résumé, on `/resume/`; the homepage and about repeat a few of them. none is added or changed without Adrian
- the résumé carries no phone number, address or email, on the page, on paper or in the pdf. after changing `src/data/resume.ts` or the page, reprint it: `npx astro dev --port 4410`, then `node scripts/resume/pdf.mjs`

## Lab Rules
The Lab page (`src/pages/lab.astro`) is intentionally lean, in this order:
- one short section per surviving tool: fork, meeting price tag (with a link to its essay), ink field
- no toy cards, no stat tiles, no Operator Stack, no "also built" list
- the homepage lab rows link to these three tools; keep their hrefs pointing at live `public/lab/` pages. past the pilot is off the site entirely (Adrian, 2026-12-12)
- every page under `public/lab/` carries a visible `back to lab` link in its own type and ink
- what a tool works out is in a module that knows nothing of the page, with unit tests: `fork/fork-logic.js`, `meeting-cost/price.js`, `ink-field/ink.js`. the pages are held by `tests/e2e/fork.spec.ts`, `meeting.spec.ts` and `ink.spec.ts`
- the tools say that nothing leaves the page, and the browser holds them to it: each page carries a policy that refuses every connection and every script but its own, and `src/canonical-redirect.js` asks cloudflare not to write its counter into them (`no-transform`). no fonts, scripts or pictures from elsewhere, so no analytics either
- a copied link holds the meeting, the decision or the drawing after the `#`, where no browser sends it to a server, and the address is cleared once it is read. treat it as a stranger's text: bounded, checked, never written as html
- what somebody was doing survives a reload and a turned phone, and is gone when the tab is closed (`sessionStorage`)
- nothing somebody made is erased by a press or a link: starting over, another meeting and a link opened in the same tab put it away, and the tool offers it back (undo, in ink field). so nothing asks whether you are sure. the second half of a double tap never lands on what took its place
- the meeting price tag never guesses an amount: what it cannot read stays in the field with a word beside it, and nothing starts on it
- the meeting price tag gives the figures in its essay, and `src/meeting-price.test.ts` reads both. change one and the other has to follow
- an ink drawing is a seed, four settings and where the brush was, painted again on a clock of its own. nothing that paints may read the time or `Math.random`, or the same link paints something else
- after changing how a tool looks, take its pictures again: `npx astro dev --port 4410`, then `node scripts/lab/capture.mjs`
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
