import type {
  CellUpdateFields,
  IncomingWebSocketEvent,
} from '../types/canvas';

const DEFAULT_WS_URL =
  'wss://12n47wmbr2.execute-api.eu-north-1.amazonaws.com/beta';

export function getWebSocketUrl(): string {
  const configured = import.meta.env.VITE_WS_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim();
  }
  return DEFAULT_WS_URL;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/**
 * Validates and extracts known cell properties from an incoming WebSocket `cell` object.
 * Returns null if no valid cell fields are present.
 */
export function parseCellUpdateFields(raw: unknown): CellUpdateFields | null {
  if (!isPlainObject(raw)) {
    return null;
  }

  const extracted: CellUpdateFields = {};

  if (typeof raw.character === 'string' && [...raw.character].length === 1) {
    extracted.character = raw.character;
  }
  if (typeof raw.color === 'string' && raw.color.trim().length > 0) {
    extracted.color = raw.color.trim();
  }
  if (
    typeof raw.background_color === 'string' &&
    raw.background_color.trim().length > 0
  ) {
    extracted.background_color = raw.background_color.trim();
  }
  if (
    typeof raw.font_size === 'number' &&
    Number.isFinite(raw.font_size) &&
    raw.font_size > 0
  ) {
    extracted.font_size = raw.font_size;
  }
  if (typeof raw.font_family === 'string' && raw.font_family.trim().length > 0) {
    extracted.font_family = raw.font_family;
  }

  return Object.keys(extracted).length > 0 ? extracted : null;
}

/**
 * Safely parses and validates an incoming WebSocket message from API Gateway.
 * Returns null for malformed JSON, unknown event types, or invalid payloads.
 */
export function parseServerWebSocketMessage(
  rawData: unknown
): IncomingWebSocketEvent | null {
  if (typeof rawData !== 'string' || rawData.trim().length === 0) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawData);
  } catch {
    return null;
  }

  if (!isPlainObject(parsed)) {
    return null;
  }

  if (!isNonNegativeInteger(parsed.row_id) || !isNonNegativeInteger(parsed.col_id)) {
    return null;
  }

  if (parsed.type === 'cellSelected') {
    return {
      type: 'cellSelected',
      row_id: parsed.row_id,
      col_id: parsed.col_id,
    };
  }

  if (parsed.type === 'cell_update') {
    const cell = parseCellUpdateFields(parsed.cell);
    if (!cell) {
      return null;
    }
    return {
      type: 'cell_update',
      row_id: parsed.row_id,
      col_id: parsed.col_id,
      cell,
    };
  }

  return null;
}
