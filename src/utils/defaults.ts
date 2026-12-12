import type {
  CanvasDimensions,
  CellCoordinates,
  CellData,
  CellUpdateFields,
} from '../types/canvas';

export const FONT_SIZE_MIN = 8;
export const FONT_SIZE_MAX = 48;

export const ALLOWED_FONTS = [
  'Roboto',
  'Roboto Mono',
  'Bitcount Grid Double ',
  'Chewy',
  'Coiny',
  'Oi',
  'Faster One',
  'Kablammo',
  'Vast Shadow',
] as const;

export const FONT_FAMILY_OPTIONS: readonly string[] = ALLOWED_FONTS;

export function toCssFontFamily(fontFamily: string): string {
  const trimmed = fontFamily.trim();
  return trimmed.includes(' ') ? `"${trimmed}"` : trimmed;
}

/**
 * Canonical seeder defaults used when initializing missing cell fields
 * and when resetting a cell via PATCH /cell.
 */
export const DEFAULT_CELL: Readonly<CellData> = Object.freeze({
  character: '-',
  color: '#A0A0A0',
  background_color: '#F1F1F1',
  font_size: 16,
  font_family: 'Roboto Mono',
});

export function isValidRow(row: number, height: number): boolean {
  return Number.isInteger(row) && row >= 0 && row < height;
}

export function isValidCol(col: number, width: number): boolean {
  return Number.isInteger(col) && col >= 0 && col < width;
}

export function isValidCoordinates(
  coords: CellCoordinates,
  dimensions: CanvasDimensions
): boolean {
  return (
    isValidRow(coords.row, dimensions.height) &&
    isValidCol(coords.col, dimensions.width)
  );
}

/**
 * Normalizes a raw cell object from the backend, applying canonical seeder
 * defaults only for properties that are missing or malformed.
 */
export function normalizeCell(raw: unknown): CellData {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CELL };
  }

  const record = raw as Record<string, unknown>;

  const rawChar = typeof record.character === 'string' ? record.character : '';
  const character =
    rawChar.length > 0 && [...rawChar].length === 1 ? rawChar : DEFAULT_CELL.character;

  const color =
    typeof record.color === 'string' && record.color.trim().length > 0
      ? record.color.trim()
      : DEFAULT_CELL.color;

  const background_color =
    typeof record.background_color === 'string' && record.background_color.trim().length > 0
      ? record.background_color.trim()
      : DEFAULT_CELL.background_color;

  const font_size =
    typeof record.font_size === 'number' &&
    Number.isFinite(record.font_size) &&
    record.font_size > 0
      ? record.font_size
      : DEFAULT_CELL.font_size;

  const font_family =
    typeof record.font_family === 'string' && record.font_family.trim().length > 0
      ? record.font_family
      : DEFAULT_CELL.font_family;

  return {
    character,
    color,
    background_color,
    font_size,
    font_family,
  };
}

export function validateCharacter(value: string): string | null {
  if (value.length === 0) {
    return 'Please enter a single character.';
  }

  if ([...value].length !== 1) {
    return 'A cell can contain exactly one character.';
  }

  // Reject ASCII control characters (newlines, tabs, null bytes, etc.).
  const codePoint = value.codePointAt(0) ?? 0;
  if (codePoint < 0x20 || codePoint === 0x7f) {
    return 'Control characters are not allowed.';
  }

  return null;
}

const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_PATTERN.test(value.trim());
}

export function validateHexColor(value: string, label = 'Color'): string | null {
  if (!isValidHexColor(value)) {
    return `${label} must be a 6-digit hex color (e.g. #FF0000).`;
  }
  return null;
}

export function validateFontSize(value: number): string | null {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    return 'Font size must be a whole number.';
  }
  if (value < FONT_SIZE_MIN || value > FONT_SIZE_MAX) {
    return `Font size must be between ${FONT_SIZE_MIN} and ${FONT_SIZE_MAX}.`;
  }
  return null;
}

export function validateFontFamily(value: string): string | null {
  if (value.trim().length === 0) {
    return 'Font family cannot be empty.';
  }
  if (!FONT_FAMILY_OPTIONS.includes(value)) {
    return `Unsupported font family: ${value}.`;
  }
  return null;
}

/**
 * Computes a minimal partial update containing only properties that differ
 * between `draft` and `current`.
 */
export function diffCellProperties(
  current: CellData,
  draft: Partial<CellData>
): CellUpdateFields {
  const changes: CellUpdateFields = {};

  if (draft.character !== undefined && draft.character !== current.character) {
    changes.character = draft.character;
  }
  if (
    draft.color !== undefined &&
    draft.color.toUpperCase() !== current.color.toUpperCase()
  ) {
    changes.color = draft.color.toUpperCase();
  }
  if (
    draft.background_color !== undefined &&
    draft.background_color.toUpperCase() !== current.background_color.toUpperCase()
  ) {
    changes.background_color = draft.background_color.toUpperCase();
  }
  if (draft.font_size !== undefined && draft.font_size !== current.font_size) {
    changes.font_size = draft.font_size;
  }
  if (draft.font_family !== undefined && draft.font_family !== current.font_family) {
    changes.font_family = draft.font_family;
  }

  return changes;
}
