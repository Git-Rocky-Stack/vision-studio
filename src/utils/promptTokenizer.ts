import type { ParsedPrompt, PromptToken } from '@/types/promptStudio';

const MIN_WEIGHT = 0.1;
const MAX_WEIGHT = 2.0;
const EMPHASIS = 1.1;
const DE_EMPHASIS = 0.9;
const CLIP_TOKEN_MULTIPLIER = 1.3;
const CLIP_TOKEN_LIMIT = 75;

const ESCAPABLE = '()[]\\';
const CLOSER_FOR: Record<string, string> = { '(': ')', '[': ']' };
const WEIGHT_SUFFIX = /:\s*([+-]?(?:[0-9]+\.?[0-9]*|\.[0-9]+))\s*$/;

type Emphasis = Pick<PromptToken, 'syntaxType'> & { factor: number };
/** `opens` is null for a closing mark, which includes the weight before it. */
interface Mark {
  end: number;
  opens: Emphasis | null;
}

/**
 * Parses A1111-style prompt syntax into tokens with computed weights.
 *
 * - `(word:1.5)` sets a weight, `(word)` is 1.1 and `[word]` is 0.9
 * - nested marks multiply: `((word))` is 1.21, `(a (b:1.2))` gives b 1.32
 * - weights are kept within 0.1 and 2.0
 * - `\(`, `\)`, `\[`, `\]` and `\\` are the characters themselves
 * - a mark without a partner, or around nothing, is plain text
 *
 * The built-in engine reads prompts with the same rules
 * (backend/utils/prompt_weights.py); tests/fixtures/prompt-weight-cases.json
 * keeps the two in step.
 */
export function parsePrompt(rawText: string): ParsedPrompt {
  const marks = findMarks(rawText);
  const tokens: PromptToken[] = [];
  const open: Emphasis[] = [];
  let text = '';
  let startIndex = 0;

  // A token's range takes in the marks around it, so the ranges cover the prompt.
  const flush = (endIndex: number) => {
    if (!text) return;
    tokens.push({
      text,
      weight: clampWeight(open.reduce((weight, { factor }) => weight * factor, 1)),
      syntaxType: open.at(-1)?.syntaxType ?? 'normal',
      startIndex,
      endIndex,
    });
    text = '';
    startIndex = endIndex;
  };

  let pos = 0;
  while (pos < rawText.length) {
    const mark = marks.get(pos);
    if (mark?.opens) {
      flush(pos);
      open.push(mark.opens);
      pos = mark.end;
    } else if (mark) {
      flush(mark.end);
      tokens[tokens.length - 1].endIndex = mark.end;
      startIndex = mark.end;
      open.pop();
      pos = mark.end;
    } else {
      if (isEscape(rawText, pos)) pos++;
      text += rawText[pos];
      pos++;
    }
  }
  flush(rawText.length);

  const tokenCount = approximateClipTokens(tokens);
  return { rawText, tokens, tokenCount, exceedsLimit: tokenCount > CLIP_TOKEN_LIMIT };
}

function isEscape(text: string, pos: number): boolean {
  return text[pos] === '\\' && pos + 1 < text.length && ESCAPABLE.includes(text[pos + 1]);
}

/** Every mark that has a partner, by the position it starts at. */
function findMarks(text: string): Map<number, Mark> {
  const marks = new Map<number, Mark>();
  const openMarks: number[] = [];
  for (let pos = 0; pos < text.length; pos++) {
    const char = text[pos];
    if (isEscape(text, pos)) {
      pos++;
    } else if (char in CLOSER_FOR) {
      openMarks.push(pos);
    } else if (openMarks.length > 0 && CLOSER_FOR[text[openMarks[openMarks.length - 1]]] === char) {
      const start = openMarks.pop()!;
      const suffix = char === ')' ? WEIGHT_SUFFIX.exec(text.slice(start + 1, pos)) : null;
      const contentEnd = suffix ? start + 1 + suffix.index : pos;
      if (contentEnd === start + 1) continue;
      marks.set(start, {
        end: start + 1,
        opens: suffix
          ? { syntaxType: 'weighted', factor: Number(suffix[1]) }
          : char === ')'
            ? { syntaxType: 'emphasis', factor: EMPHASIS }
            : { syntaxType: 'deemphasis', factor: DE_EMPHASIS },
      });
      marks.set(contentEnd, { end: pos + 1, opens: null });
    }
  }
  return marks;
}

/**
 * Clamps a weight value to the [0.1, 2.0] range.
 */
function clampWeight(weight: number): number {
  return Math.min(MAX_WEIGHT, Math.max(MIN_WEIGHT, Math.round(weight * 100) / 100));
}

/**
 * Approximates CLIP token count from parsed tokens.
 * Uses ~1.3x word count as an approximation.
 */
function approximateClipTokens(tokens: PromptToken[]): number {
  let wordCount = 0;
  for (const token of tokens) {
    const words = token.text.trim().split(/\s+/).filter(Boolean);
    wordCount += words.length;
  }
  return Math.ceil(wordCount * CLIP_TOKEN_MULTIPLIER);
}
