import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const optStr = z.string().nullable().optional();
const optStrArr = z
  .array(z.string().nullable().optional())
  .nullable()
  .optional()
  .transform((arr) => (arr ?? []).map((s) => (s ?? '').trim()).filter(Boolean));

const noteOrQuestionSchema = z
  .object({
    label: optStr,
    text: optStr,
  })
  .nullable()
  .optional();

const poemLineSchema = z.object({
  text: z.string(),
  highlights: optStrArr,
  noteTerms: optStrArr,
  questionTerms: optStrArr,
  note: noteOrQuestionSchema,
  question: noteOrQuestionSchema,
});

const stanzaObjectSchema = z.object({
  heading: optStr,
  lines: z.array(poemLineSchema),
});

const poems = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/poems' }),
  schema: z.object({
    issue: z.string(),
    date: z.string(),
    title: z.string(),
    subtitle: optStr,
    author: z.string(),
    translator: optStr,
    period: optStr,
    source: optStr,
    category: z.enum(['古诗词', '中国现当代诗', '外国译诗', '先秦古文', '经典共读']).default('中国现当代诗'),
    isProse: z.boolean().nullable().optional().transform((v) => Boolean(v)),
    tags: optStrArr,
    introBlocks: z
      .array(
        z.object({
          heading: optStr,
          paragraphs: optStrArr,
        }),
      )
      .nullable()
      .optional(),
    stanzaHeadings: optStrArr,
    stanzas: z.array(z.union([stanzaObjectSchema, z.array(poemLineSchema)])),
    globalQuestions: z
      .array(
        z.object({
          label: optStr,
          text: optStr,
        }),
      )
      .nullable()
      .optional(),
    bilingual: z
      .object({
        title: optStr,
        author: optStr,
        note: optStr,
        pairs: z.array(
          z.array(
            z.object({
              en: z.string(),
              zh: z.string(),
            }),
          ),
        ),
      })
      .nullable()
      .optional(),
    altTranslation: z
      .object({
        label: z.string(),
        translator: z.string(),
        note: optStr,
        stanzas: z.array(z.array(z.string())),
      })
      .nullable()
      .optional(),
    media: z
      .object({
        label: optStr,
        title: optStr,
        caption: optStr,
        embedUrl: optStr,
        links: z
          .array(
            z.object({
              label: z.string(),
              url: z.string(),
            }),
          )
          .nullable()
          .optional(),
      })
      .nullable()
      .optional(),
    relatedNote: optStr,
  }),
});

const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: z.object({
    title: z.string(),
    date: z.string(),
    summary: optStr,
    tags: optStrArr,
    draft: z.boolean().nullable().optional().transform((v) => Boolean(v)),
  }),
});

const media = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/media' }),
  schema: z.object({
    title: z.string(),
    category: z.enum(['电影', '纪录片', '书', '课程', '剧集']),
    date: z.string(),
    creator: optStr,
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
    tags: optStrArr,
    link: optStr,
    order: z.number().default(10),
  }),
});

const labs = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/labs' }),
  schema: z.object({
    issue: z.string(),
    date: z.string(),
    title: z.string(),
    module: z.string(),
    summary: z.string(),
    tags: optStrArr,
    path: z.string(),
    highlights: optStrArr,
    order: z.number().default(10),
  }),
});

export const collections = { poems, posts, media, projects, labs };
