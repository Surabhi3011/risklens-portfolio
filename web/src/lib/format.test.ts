import { expect, it } from 'vitest';
import { formatDate, formatGbpCompact } from './format';

it.each([
  [0, '£0'],
  [950, '£950'],
  [1000, '£1k'],
  [924_400, '£924.4k'],
  [973_000, '£973k'],
  [999_950, '£1m'],
  [950_000_000, '£950m'],
  [2_340_000_000, '£2.3bn'],
  [-1500, '-£1.5k'],
])('formats %d as %s', (n, expected) => {
  expect(formatGbpCompact(n)).toBe(expected);
});

it('formats ISO dates the same way everywhere', () => {
  expect(formatDate('2030-09-05')).toBe('5 Sep 2030');
});
