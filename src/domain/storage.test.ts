import { describe, expect, it } from 'vitest';
import { defaultSettings } from './defaults';
import { parseState } from './storage';

describe('saved state', () => {
  it('rejects a payload that is not a wall list', () => {
    expect(parseState(null)).toBeNull();
    expect(parseState({})).toBeNull();
    expect(parseState({ walls: 'нет' })).toBeNull();
  });

  it('keeps a valid wall and falls back when a colour is unknown', () => {
    const parsed = parseState({
      walls: [{ id: 'a', name: '  Двор  ', widthM: 10, heightM: 3 }],
      settings: { brickColorId: 'радуга', method: 'area', marginPercent: 7 },
    });
    expect(parsed?.walls).toEqual([{ id: 'a', name: 'Двор', widthM: 10, heightM: 3 }]);
    expect(parsed?.settings.method).toBe('area');
    expect(parsed?.settings.marginPercent).toBe(7);
    expect(parsed?.settings.brickColorId).toBe(defaultSettings.brickColorId);
    expect(parsed?.settings.pitchXmm).toBe(875);
  });

  it('accepts an empty wall list as a deliberate save', () => {
    const parsed = parseState({ walls: [], settings: {} });
    expect(parsed?.walls).toEqual([]);
    expect(parsed?.settings.usefulAreaM2).toBe(0.52);
  });

  it('drops walls with negative, NaN or huge sizes and keeps markup in the name as text', () => {
    const parsed = parseState({
      walls: [
        { id: 'ok', name: '<img src=x onerror=alert(1)>', widthM: 4, heightM: 3 },
        { id: 'neg', name: 'Минус', widthM: -2, heightM: 3 },
        { id: 'nan', name: 'NaN', widthM: Number.NaN, heightM: 3 },
        { id: 'inf', name: 'Inf', widthM: Number.POSITIVE_INFINITY, heightM: 3 },
        { id: 'huge', name: 'Много', widthM: 900, heightM: 3 },
      ],
      settings: {},
    });
    expect(parsed?.walls).toEqual([
      { id: 'ok', name: '<img src=x onerror=alert(1)>', widthM: 4, heightM: 3 },
    ]);
  });
});
