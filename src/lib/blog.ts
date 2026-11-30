import fs from 'fs';
import path from 'path';
import { calendarDayDiff, parseCalendarDate } from '@/lib/dates';

export interface BlogHeading {
  level: 2 | 3;
  text: string;
  id: string;
}

export interface BlogFaqItem {
  question: string;
  answer: string;
}

export type MarkdownBlock =
  | { type: 'heading'; level: 2 | 3; text: string; id: string }
  | { type: 'paragraph'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'blockquote'; text: string; items?: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'image'; src: string; alt: string; caption?: string }
  | { type: 'hr' };

export interface BlogPostMeta {
  slug: string;
  title: string;
  metaTitle?: string;
  excerpt: string;
  coverImage?: string;
  coverImageAlt?: string;
  ogImage?: string;
  publishedAt: string;
  updatedAt?: string;
  author: string;
  authorRole: string;
  category: string;
  tags: string[];
  readingTime: string;
  featured: boolean;
}

export interface BlogPost extends BlogPostMeta {
  content: string;
  blocks: MarkdownBlock[];
  headings: BlogHeading[];
  faqs: BlogFaqItem[];
}

const BLOG_CONTENT_DIR = path.join(process.cwd(), 'content', 'blog');

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseTagList(raw: string): string[] {
  const trimmed = raw.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed
      .slice(1, -1)
      .split(',')
      .map((item) => unquote(item))
      .filter(Boolean);
  }
  return trimmed
    .split(',')
    .map((item) => unquote(item))
    .filter(Boolean);
}

function parseFrontmatter(rawFile: string): {
  data: Record<string, string>;
  body: string;
} {
  const normalized = rawFile.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { data: {}, body: normalized.trim() };
  }

  const endIdx = normalized.indexOf('\n---\n', 4);
  if (endIdx === -1) {
    return { data: {}, body: normalized.trim() };
  }

  const fmBlock = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 5).trim();
  const data: Record<string, string> = {};

  for (const line of fmBlock.split('\n')) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    const val = line.slice(colonIdx + 1).trim();
    if (key) {
      data[key] = val;
    }
  }

  return { data, body };
}

