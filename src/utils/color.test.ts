import { describe, expect, it } from 'vitest';
import { PRESET_COLORS, hexToHsv, hsvToHex } from './color';

describe('color utilities', () => {
  it('provides exactly 10 preset colors', () => {
    expect(PRESET_COLORS).toHaveLength(10);
  });

  it('converts between HSV and hex accurately', () => {
    expect(hsvToHex(0, 100, 100)).toBe('#FF0000');
    expect(hsvToHex(120, 100, 100)).toBe('#00FF00');
    expect(hsvToHex(240, 100, 100)).toBe('#0000FF');
    expect(hsvToHex(0, 0, 100)).toBe('#FFFFFF');
    expect(hsvToHex(0, 0, 0)).toBe('#000000');

    expect(hexToHsv('#FF0000')).toEqual({ h: 0, s: 100, v: 100 });
    expect(hexToHsv('#00FF00')).toEqual({ h: 120, s: 100, v: 100 });
    expect(hexToHsv('#0000FF')).toEqual({ h: 240, s: 100, v: 100 });
  });
});
