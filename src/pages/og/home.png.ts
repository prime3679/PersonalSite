import type { APIRoute } from 'astro';
import { generateHomeOgImage, pngResponse } from '../../lib/og-image';

export const GET: APIRoute = async () => {
  const png = await generateHomeOgImage(
    ['Six months after launch,', 'what do people still use?'],
    'Adrian Lumley, product director in New York City',
  );

  return pngResponse(png);
};
