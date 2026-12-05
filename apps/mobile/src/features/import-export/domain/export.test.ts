import { toCsv } from '@karyavali/shared';

import {
  exportErrorKind,
  formatSize,
  profileToLocalNames,
  rewriteCsvNames,
  rewriteJsonNames,
} from './export';

describe('export helpers', () => {
  it('maps callable errors', () => {
    expect(
      exportErrorKind({ code: 'functions/failed-precondition', details: { code: 'daily_limit' } }),
    ).toBe('daily_limit');
    expect(exportErrorKind({ details: { code: 'expired' } })).toBe('expired');
    expect(exportErrorKind(new Error('x'))).toBe('failed');
  });

  it('formats sizes', () => {
    expect(formatSize(84 * 1024).text).toBe('84 KB');
    expect(formatSize(1.5 * 1024 * 1024).text).toBe('1.5 MB');
  });

  it('keeps only names that belong to one person', () => {
    const map = profileToLocalNames([
      { profileName: 'Amit', localName: 'Amit Bhai' },
      { profileName: 'Neha', localName: 'Neha K' },
      { profileName: 'Neha', localName: 'Neha S' },
      { profileName: null, localName: 'X' },
    ]);
    expect([...map]).toEqual([['Amit', 'Amit Bhai']]);
  });

  it('rewrites the Assignees and Creator columns only', () => {
    const csv = toCsv([
      ['ID', 'Title', 'Assignees', 'Creator'],
      ['HOME-1', 'Amit and the =sum', 'Amit, Neha', 'Amit'],
    ]);
    const out = rewriteCsvNames(csv, new Map([['Amit', 'Amit Bhai']]));
    expect(out.startsWith('﻿')).toBe(true);
    expect(out).toContain('"Amit Bhai, Neha"');
    expect(out).toContain(',Amit Bhai\r\n');
    expect(out).toContain('Amit and the =sum');
    expect(rewriteCsvNames(csv, new Map())).toBe(csv);
  });

  it('rewrites JSON people names', () => {
    const json = JSON.stringify({ format: 'karyavali', people: { a: { name: 'Amit' } } });
    expect(JSON.parse(rewriteJsonNames(json, () => 'Amit Bhai')).people.a.name).toBe('Amit Bhai');
    expect(rewriteJsonNames('not json', () => 'x')).toBe('not json');
  });
});
