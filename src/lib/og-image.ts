import satori from 'satori';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

// The cards are built from the site's own parts: its two typefaces, its paper,
// and stills from the park (scripts/park/stills.mjs). Everything is read from
// source at build time, so cwd-relative paths are reliable; import.meta.url
// would point into dist/, where these files are not copied. Satori needs
// TTF/OTF/WOFF, not the WOFF2 the browser uses.
const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file));

const PAPER = '#e6e8e1';
const INK = '#1a211c';
const WIDTH = 1200;
const HEIGHT = 630;

type Node = { type: string; props: Record<string, unknown> };
const box = (style: Record<string, unknown>, children: string | Node[]): Node => ({
  type: 'div',
  props: { style: { display: 'flex', ...style }, children },
});

async function text(root: Node): Promise<Buffer> {
  const svg = await satori(root as unknown as Parameters<typeof satori>[0], {
    width: WIDTH,
    height: HEIGHT,
    fonts: [
      { name: 'Literata', data: read('src/lib/fonts/literata-latin-400-normal.woff'), weight: 400, style: 'normal' },
      { name: 'Schibsted Grotesk', data: read('src/lib/fonts/schibsted-grotesk-latin-400-normal.woff'), weight: 400, style: 'normal' },
    ],
  });
  return sharp(Buffer.from(svg)).png().toBuffer();
}

const card = () => sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: PAPER } });

/** The homepage: its question over the park, six months in. */
export async function generateHomeOgImage(lines: string[], subtitle: string): Promise<Buffer> {
  const park = await sharp(read('public/park/still.avif')).resize(WIDTH + 40).extract({ left: 20, top: 40, width: WIDTH, height: 440 }).toBuffer();
  const words = await text(
    box({ width: '100%', height: '100%', flexDirection: 'column', padding: '40px 56px', fontFamily: 'Schibsted Grotesk', color: INK }, [
      ...lines.map((line) => box({ fontSize: '54px', letterSpacing: '-0.02em', lineHeight: 1.14 }, line)),
      box({ fontSize: '27px', lineHeight: 1.4, marginTop: '8px' }, subtitle),
    ]),
  );
  return card()
    .composite([{ input: park, left: 0, top: HEIGHT - 440 }, { input: words, left: 0, top: 0 }])
    .png()
    .toBuffer();
}

/** An essay: its title in the reading face, with one of the trees beside it. */
export async function generateOgImage(title: string, subtitle: string, kicker = 'adrianlumley.co'): Promise<Buffer> {
  const tree = await sharp(read('public/park/maple.avif')).resize(700).extract({ left: 0, top: 0, width: 420, height: HEIGHT }).toBuffer();
  const words = await text(
    box({ width: '100%', height: '100%', flexDirection: 'column', justifyContent: 'space-between', padding: '56px', fontFamily: 'Schibsted Grotesk', fontSize: '25px', color: INK }, [
      box({}, kicker),
      box({ flexDirection: 'column', width: '760px' }, [
        box({ fontFamily: 'Literata', fontSize: title.length > 40 ? '58px' : '70px', letterSpacing: '-0.02em', lineHeight: 1.1 }, title),
        box({ lineHeight: 1.45, marginTop: '24px', width: '680px' }, subtitle),
      ]),
      box({}, 'adrianlumley.co'),
    ]),
  );
  return card()
    .composite([{ input: tree, left: WIDTH - 400, top: 0 }, { input: words, left: 0, top: 0 }])
    .png()
    .toBuffer();
}

/** The response shape shared by every OG endpoint under src/pages/og/. */
export function pngResponse(png: Buffer): Response {
  // Re-wrap as a plain Uint8Array: Node's Buffer isn't a DOM BodyInit type.
  return new Response(new Uint8Array(png), {
    headers: { 'Content-Type': 'image/png' },
  });
}