function estimateReadingTime(markdownBody: string): string {
  const words = markdownBody
    .replace(/[#*`>|_-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
  const minutes = Math.max(2, Math.ceil(words / 210));
  return `${minutes} min read`;
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

export function parseMarkdownBlocks(markdown: string): {
  blocks: MarkdownBlock[];
  headings: BlogHeading[];
} {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  const headings: BlogHeading[] = [];
  const usedIds = new Map<string, number>();

  const uniqueHeadingId = (text: string): string => {
    const base = slugifyHeading(text) || 'section';
    const count = usedIds.get(base) || 0;
    usedIds.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();

    if (!line) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^-{3,}$/.test(line)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Headings (## and ###)
    const h2Match = line.match(/^##\s+(.+)$/);
    if (h2Match) {
      const text = h2Match[1].trim();
      const id = uniqueHeadingId(text);
      headings.push({ level: 2, text, id });
      blocks.push({ type: 'heading', level: 2, text, id });
      i++;
      continue;
    }

    const h3Match = line.match(/^###\s+(.+)$/);
    if (h3Match) {
      const text = h3Match[1].trim();
      const id = uniqueHeadingId(text);
      headings.push({ level: 3, text, id });
      blocks.push({ type: 'heading', level: 3, text, id });
      i++;
      continue;
    }

    // Standalone Markdown image: ![alt](src) or ![alt](src "optional caption")
    const imgMatch = line.match(
      /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]+)")?\)$/
    );
    if (imgMatch) {
      const alt = imgMatch[1].trim();
      const src = imgMatch[2].trim();
      const caption = imgMatch[3]?.trim();
      blocks.push({
        type: 'image',
        src,
        alt,
        ...(caption ? { caption } : {}),
      });
      i++;
      continue;
    }

    // Markdown table
    if (
      line.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      const headers = parseTableRow(line);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote (supports plain quotes and callout boxes with bullet items)
    if (line.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const leadLines: string[] = [];
      const bulletItems: string[] = [];
      for (const ql of quoteLines) {
        if (/^[-*]\s+/.test(ql)) {
          bulletItems.push(ql.replace(/^[-*]\s+/, '').trim());
        } else if (ql) {
          leadLines.push(ql);
        }
      }
      blocks.push({
        type: 'blockquote',
        text: leadLines.join(' ').trim(),
        ...(bulletItems.length > 0 ? { items: bulletItems } : {}),
      });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (join consecutive plain text lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^#{2,3}\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('|') &&
      !/^!\[[^\]]*\]\([^)]+\)$/.test(lines[i].trim()) &&
      !/^-{3,}$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    }
  }

  return { blocks, headings };
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractFaqsFromBlocks(blocks: MarkdownBlock[]): BlogFaqItem[] {
  const faqs: BlogFaqItem[] = [];
  let inFaqSection = false;
  let currentQuestion = '';
  let currentAnswers: string[] = [];

  const flushCurrent = () => {
    if (currentQuestion && currentAnswers.length > 0) {
      faqs.push({
        question: currentQuestion,
        answer: currentAnswers.join(' ').trim(),
      });
    }
    currentQuestion = '';
    currentAnswers = [];
  };

  for (const block of blocks) {
    if (block.type === 'heading' && block.level === 2) {
      if (inFaqSection) {
        flushCurrent();
        inFaqSection = false;
      }
      if (/^(frequently asked questions|faq|faqs)\b/i.test(block.text.trim())) {
        inFaqSection = true;
      }
      continue;
    }

    if (!inFaqSection) continue;

    if (block.type === 'hr') {
      flushCurrent();
      inFaqSection = false;
      continue;
    }

    if (block.type === 'heading' && block.level === 3) {
      flushCurrent();
      currentQuestion = stripInlineMarkdown(block.text);
      continue;
    }

    if (!currentQuestion) continue;

    if (block.type === 'paragraph') {
      const cleaned = stripInlineMarkdown(block.text);
      if (cleaned) currentAnswers.push(cleaned);
    } else if (block.type === 'ul' || block.type === 'ol') {
      const cleaned = block.items.map(stripInlineMarkdown).filter(Boolean).join(' ');
      if (cleaned) currentAnswers.push(cleaned);
    } else if (block.type === 'blockquote') {
      const parts = [block.text, ...(block.items || [])]
        .map(stripInlineMarkdown)
        .filter(Boolean);
      if (parts.length > 0) currentAnswers.push(parts.join(' '));
    }
  }

  if (inFaqSection) {
    flushCurrent();
  }

  return faqs;
}

function loadPostFromFile(filename: string): BlogPost | null {
  const fullPath = path.join(BLOG_CONTENT_DIR, filename);
  if (!fs.existsSync(fullPath)) return null;

  const raw = fs.readFileSync(fullPath, 'utf8');
  const { data, body } = parseFrontmatter(raw);
  const fallbackSlug = filename.replace(/\.mdx?$/i, '');
  const slug = unquote(data.slug || fallbackSlug);
  const title = unquote(data.title || fallbackSlug);
  const metaTitle = data.metaTitle ? unquote(data.metaTitle) : undefined;
  const excerpt = unquote(data.excerpt || '');
  const coverImage = data.coverImage ? unquote(data.coverImage) : undefined;
  const coverImageAlt = data.coverImageAlt
    ? unquote(data.coverImageAlt)
    : undefined;
  const ogImage = data.ogImage ? unquote(data.ogImage) : undefined;
  const publishedAt = unquote(data.publishedAt || '2026-11-28');
  const updatedAt = data.updatedAt ? unquote(data.updatedAt) : undefined;
  const author = unquote(data.author || 'Shaizan');
  const authorRole = unquote(data.authorRole || 'Founder, VigilAMC');
  const category = unquote(data.category || 'Compliance');
  const tags = data.tags ? parseTagList(data.tags) : [];
  const readingTime = data.readingTime
    ? unquote(data.readingTime)
    : estimateReadingTime(body);
  const featured = unquote(data.featured || 'false').toLowerCase() === 'true';

  const { blocks, headings } = parseMarkdownBlocks(body);
  const faqs = extractFaqsFromBlocks(blocks);

  return {
    slug,
    title,
    metaTitle,
    excerpt,
    coverImage,
    coverImageAlt,
    ogImage,
    publishedAt,
    updatedAt,
    author,
    authorRole,
    category,
    tags,
    readingTime,
    featured,
    content: body,
    blocks,
    headings,
    faqs,
  };
}

export function getAllPosts(): BlogPost[] {
  if (!fs.existsSync(BLOG_CONTENT_DIR)) {
    return [];
  }

  const files = fs
    .readdirSync(BLOG_CONTENT_DIR)
    .filter((file) => /\.mdx?$/i.test(file) && !file.startsWith('_'));

  const posts = files
    .map((file) => loadPostFromFile(file))
    .filter((post): post is BlogPost => post !== null);

  return posts.sort((a, b) => {
    const dateA = parseCalendarDate(a.publishedAt);
    const dateB = parseCalendarDate(b.publishedAt);
    if (!dateA && !dateB) return 0;
    if (!dateA) return 1;
    if (!dateB) return -1;
    return calendarDayDiff(dateB, dateA);
  });
}

export function getPostBySlug(slug: string): BlogPost | null {
  const cleanSlug = slug.trim().toLowerCase();
  const posts = getAllPosts();
  return posts.find((post) => post.slug.toLowerCase() === cleanSlug) || null;
}

export function getAllCategories(): string[] {
  const set = new Set<string>();
  for (const post of getAllPosts()) {
    if (post.category) set.add(post.category);
  }
  return Array.from(set);
}

export function getRelatedPosts(
  currentSlug: string,
  category: string,
  limit = 2
): BlogPost[] {
  const all = getAllPosts().filter((post) => post.slug !== currentSlug);
  const sameCategory = all.filter((post) => post.category === category);
  const others = all.filter((post) => post.category !== category);
  return [...sameCategory, ...others].slice(0, limit);
}
