import React from 'react';
import { CheckCircle2, Flame, Hash } from 'lucide-react';
import type { MarkdownBlock } from '@/lib/blog';

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: [label](url), **bold**, *italic*, or `code`
  const tokenRegex =
    /(\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/(?!\/)[^\s)]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    if (match[2] && match[3]) {
      const href = match[3];
      const isExternal = href.startsWith('http');
      nodes.push(
        <a
          key={`link-${keyIdx++}`}
          href={href}
          target={isExternal ? '_blank' : undefined}
          rel={isExternal ? 'noopener noreferrer' : undefined}
          className="text-[#C2410C] font-semibold underline decoration-[#FDBA74] decoration-[1.5px] underline-offset-4 hover:text-[#9A3412] hover:decoration-[#C2410C] transition-colors"
        >
          {match[2]}
        </a>
      );
    } else if (match[4]) {
      nodes.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold text-[#1C1917]">
          {match[4]}
        </strong>
      );
    } else if (match[5]) {
      nodes.push(
        <em key={`i-${keyIdx++}`} className="italic text-[#292524]">
          {match[5]}
        </em>
      );
    } else if (match[6]) {
      nodes.push(
        <code
          key={`c-${keyIdx++}`}
          className="px-1.5 py-0.5 rounded-md bg-[#FFF4EC] border border-[#FED7AA]/80 text-[#9A3412] font-mono text-[0.86em]"
        >
          {match[6]}
        </code>
      );
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function MarkdownRenderer({ blocks }: { blocks: MarkdownBlock[] }) {
  return (
    <div className="max-w-[760px] space-y-7 text-[#37332F] text-[18px] sm:text-[19px] leading-[1.8]">
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          if (block.level === 2) {
            return (
              <h2
                key={`h2-${index}`}
                id={block.id}
                className="group scroll-mt-28 pt-7 first:pt-2 font-display text-2xl sm:text-[29px] font-bold tracking-[-0.02em] text-[#1C1917] leading-[1.24]"
              >
                <a
                  href={`#${block.id}`}
                  className="inline-flex items-baseline gap-2 hover:text-[#C2410C] transition-colors"
                >
                  <span>{block.text}</span>
                  <Hash
                    className="w-4 h-4 text-[#EA580C]/0 group-hover:text-[#EA580C]/70 transition-colors shrink-0 self-center"
                    aria-hidden="true"
                  />
                </a>
              </h2>
            );
          }
          return (
            <h3
              key={`h3-${index}`}
              id={block.id}
              className="scroll-mt-28 pt-3 font-display text-[20px] sm:text-[22px] font-bold tracking-[-0.015em] text-[#1C1917] leading-[1.32]"
            >
              {block.text}
            </h3>
          );
        }

        if (block.type === 'paragraph') {
          return (
            <p key={`p-${index}`} className="text-pretty">
              {renderInline(block.text)}
            </p>
          );
        }

        if (block.type === 'ul') {
          return (
            <ul key={`ul-${index}`} className="space-y-3 pl-1">
              {block.items.map((item, idx) => (
                <li key={idx} className="flex items-start gap-3">
                  <span
                    className="mt-[11px] w-2 h-2 rounded-full bg-gradient-to-br from-[#EA580C] to-[#C2410C] ring-4 ring-[#FFF0E5] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="flex-1 text-pretty">{renderInline(item)}</span>
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol key={`ol-${index}`} className="space-y-3.5 pl-0">
              {block.items.map((item, idx) => (
                <li key={idx} className="flex items-start gap-3.5">
                  <span
                    className="mt-[3px] w-7 h-7 rounded-full bg-[#FFF4EC] border border-[#FED7AA] text-[#C2410C] font-mono text-xs font-bold inline-flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)]"
                    aria-hidden="true"
                  >
                    {idx + 1}
                  </span>
                  <span className="flex-1 text-pretty">{renderInline(item)}</span>
                </li>
              ))}
            </ol>
          );
        }

        if (block.type === 'blockquote') {
          const isCalloutWithList = Boolean(block.items && block.items.length > 0);
          return (
            <blockquote
              key={`bq-${index}`}
              className="blog-callout-glass my-8 p-6 sm:p-7 text-[#1C1917] text-[16.5px] sm:text-[17.5px] leading-[1.7] space-y-4"
            >
              <div
                className="absolute inset-y-4 left-0 w-1 rounded-r-full bg-gradient-to-b from-[#EA580C] via-[#C2410C] to-[#FF8C42]"
                aria-hidden="true"
              />
              {block.text && (
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 w-7 h-7 rounded-xl bg-white/90 border border-[#FED7AA] inline-flex items-center justify-center text-[#EA580C] shrink-0 shadow-sm">
                    <Flame className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <p className="font-medium text-[#1C1917] flex-1">
                    {renderInline(block.text)}
                  </p>
                </div>
              )}
              {isCalloutWithList && block.items && (
                <ul className="space-y-2.5 pl-1 text-[#37332F]">
                  {block.items.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <CheckCircle2
                        className="w-4 h-4 text-[#EA580C] mt-[5px] shrink-0"
                        aria-hidden="true"
                      />
                      <span className="flex-1 text-pretty">{renderInline(item)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </blockquote>
          );
        }

        if (block.type === 'table') {
          return (
            <div
              key={`tbl-${index}`}
              data-scroll-x="true"
              className="my-8 overflow-x-auto rounded-[20px] border border-[#FED7AA]/85 bg-white/90 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.98),0_16px_36px_-22px_rgba(28,25,23,0.14)]"
            >
              <table className="min-w-full text-left text-[15px] leading-relaxed border-collapse">
                <thead className="bg-gradient-to-b from-[#FFF8F2] to-[#FFF2E6] border-b border-[#FED7AA]/85">
                  <tr>
                    {block.headers.map((header, hIdx) => (
                      <th
                        key={hIdx}
                        scope="col"
                        className="px-4 sm:px-5 py-3.5 font-display text-xs sm:text-[13px] font-bold text-[#1C1917] whitespace-nowrap"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#FED7AA]/45">
                  {block.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="hover:bg-[#FFF8F2]/70 transition-colors"
                    >
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`px-4 sm:px-5 py-3.5 align-top ${
                            cIdx === 0
                              ? 'font-semibold text-[#1C1917]'
                              : 'text-[#44403C]'
                          }`}
                        >
                          {renderInline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === 'image') {
          const isProductScreenshot =
            block.src.includes('/help/') || block.src.endsWith('.png');
          return (
            <figure
              key={`img-${index}`}
              className="my-9 overflow-hidden rounded-[22px] border border-[#FED7AA]/80 bg-gradient-to-b from-white to-[#FFF8F2] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.98),0_20px_44px_-24px_rgba(28,25,23,0.18)]"
            >
              <div className="overflow-hidden rounded-[16px] bg-[#FFF8F2]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={block.src}
                  alt={block.alt}
                  width={1200}
                  height={675}
                  loading="lazy"
                  decoding="async"
                  className={
                    isProductScreenshot
                      ? 'w-full h-auto object-contain block'
                      : 'w-full aspect-[16/9] object-cover block'
                  }
                />
              </div>
              {block.caption && (
                <figcaption className="px-3 pt-3 pb-1.5 text-xs sm:text-[13.5px] text-[#57534E] leading-relaxed">
                  {block.caption}
                </figcaption>
              )}
            </figure>
          );
        }

        if (block.type === 'hr') {
          return (
            <div key={`hr-${index}`} className="py-3" aria-hidden="true">
              <div className="h-px w-full bg-gradient-to-r from-transparent via-[#FED7AA] to-transparent" />
            </div>
          );
        }

        return null;
      })}
    </div>
  );
}
