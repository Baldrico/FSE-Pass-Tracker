// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { escapeCsvCell, toCsv } from '../src/domain/csv';

describe('CSV export helpers', () => {
  it('leaves plain values unquoted and renders null/undefined as empty cells', () => {
    expect(escapeCsvCell('Alice Carter')).toBe('Alice Carter');
    expect(escapeCsvCell(12)).toBe('12');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
  });

  it('quotes cells containing commas, quotes or line breaks, doubling embedded quotes', () => {
    expect(escapeCsvCell('Terminal 2, gate "B"')).toBe('"Terminal 2, gate ""B"""');
    expect(escapeCsvCell('line one\nline two')).toBe('"line one\nline two"');
  });

  it('neutralises spreadsheet formula triggers so notes cannot run as formulas', () => {
    expect(escapeCsvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(escapeCsvCell('+1 555')).toBe("'+1 555");
    expect(escapeCsvCell('-5 days')).toBe("'-5 days");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });

  it('joins rows with CRLF line endings', () => {
    expect(toCsv([['Engineer', 'Days'], ['Bob', 3]])).toBe('Engineer,Days\r\nBob,3');
  });
});
