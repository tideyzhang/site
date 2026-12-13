import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const poemLineSchema = z.object({
  text: z.string(),
  noteTerms: z.array(z.string()).optional(),
  questionTerms: z.array(z.string()).optional(),
  note: z.object({
    label: z.string().optional(),
    text: z.string(),
  }).optional(),
  question: z.object({
    label: z.string().optional(),
    text: z.string(),
  }).optional(),
});

const poems = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/poems' }),
  schema: z.object({
    issue: z.string(),
    date: z.string(),
    title: z.string(),
    subtitle: z.string().optional(),
    author: z.string(),
    translator: z.string().optional(),
    period: z.string().optional(),
    source: z.string().optional(),
    category: z.enum(['古诗词', '中国现当代诗', '外国译诗', '先秦古文', '经典共读']).default('中国现当代诗'),
    isProse: z.boolean().default(false),
    tags: z.array(z.string()).default([]),
    introBlocks: z.array(z.object({
      heading: z.string(),
      paragraphs: z.array(z.string()),
    })).optional(),
    stanzaHeadings: z.array(z.string()).optional(),
    globalQuestions: z.array(z.object({
      label: z.string().optional(),
      text: z.string(),
    })).optional(),
    stanzas: z.array(z.array(poemLineSchema)),
    bilingual: z.object({
      title: z.string().optional(),
      author: z.string().optional(),
      note: z.string().optional(),
      pairs: z.array(z.array(z.object({
        en: z.string(),
        zh: z.string(),
      }))),
    }).optional(),
    altTranslation: z.object({
      label: z.string(),
      translator: z.string(),
      note: z.string().optional(),
      stanzas: z.array(z.array(z.string())),
    }).optional(),
    relatedNote: z.string().optional(),
  }),
});

const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: z.object({
    title: z.string(),
    date: z.string(),
    summary: z.string().optional(),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
  }),
});

const media = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/media' }),
  schema: z.object({
    title: z.string(),
    category: z.enum(['电影', '纪录片', '书', '课程', '剧集']),
    date: z.string(),
    creator: z.string().optional(),
    rating: z.number().min(1).max(5).default(5),
    comment: z.string(),
  }),
});

const projects = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    status: z.string().default('持续维护'),
    summary: z.string(),
    tags: z.array(z.string()).default([]),
    link: z.string().optional(),
    order: z.number().default(10),
  }),
});

export const collections = { poems, posts, media, projects };
