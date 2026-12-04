import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

/** Guides live in src/content/guides/<lang>/<slug>.md, so entry ids are "<lang>/<slug>". */
const guides = defineCollection({
  loader: glob({ pattern: '*/*.md', base: './src/content/guides' }),
  schema: z.object({
    title: z.string().min(10).max(110),
    description: z.string().min(50).max(200),
    dek: z.string().min(20),
  }),
});

export const collections = { guides };
