import React from 'react';

/** Renders bold **segments** safely as React nodes without raw HTML injection. */
function renderInlineBold(text: string, goldClass: string): React.ReactNode[] {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return segments.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className={`font-black ${goldClass}`}>
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const SafeRaadAiText: React.FC<{
  text: string;
  isDarkMode: boolean;
  compact?: boolean;
}> = ({ text, isDarkMode, compact = false }) => {
  const lines = String(text || '').split('\n');
  const goldClass = isDarkMode ? 'text-[#E8C864]' : 'text-[#8A6510]';
  const bodySize = compact ? 'text-xs leading-relaxed' : 'text-[13px] sm:text-sm leading-7';
  const blocks: React.ReactNode[] = [];

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      blocks.push(<div key={`sp-${idx}`} className={compact ? 'h-1' : 'h-1.5'} />);
      return;
    }

    if (
      /^\*?\*?الإجابة النهائية\s*:/.test(line) ||
      /^\*?\*?الجواب النهائي\s*:/.test(line) ||
      /^\*?\*?الناتج النهائي\s*:/.test(line)
    ) {
      const cleaned = line.replace(/\*\*/g, '');
      blocks.push(
        <div
          key={`ans-${idx}`}
          className={`my-1.5 rounded-xl border px-3 py-2 font-black ${compact ? 'text-xs' : 'text-sm'} ${
            isDarkMode
              ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#F7E08E]'
              : 'bg-amber-50 border-[#9A7418]/45 text-[#6F5008]'
          }`}
        >
          {cleaned}
        </div>
      );
      return;
    }

    if (line.startsWith('### ') || line.startsWith('## ') || line.startsWith('# ')) {
      const content = line.replace(/^#{1,3}\s+/, '');
      blocks.push(
        <h4 key={`h-${idx}`} className={`${compact ? 'text-xs' : 'text-sm'} font-black mt-2 mb-0.5 ${goldClass}`}>
          {renderInlineBold(content, goldClass)}
        </h4>
      );
      return;
    }

    if (/^[-*•]\s+/.test(line)) {
      const content = line.replace(/^[-*•]\s+/, '');
      blocks.push(
        <div key={`ul-${idx}`} className={`flex items-start gap-2 ${bodySize}`}>
          <span
            className={`mt-2 w-1.5 h-1.5 rounded-full shrink-0 ${
              isDarkMode ? 'bg-[#D4AF37]' : 'bg-[#9A7418]'
            }`}
          />
          <span className="min-w-0 break-words">{renderInlineBold(content, goldClass)}</span>
        </div>
      );
      return;
    }

    const numMatch = /^(\d+[).\-])\s+(.+)$/.exec(line);
    if (numMatch) {
      blocks.push(
        <div key={`ol-${idx}`} className={`flex items-start gap-2 ${bodySize}`}>
          <span
            className={`min-w-[1.35rem] h-[1.35rem] rounded-md text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5 tabular-nums ${
              isDarkMode
                ? 'bg-[#D4AF37]/15 text-[#E8C864] border border-[#D4AF37]/35'
                : 'bg-amber-100 text-[#8A6510] border border-amber-300'
            }`}
          >
            {numMatch[1].replace(/[).\-]/g, '')}
          </span>
          <span className="min-w-0 break-words">{renderInlineBold(numMatch[2], goldClass)}</span>
        </div>
      );
      return;
    }

    blocks.push(
      <p key={`p-${idx}`} className={`${bodySize} break-words`}>
        {renderInlineBold(line, goldClass)}
      </p>
    );
  });

  return <div className="space-y-1">{blocks}</div>;
};
