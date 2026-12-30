import React from 'react';

/** Renders bold **segments** safely as React nodes without raw HTML injection. */
function renderInlineBold(text: string, accentClass: string): React.ReactNode[] {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return segments.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className={`font-black ${accentClass}`}>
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
  const accentClass = isDarkMode ? 'text-[#38BDF8]' : 'text-[#1D4ED8]';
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
              ? 'bg-[#1D4ED8]/20 border-[#38BDF8]/45 text-[#E0F2FE]'
              : 'bg-blue-50 border-blue-400/60 text-blue-950'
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
        <h4 key={`h-${idx}`} className={`${compact ? 'text-xs' : 'text-sm'} font-black mt-2 mb-0.5 ${accentClass}`}>
          {renderInlineBold(content, accentClass)}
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
              isDarkMode ? 'bg-[#38BDF8]' : 'bg-[#1D4ED8]'
            }`}
          />
          <span className="min-w-0 break-words">{renderInlineBold(content, accentClass)}</span>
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
                ? 'bg-[#1D4ED8]/25 text-[#93C5FD] border border-[#38BDF8]/35'
                : 'bg-blue-100 text-[#1D4ED8] border border-blue-300'
            }`}
          >
            {numMatch[1].replace(/[).\-]/g, '')}
          </span>
          <span className="min-w-0 break-words">{renderInlineBold(numMatch[2], accentClass)}</span>
        </div>
      );
      return;
    }

    blocks.push(
      <p key={`p-${idx}`} className={`${bodySize} break-words`}>
        {renderInlineBold(line, accentClass)}
      </p>
    );
  });

  return <div className="space-y-1">{blocks}</div>;
};
