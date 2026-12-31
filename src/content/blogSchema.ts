import { z } from 'zod';
import { curl } from '../lib/curl';

/** words a reader sees */
const words = z.string().transform(curl);

export const blogSchema = z.object({
  title: words,
  /** Optional shorter display title for dense index rows (the homepage archive). */
  shortTitle: words.optional(),
  description: words,
  date: z.coerce.date(),
  updatedDate: z.coerce.date().optional(),
  published: z.boolean().optional().default(true),
  /** a line from the essay itself, word for word: it stands in quotation marks on the homepage */
  excerpt: words.optional(),
  tags: z.array(z.string()).optional().default([]),
});
