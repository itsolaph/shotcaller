import { describe, expect, it } from 'vitest';
import { cycleLetter, isCleanInitials, normalizeInitials, safeInitials } from '../../src/engine/initials';

describe('initials', () => {
  it('normalizes to three uppercase letters', () => {
    expect(normalizeInitials('ab')).toBe('ABA');
    expect(normalizeInitials('x9y!z')).toBe('XYZ');
    expect(normalizeInitials('abcd')).toBe('ABC');
  });

  it('blocks obvious profanity, case-insensitively', () => {
    for (const bad of ['ASS', 'ass', 'FUK', 'KKK', 'CUM', 'FCK', 'FAG']) {
      expect(isCleanInitials(bad)).toBe(false);
    }
  });

  it('catches simple letter swaps', () => {
    expect(isCleanInitials('FUQ')).toBe(false); // folds to FUK
    expect(isCleanInitials('AZZ')).toBe(false);
  });

  it('lets ordinary initials through', () => {
    for (const ok of ['ACE', 'IGL', 'JRB', 'SKY', 'NYC', 'MAX', 'BOB', 'GAY', 'SAM']) {
      expect(isCleanInitials(ok)).toBe(true);
    }
  });

  it('replaces blocked initials with a neutral stand-in', () => {
    expect(safeInitials('ass')).toBe('IGL');
    expect(safeInitials('ace')).toBe('ACE');
  });

  it('cycles letters with wrap-around', () => {
    expect(cycleLetter('A', -1)).toBe('Z');
    expect(cycleLetter('Z', 1)).toBe('A');
    expect(cycleLetter('C', 2)).toBe('E');
  });
});
