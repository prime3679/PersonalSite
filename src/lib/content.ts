import { getCollection } from 'astro:content';

/**
 * Canonical content queries. Pages, RSS, and OG endpoints all read the
 * collections through these so "published" and ordering mean the same thing
 * everywhere.
 */

/** Blog posts with `published: false` filtered out, newest first. */
export async function getPublishedPosts() {
  // blogSchema defaults `published` to true, so this is a plain boolean read.
  return (await getCollection('blog'))
    .filter((post) => post.data.published)
    .sort((a, b) => {
      const dateOrder = b.data.date.valueOf() - a.data.date.valueOf();
      if (dateOrder !== 0) return dateOrder;
      return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
    });
}

export const postGuidPath = (slug: string) => `/writing/${slug}`;

export const postHref = (slug: string) => `${postGuidPath(slug)}/`;

/** Generated OG-card routes (must mirror the endpoints under src/pages/og/). */
export const postOgPath = (slug: string) => `/og/${slug}.png`;
