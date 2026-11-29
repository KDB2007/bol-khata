/** Word-level LCS diff for the STT bake-off, inspired by Ghost Pepper's
 * TranscriptionLabTextDiff. Tie-breaks favour deletion, then insertion. */

export type DiffSegment = { type: 'equal' | 'delete' | 'insert'; text: string };

function words(text: string): string[] {
  return (text ?? '').trim().split(/\s+/).filter(Boolean);
}

export function wordDiff(expected: string, actual: string): DiffSegment[] {
  const a = words(expected);
  const b = words(actual);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j]
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const segments: DiffSegment[] = [];
  const push = (type: DiffSegment['type'], text: string) => {
    const last = segments[segments.length - 1];
    if (last?.type === type) last.text += ` ${text}`;
    else segments.push({ type, text });
  };

  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { push('equal', a[i]); i += 1; j += 1; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { push('delete', a[i]); i += 1; }
    else { push('insert', b[j]); j += 1; }
  }
  while (i < a.length) push('delete', a[i++]);
  while (j < b.length) push('insert', b[j++]);
  return segments;
}

/** Compact single-line rendering: `kept [-missing] {+extra}`. */
export function formatDiff(segments: DiffSegment[]): string {
  return segments.map((segment) => {
    if (segment.type === 'equal') return segment.text;
    if (segment.type === 'delete') return `[-${segment.text}]`;
    return `{+${segment.text}}`;
  }).join(' ');
}
