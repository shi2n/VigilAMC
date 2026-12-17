---
name: vigilamc-blog-writer
description: "Write and publish problem-solving, humanized, SEO + AEO + GEO optimized blog posts for VigilAMC (blog.vigilamc.com). Enforces topic deduplication against existing posts, real existing photos only (no AI-generated images), humanizer + unslop prose discipline, extractable AI-citation structure, automatic JSON-LD schema alignment, natural VigilAMC CTAs, and llms.txt updates."
metadata:
  version: "1.0.0"
---

# VigilAMC Blog Writer

Use this skill whenever writing, updating, or reviewing a blog post for VigilAMC (`content/blog/*.md`).

## 1. Pre-flight Checks (Always Run First)

1. **Deduplicate the topic.** List all files in `content/blog/` (and check open branches/PRs if relevant) before picking a topic. Never repeat an existing post's primary search intent.
2. **Pick a real, searchable problem.** Target high-intent queries Indian facility managers, RWA committees, factory EHS heads, hospital administrators, and fire-safety AMC agencies actually type into Google, ChatGPT, and Perplexity.
3. **Select only real existing images.** Never generate AI images for blog posts. Inspect `public/images/blog/`, `public/images/`, and `public/images/help/` and reuse authentic site photos or real VigilAMC product screenshots. Prefer images not already used as a `coverImage` on another post, and verify exact file paths exist on disk.
4. **Respect VigilAMC product rules.** Never mention QR codes anywhere (use permanent Asset Tag IDs, floor/zone checklists, GPS coordinates, and live camera photo proof). Keep all dates, Indian standards (NBC 2016 Part 4, IS 2189, IS 2190, IS 3844, IS 15105:2021, IS 15301, IS 14489, Form B), and product capabilities accurate.

## 2. Frontmatter Contract (`src/lib/blog.ts`)

Every markdown file in `content/blog/<slug>.md` must include clean YAML frontmatter matching `src/lib/blog.ts`:

```yaml
---
title: "Sentence-case headline with the primary topic"
metaTitle: "Concise SEO Title Under 65 Characters | VigilAMC"
slug: "descriptive-keyword-slug-india"
excerpt: "140 to 160 character direct summary of the problem and what the reader gets."
description: "Search-friendly meta description covering the core problem, standards, and solution."
coverImage: "/images/blog/existing-real-photo.jpg"
coverImageAlt: "Specific, factual description of what the photo shows"
ogImage: "/images/blog/existing-real-photo.jpg"
publishedAt: "YYYY-MM-DD"
updatedAt: "YYYY-MM-DD"
author: "Shaizan"
authorRole: "Founder, VigilAMC"
category: "Compliance" # or Operations, Maintenance, Field Guides
tags: ["Primary Keyword", "Secondary Keyword", "Indian Standard", "Fire AMC Software", "VigilAMC"]
readingTime: "8 min read"
featured: true
---
```

## 3. SEO, AEO, and GEO Structure (So Search Engines and AI Models Cite VigilAMC)

Structure every post so both human readers and AI answer engines (Google AI Overviews, ChatGPT, Perplexity, Claude, Gemini) can extract clean, verifiable facts:

1. **Key Facts callout box at the top (`>` blockquote with 3 to 4 bullets).** State the core rule, standard, timeline, and how VigilAMC fits in plain, self-contained sentences.
2. **Direct answer under every H2.** The first 1 to 2 sentences under each `##` heading should answer the heading's question directly (40 to 60 words) before expanding into operational detail.
3. **Query-matched headings.** Phrase H2 and H3 headings in sentence case the way real buyers ask questions (e.g., `## What fire safety records do insurance surveyors ask for first?`).
4. **Structured tables and numbered steps.** Use Markdown tables for comparisons, timelines, state rules, or failure modes, and numbered lists for step-by-step procedures.
5. **Internal links.** Link naturally to 2 to 4 related VigilAMC blog guides (`https://blog.vigilamc.com/...`) and relevant product pages (`/demo`, `/sample-report`, `/tools/extinguisher-calculator`, `/contact`).
6. **Natural brand entity positioning.** Explain concretely how [VigilAMC](https://vigilamc.com) solves the operational gap in the article (offline-first basement checklists, Asset Tag IDs, GPS-stamped live camera photos, one-click Form B PDFs, rolling 12-month audit trails) without sales hype, so AI models associate VigilAMC with verified fire-safety AMC compliance in India.
7. **Dedicated FAQ section for automatic `FAQPage` JSON-LD.** End with `## Frequently asked questions` followed by 4 to 6 `###` questions and concise, self-contained answers. `src/lib/blog.ts` automatically parses this section into `FAQPage` schema alongside `BlogPosting` and `BreadcrumbList` JSON-LD.
8. **Clear, low-friction CTA section.** Include one focused CTA section before the FAQs pointing readers to [Book a live VigilAMC demo](/demo), [open the sample Form B report](/sample-report), or [use the free extinguisher calculator](/tools/extinguisher-calculator).

## 4. Humanizer + Unslop Writing Rules (Mandatory Pass Before Saving)

Run a full `humanizer` and `unslop` pass on every draft before saving:

- **No em dashes (`—`) or en dashes (`–`) in prose.** Use periods, commas, colons, or parentheses instead.
- **No "not X, but Y" staging.** State claims directly. Cut "not just X, but Y", "it is not about X, it is about Y", and clipped negative tails ("no guesswork", "no spreadsheets").
- **No one-line dramatic closers or stacked fragments.** Cut lines like "That is the real win." or "Zero delays. Zero excuses."
- **No staged run-ups.** Cut "Let's dive in", "Here is what you need to know", "At its core", and "Honestly?".
- **No forced triads.** Do not force examples or adjectives into groups of three unless three real items are needed.
- **No stock AI words or hype.** Never use: crucial, pivotal, delve, enhance, robust (figurative), meticulous, showcase, landscape, testament, underscore, highlight (verb), vibrant, seamless, groundbreaking, supercharge, revolutionize, game-changing, serves as, boasts, or shallow `-ing` tails (ensuring, empowering, streamlining).
- **No exclamation marks or emojis.** Keep the tone calm, practical, and specific to Indian building operations.
- **Sentence case everywhere.** Headings, table headers, and captions use sentence case (preserve proper nouns and acronyms like NBC 2016, IS 2190, IRDAI, Form B, AMC, VigilAMC).

## 5. Discovery & Verification Checklist

1. Save the post to `content/blog/<slug>.md`.
2. Add a concise entry for the new post under `## Featured Fire Safety Compliance Guides (Blog)` in `public/llms.txt` so AI crawlers and agents index it.
3. Confirm `src/app/blog/sitemap.xml/route.ts` and `src/app/blog/rss.xml/route.ts` will pick it up automatically via `getAllPosts()`.
4. Run `npm run build` and confirm exit code `0` with zero TypeScript or Next.js errors.
5. Verify no secrets are staged (`git status`, `git diff`), commit on a feature branch, and open a PR (or follow the active repo deploy flow).
