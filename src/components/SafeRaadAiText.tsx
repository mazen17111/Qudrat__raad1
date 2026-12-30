import React from 'react';

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
};

function toSuperscript(raw: string): string {
  const chars = Array.from(raw);
  if (chars.every((c) => SUPERSCRIPT_MAP[c])) {
    return chars.map((c) => SUPERSCRIPT_MAP[c]).join('');
  }
  return `^${raw}`;
}

/** Converts simple nested \frac{a}{b} commands into readable plain math like a/b or (a ÷ b). */
function replaceLatexFractions(input: string): string {
  let out = input;
  const fracRegex = /\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g;
  for (let pass = 0; pass < 3; pass++) {
    const next = out.replace(fracRegex, (_m, num: string, den: string) => {
      const a = num.trim();
      const b = den.trim();
      if (!a || !b) return `${a}${b}`;
      if (a.length <= 4 && b.length <= 4 && !/[\s+\-×÷]/.test(a + b)) {
        return `${a}/${b}`;
      }
      return `(${a} ÷ ${b})`;
    });
    if (next === out) break;
    out = next;
  }
  return out;
}

/** Unwraps \text{...}, \mathrm{...}, \mathbf{...}, etc. repeatedly. */
function unwrapLatexTextCommands(input: string): string {
  let out = input;
  const cmdRegex =
    /\\(?:text|textbf|textit|textrm|textsf|mathrm|mathbf|mathit|mathsf|operatorname|boxed|underline)\s*\{([^{}]*)\}/g;
  for (let pass = 0; pass < 3; pass++) {
    const next = out.replace(cmdRegex, (_m, inner: string) => inner);
    if (next === out) break;
    out = next;
  }
  return out;
}

/** Converts any LaTeX / broken dollar / double-percent artifacts into crisp plain Arabic math text. */
export function cleanRaadAiMathText(raw: string): string {
  if (!raw) return '';
  let text = String(raw).replace(/\r\n/g, '\n');

  // Remove stray currency/display math delimiters while preserving inner content
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, '$1');
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, '$1');
  text = text.replace(/\\\(([\s\S]*?)\\\)/g, '$1');

  // Normalize escaped symbols before stripping remaining backslashes
  text = text
    .replace(/\\+%\s*\\+%/g, '%')
    .replace(/\\+%/g, '%')
    .replace(/\\+\$/g, '')
    .replace(/\\+_/g, '_')
    .replace(/\\+&/g, '&')
    .replace(/\\+#/g, '#');

  // Unwrap LaTeX formatting commands and fractions
  text = unwrapLatexTextCommands(text);
  text = replaceLatexFractions(text);

  // Convert roots: \sqrt[n]{x} and \sqrt{x}
  text = text.replace(/\\sqrt\s*\[([^\]]+)\]\s*\{([^{}]*)\}/g, (_m, deg: string, val: string) => {
    return `${deg.trim()}√(${val.trim()})`;
  });
  text = text.replace(/\\sqrt\s*\{([^{}]*)\}/g, (_m, val: string) => {
    const v = val.trim();
    return v.length <= 2 ? `√${v}` : `√(${v})`;
  });

  // Replace common LaTeX operators and symbols
  text = text
    .replace(/\\(?:times|cdot|ast|bullet)/g, ' × ')
    .replace(/\\div/g, ' ÷ ')
    .replace(/\\pm/g, '±')
    .replace(/\\mp/g, '∓')
    .replace(/\\(?:approx|simeq|cong)/g, ' ≈ ')
    .replace(/\\(?:neq|ne)/g, ' ≠ ')
    .replace(/\\(?:leq|le|leqslant)/g, ' ≤ ')
    .replace(/\\(?:geq|ge|geqslant)/g, ' ≥ ')
    .replace(/\\equiv/g, ' ≡ ')
    .replace(/\\(?:implies|Rightarrow|Longrightarrow)/g, ' ⇒ ')
    .replace(/\\(?:iff|Leftrightarrow|Longleftrightarrow)/g, ' ⇔ ')
    .replace(/\\(?:rightarrow|to|longrightarrow)/g, ' → ')
    .replace(/\\(?:leftarrow|longleftarrow)/g, ' ← ')
    .replace(/\\(?:degree)/g, '°')
    .replace(/\^\s*\{\s*\\circ\s*\}/g, '°')
    .replace(/\^\s*\\circ/g, '°')
    .replace(/\\circ/g, '°')
    .replace(/\\pi/g, 'π')
    .replace(/\\infty/g, '∞')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\theta/g, 'θ')
    .replace(/\\(?:quad|qquad)/g, ' ')
    .replace(/\\(?:left|right|big|Big|bigg|Bigg|displaystyle|textstyle)/g, '')
    .replace(/\\[,;:!]/g, ' ')
    .replace(/\\\\/g, '\n');

  // Remove any remaining broken LaTeX command stubs like "\text", "\frac", stray "\"
  text = text.replace(/\\(?:text|mathrm|mathbf|frac|dfrac|tfrac|sqrt|times|div|pm|left|right)\b/g, '');
  text = text.replace(/\\(?=[a-zA-Z])/g, '');
  text = text.replace(/\\/g, '');

  // Clean exponents like x^{2} or 10^3
  text = text.replace(/\^\{([0-9+\-=()n]+)\}/g, (_m, exp: string) => toSuperscript(exp));
  text = text.replace(/\^([0-9n])/g, (_m, exp: string) => toSuperscript(exp));

  // Unwrap broken inline $...$ tokens and stray $ around numbers/percents (e.g. $10$, 5$%%$, 5$%$)
  text = text.replace(/(\d)\s*\$+\s*%+\s*\$*/g, '$1%');
  text = text.replace(/\$+\s*([^$\n]+?)\s*\$+/g, '$1');
  text = text.replace(/\$\$/g, '');
  // Remove leftover single $ adjacent to digits, operators, percents, spaces, or punctuation
  text = text.replace(/\$/g, '');

  // Fix duplicate percents and stray empty braces left from broken LaTeX
  text = text.replace(/%{2,}/g, '%');
  text = text.replace(/\{\s*([^{}\n]*?)\s*\}/g, '$1');
  text = text.replace(/[{}]/g, '');

  // Tidy operator spacing cleanly per line without collapsing indentation/newlines
  text = text
    .split('\n')
    .map((line) =>
      line
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/(\d)\s+%/g, '$1%')
        .replace(/\s+([،,.؛:!؟])/g, '$1')
        .replace(/\(\s+/g, '(')
        .replace(/\s+\)/g, ')')
        .trim()
    )
    .join('\n');

  // Collapse 3+ blank lines
  text = text.replace(/\n{3,}/g, '\n\n');

  return text;
}

