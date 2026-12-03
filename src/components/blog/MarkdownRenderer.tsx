import React from 'react';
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
          className="text-[#C2410C] font-semibold underline decoration-[#FED7AA] underline-offset-4 hover:decoration-[#C2410C] transition-colors"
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
        <em key={`i-${keyIdx++}`} className="italic">
          {match[5]}
        </em>
      );
    } else if (match[6]) {
      nodes.push(
        <code
          key={`c-${keyIdx++}`}
          className="px-1.5 py-0.5 rounded-md bg-[#FFF4EC] border border-[#FED7AA]/70 text-[#9A3412] font-mono text-[0.875em]"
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
    <div className="space-y-6 text-[#44403C] text-base sm:text-[17px] leading-[1.75]">
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          if (block.level === 2) {
            return (
              <h2
                key={`h2-${index}`}
                id={block.id}
                className="scroll-mt-24 pt-4 font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[#1C1917] leading-snug"
              >
                {block.text}
              </h2>
            );
          }
          return (
            <h3
              key={`h3-${index}`}
              id={block.id}
              className="scroll-mt-24 pt-2 font-display text-xl font-bold text-[#1C1917] leading-snug"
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
            <ul
              key={`ul-${index}`}
              className="space-y-2.5 pl-5 list-disc marker:text-[#EA580C]"
            >
              {block.items.map((item, idx) => (
                <li key={idx} className="pl-1">
                  {renderInline(item)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol
              key={`ol-${index}`}
              className="space-y-2.5 pl-5 list-decimal marker:text-[#C2410C] marker:font-bold"
            >
              {block.items.map((item, idx) => (
                <li key={idx} className="pl-1">
                  {renderInline(item)}
                </li>
              ))}
            </ol>
          );
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={`bq-${index}`}
              className="rounded-2xl bg-[#FFF8F2] border-l-4 border-[#EA580C] px-5 py-4 text-[#1C1917] text-base leading-relaxed shadow-sm space-y-2.5"
            >
              {block.text && <p>{renderInline(block.text)}</p>}
              {block.items && block.items.length > 0 && (
                <ul className="space-y-2 pl-5 list-disc marker:text-[#EA580C] text-[#44403C]">
                  {block.items.map((item, idx) => (
                    <li key={idx} className="pl-1">
                      {renderInline(item)}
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
              className="overflow-x-auto rounded-2xl border border-[#FED7AA]/80 bg-white shadow-sm"
            >
              <table className="min-w-full text-left text-sm border-collapse">
                <thead className="bg-[#FFF8F2] border-b border-[#FED7AA]/80">
                  <tr>
                    {block.headers.map((header, hIdx) => (
                      <th
                        key={hIdx}
                        scope="col"
                        className="px-4 py-3 font-display font-bold text-[#1C1917] whitespace-nowrap"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#FED7AA]/40">
                  {block.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="hover:bg-[#FFF8F2]/60 transition-colors"
                    >
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`px-4 py-3 ${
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
          return (
            <figure
              key={`img-${index}`}
              className="my-8 overflow-hidden rounded-2xl border border-[#FED7AA]/80 bg-[#FFF8F2]/60 shadow-[0_18px_40px_-24px_rgba(28,25,23,0.18)]"
            >
              <img
                src={block.src}
                alt={block.alt}
                width={1200}
                height={675}
                loading="lazy"
                decoding="async"
                className="w-full aspect-[16/9] object-cover block"
              />
              {block.caption && (
                <figcaption className="px-4 py-3 text-xs sm:text-sm text-[#57534E] leading-relaxed border-t border-[#FED7AA]/50 bg-[#FFF8F2]/85">
                  {block.caption}
                </figcaption>
              )}
            </figure>
          );
        }

        if (block.type === 'hr') {
          return (
            <hr
              key={`hr-${index}`}
              className="border-t border-[#FED7AA]/70 my-2"
            />
          );
        }

        return null;
      })}
    </div>
  );
}
