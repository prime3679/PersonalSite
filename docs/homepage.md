# homepage

Read this before changing `/`, `src/components/Park.astro` or `src/park/`. Moved unchanged from `CLAUDE.md`.

The homepage is one line, one lawn, then the record:
- no site header, wordmark, or site footer on `/`
- the lede names the work (enterprise AI adoption) and asks what people still use six months after launch. from 59rem, currently/past sits below the lede with the featured essay alongside. on smaller screens show a drawing invitation above the lawn and currently/past below the lawn, and lead the writing list with the featured essay. writing and lab link to their indexes and sit side by side from 40rem
- the lawn answers the question: the planned way goes around, people cut across, and over 26 weeks the grass wears into a path. the path is computed, never drawn. do not hard-code where it goes (`src/park/sim.test.ts` holds this)
- a visitor can draw a path and see who still uses it at six months, or pave where people walked. the paving is the page showing through the grass, never a texture. every figure on the line under the lawn is measured from the simulation on screen (`share()` in `sim.ts`), and `a simulation` stays beside it (`src/park/path.test.ts` holds this)
- `copy link` writes the line and planted trees in thousandths of the lawn and the park dimensions in millimetres (`#path=…&trees=…&park=…`, `parkLink()` and `readPark()` in `path.ts`). the result stays the same across screens. older links use a common layout. the address keeps up with edits. nothing is stored and analytics leave the hash out (`data-exclude-hash`)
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
- it renders through `Base` with `chrome={false}`. use `src/data/career.ts` for the record