const ARABIC_LETTER_RE = /[\u0600-\u06FF]/;
const MATH_OP_RE = /[=×÷+\-−*/^√≤≥≠≈%]/;
// Matches pure inline math equations like "20 × 5% = 1", "20 - 1 = 19", "1/2 + 1/4 = 3/4", "x² = 16"
const INLINE_MATH_RE =
  /((?:\(\s*)?(?:\d+(?:\.\d+)?|[A-Za-zπ√])[A-Za-z0-9٠-٩.,²³⁴⁵⁶⁷⁸⁹⁰ⁿ%°/()√]*(?:\s*[=×÷+\-−*/^≤≥≠≈]\s*(?:\d+(?:\.\d+)?|[A-Za-zπ√])[A-Za-z0-9٠-٩.,²³⁴⁵⁶⁷⁸⁹⁰ⁿ%°/()√]*)+(?:\s*\))?)/g;

/** Isolates inline math expressions with LTR direction so RTL Arabic never flips equations. */
function renderTextWithBidiMath(text: string, keyPrefix: string): React.ReactNode[] {
  const parts = text.split(INLINE_MATH_RE);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (MATH_OP_RE.test(part) && !ARABIC_LETTER_RE.test(part) && /[\dA-Za-z٠-٩]/.test(part)) {
      return (
        <bdi key={`${keyPrefix}-m-${idx}`} dir="ltr" className="inline-block font-semibold tabular-nums mx-0.5">
          {part.trim()}
        </bdi>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{part}</React.Fragment>;
  });
}

/** Renders bold **segments** and bidi-safe inline math safely without raw HTML injection. */
function renderInlineContent(text: string, accentClass: string, keyPrefix: string): React.ReactNode[] {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return segments.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className={`font-black ${accentClass}`}>
          {renderTextWithBidiMath(part.slice(2, -2), `${keyPrefix}-bi-${idx}`)}
        </strong>
      );
    }
    return (
      <React.Fragment key={`${keyPrefix}-r-${idx}`}>
        {renderTextWithBidiMath(part, `${keyPrefix}-ri-${idx}`)}
      </React.Fragment>
    );
  });
}

/** Detects standalone pure-math lines (no Arabic letters, contains operators & numbers/vars). */
function isStandaloneEquationLine(line: string): boolean {
  const stripped = line.replace(/\*\*/g, '').trim();
  if (!stripped || stripped.length > 100) return false;
  if (ARABIC_LETTER_RE.test(stripped)) return false;
  return /[=×÷≤≥≠≈]/.test(stripped) && /[\dA-Za-z]/.test(stripped);
}

export const SafeRaadAiText: React.FC<{
  text: string;
  isDarkMode: boolean;
  compact?: boolean;
}> = ({ text, isDarkMode, compact = false }) => {
  const cleanedFull = cleanRaadAiMathText(text);
  const lines = cleanedFull.split('\n');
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
      const cleanedAns = line.replace(/\*\*/g, '');
      blocks.push(
        <div
          key={`ans-${idx}`}
          dir="rtl"
          className={`my-1.5 rounded-xl border px-3 py-2 font-black text-right ${compact ? 'text-xs' : 'text-sm'} ${
            isDarkMode
              ? 'bg-[#1D4ED8]/20 border-[#38BDF8]/45 text-[#E0F2FE]'
              : 'bg-blue-50 border-blue-400/60 text-blue-950'
          }`}
        >
          {renderTextWithBidiMath(cleanedAns, `ans-${idx}`)}
        </div>
      );
      return;
    }

    if (isStandaloneEquationLine(line)) {
      const eqText = line.replace(/\*\*/g, '').trim();
      blocks.push(
        <div
          key={`eq-${idx}`}
          dir="ltr"
          className={`my-1 rounded-xl border px-3 py-2 text-center font-bold tabular-nums overflow-x-auto ${
            compact ? 'text-xs' : 'text-sm'
          } ${
            isDarkMode
              ? 'bg-[#0B1220] border-[#1E3A5F] text-[#E0F2FE]'
              : 'bg-blue-50/70 border-blue-200 text-slate-900'
          }`}
        >
          {eqText}
        </div>
      );
      return;
    }

    if (line.startsWith('### ') || line.startsWith('## ') || line.startsWith('# ')) {
      const content = line.replace(/^#{1,3}\s+/, '');
      blocks.push(
        <h4
          key={`h-${idx}`}
          dir="rtl"
          className={`${compact ? 'text-xs' : 'text-sm'} font-black mt-2 mb-0.5 text-right ${accentClass}`}
        >
          {renderInlineContent(content, accentClass, `h-${idx}`)}
        </h4>
      );
      return;
    }

    if (/^[-*•]\s+/.test(line)) {
      const content = line.replace(/^[-*•]\s+/, '');
      blocks.push(
        <div key={`ul-${idx}`} dir="rtl" className={`flex items-start gap-2 text-right ${bodySize}`}>
          <span
            className={`mt-2 w-1.5 h-1.5 rounded-full shrink-0 ${
              isDarkMode ? 'bg-[#38BDF8]' : 'bg-[#1D4ED8]'
            }`}
          />
          <span className="min-w-0 break-words">
            {renderInlineContent(content, accentClass, `ul-${idx}`)}
          </span>
        </div>
      );
      return;
    }

    const numMatch = /^(\d+[).\-])\s+(.+)$/.exec(line);
    if (numMatch) {
      blocks.push(
        <div key={`ol-${idx}`} dir="rtl" className={`flex items-start gap-2 text-right ${bodySize}`}>
          <span
            className={`min-w-[1.35rem] h-[1.35rem] rounded-md text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5 tabular-nums ${
              isDarkMode
                ? 'bg-[#1D4ED8]/25 text-[#93C5FD] border border-[#38BDF8]/35'
                : 'bg-blue-100 text-[#1D4ED8] border border-blue-300'
            }`}
          >
            {numMatch[1].replace(/[).\-]/g, '')}
          </span>
          <span className="min-w-0 break-words">
            {renderInlineContent(numMatch[2], accentClass, `ol-${idx}`)}
          </span>
        </div>
      );
      return;
    }

    blocks.push(
      <p key={`p-${idx}`} dir="rtl" className={`${bodySize} text-right break-words`}>
        {renderInlineContent(line, accentClass, `p-${idx}`)}
      </p>
    );
  });

  return (
    <div dir="rtl" className="space-y-1 text-right">
      {blocks}
    </div>
  );
};
