import type {
  CellData,
  CellMatrix,
  CellUpdateFields,
  MatrixPayload,
  PatchCellRequest,
} from '../types/canvas';
import { normalizeCell } from '../utils/defaults';

const DEFAULT_API_BASE_URL =
  'https://sa4d6675qi.execute-api.eu-north-1.amazonaws.com/beta';

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  const base =
    typeof configured === 'string' && configured.trim().length > 0
      ? configured.trim()
      : DEFAULT_API_BASE_URL;
  return base.replace(/\/+$/, '');
}

export class ApiError extends Error {
  readonly status?: number;
  readonly details?: unknown;

  constructor(message: string, status?: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (typeof payload === 'string' && payload.trim().length > 0) {
    return payload.trim();
  }
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    for (const key of ['error', 'message', 'detail']) {
      const value = record[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        return value.trim();
      }
    }
  }
  return fallback;
}

/**
 * Unwraps AWS Lambda non-proxy envelopes of the form
 * `{ statusCode, headers, body }` where `body` may be a JSON string.
 * Passes through direct JSON payloads unchanged.
 */
export function unwrapLambdaEnvelope(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw;
  }

  const record = raw as Record<string, unknown>;
  if (typeof record.statusCode !== 'number' || !('body' in record)) {
    return raw;
  }

  let body: unknown = record.body;
  if (typeof body === 'string') {
    const trimmed = body.trim();
    if (trimmed.length > 0) {
      try {
        body = JSON.parse(trimmed);
      } catch {
        // Keep string body as-is if it's plain text (e.g., an error message).
        body = trimmed;
      }
    } else {
      body = null;
    }
  }

  if (record.statusCode >= 400) {
    throw new ApiError(
      extractErrorMessage(body, `Request failed with status ${record.statusCode}.`),
      record.statusCode,
      body
    );
  }

  return body;
}

async function parseJsonResponse(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.trim().length === 0) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(
      `Received invalid JSON from server (HTTP ${response.status}).`,
      response.status,
      text
    );
  }
}

function validateAndNormalizeMatrix(raw: unknown): MatrixPayload {
  const unwrapped = unwrapLambdaEnvelope(raw);

  let rawMatrix: unknown = unwrapped;
  let declaredHeight: number | undefined;
  let declaredWidth: number | undefined;

  if (unwrapped && typeof unwrapped === 'object' && !Array.isArray(unwrapped)) {
    const obj = unwrapped as Record<string, unknown>;
    if ('height' in obj) {
      if (
        typeof obj.height !== 'number' ||
        !Number.isInteger(obj.height) ||
        obj.height <= 0
      ) {
        throw new ApiError(
          `Malformed canvas height: expected a positive integer, received ${String(obj.height)}.`
        );
      }
      declaredHeight = obj.height;
    }
    if ('width' in obj) {
      if (
        typeof obj.width !== 'number' ||
        !Number.isInteger(obj.width) ||
        obj.width <= 0
      ) {
        throw new ApiError(
          `Malformed canvas width: expected a positive integer, received ${String(obj.width)}.`
        );
      }
      declaredWidth = obj.width;
    }
    if ('matrix' in obj) {
      rawMatrix = obj.matrix;
    }
  }

  if (!Array.isArray(rawMatrix) || rawMatrix.length === 0) {
    throw new ApiError('Malformed matrix payload: expected a non-empty 2D array.');
  }

  const height = declaredHeight ?? rawMatrix.length;
  if (rawMatrix.length !== height) {
    throw new ApiError(
      `Malformed matrix payload: expected ${height} rows, received ${rawMatrix.length}.`
    );
  }

  const firstRow = rawMatrix[0];
  const inferredWidth = Array.isArray(firstRow) ? firstRow.length : 0;
  const width = declaredWidth ?? inferredWidth;

  if (!Number.isInteger(width) || width <= 0) {
    throw new ApiError('Malformed matrix payload: expected positive column count.');
  }

  const normalized: CellMatrix = new Array(height);
  for (let row = 0; row < height; row += 1) {
    const rawRow = rawMatrix[row];
    if (!Array.isArray(rawRow) || rawRow.length !== width) {
      const actualCols = Array.isArray(rawRow) ? rawRow.length : 'non-array';
      throw new ApiError(
        `Malformed matrix row ${row}: expected ${width} columns, received ${actualCols}.`
      );
    }

    const rowCells = new Array<CellData>(width);
    for (let col = 0; col < width; col += 1) {
      rowCells[col] = normalizeCell(rawRow[col]);
    }
    normalized[row] = rowCells;
  }

  return { width, height, matrix: normalized };
}

const CELL_KEYS: readonly (keyof CellData)[] = [
  'character',
  'color',
  'background_color',
  'font_size',
  'font_family',
];

function extractReturnedCellFields(raw: unknown): CellUpdateFields | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const candidates: unknown[] = [
    record,
    record.cell,
    record.updated_cell,
    record.updatedCell,
    record.data,
  ];

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      continue;
    }
    const obj = candidate as Record<string, unknown>;
    const hasAnyCellField = CELL_KEYS.some((key) => key in obj);
    if (!hasAnyCellField) {
      continue;
    }

    const extracted: CellUpdateFields = {};
    if (typeof obj.character === 'string' && [...obj.character].length === 1) {
      extracted.character = obj.character;
    }
    if (typeof obj.color === 'string' && obj.color.trim().length > 0) {
      extracted.color = obj.color.trim();
    }
    if (
      typeof obj.background_color === 'string' &&
      obj.background_color.trim().length > 0
    ) {
      extracted.background_color = obj.background_color.trim();
    }
    if (typeof obj.font_size === 'number' && Number.isFinite(obj.font_size)) {
      extracted.font_size = obj.font_size;
    }
    if (typeof obj.font_family === 'string' && obj.font_family.trim().length > 0) {
      extracted.font_family = obj.font_family;
    }

    if (Object.keys(extracted).length > 0) {
      return extracted;
    }
  }

  return null;
}

/**
 * Fetches the canvas dimensions (width, height) and cell matrix from GET /matrix.
 */
export async function fetchMatrix(signal?: AbortSignal): Promise<MatrixPayload> {
  const url = `${getApiBaseUrl()}/matrix`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiError(
      'Network error while loading the canvas. Please check your connection and try again.',
      undefined,
      error
    );
  }

  const parsed = await parseJsonResponse(response);

  if (!response.ok) {
    const unwrappedError = (() => {
      try {
        return unwrapLambdaEnvelope(parsed);
      } catch (err) {
        if (err instanceof ApiError) {
          throw err;
        }
        return parsed;
      }
    })();

    throw new ApiError(
      extractErrorMessage(
        unwrappedError,
        `Failed to fetch canvas matrix (HTTP ${response.status}).`
      ),
      response.status,
      unwrappedError
    );
  }

  return validateAndNormalizeMatrix(parsed);
}

/**
 * Sends a partial or full cell update to PATCH /cell.
 * Returns the backend-confirmed updated fields (or the sent fields if the
 * backend confirms with an acknowledgment message without echoing the cell).
 */
export async function patchCell(
  payload: PatchCellRequest,
  signal?: AbortSignal
): Promise<CellUpdateFields> {
  if (
    !Number.isInteger(payload.row_id) ||
    payload.row_id < 0 ||
    !Number.isInteger(payload.col_id) ||
    payload.col_id < 0
  ) {
    throw new ApiError(
      `Invalid cell coordinates (${payload.row_id}, ${payload.col_id}). Expected non-negative integers.`
    );
  }

  const sentFields: CellUpdateFields = {};
  for (const key of CELL_KEYS) {
    if (payload[key] !== undefined) {
      (sentFields as Record<string, unknown>)[key] = payload[key];
    }
  }

  if (Object.keys(sentFields).length === 0) {
    throw new ApiError('No cell properties provided for update.');
  }

  const url = `${getApiBaseUrl()}/cell`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        row_id: payload.row_id,
        col_id: payload.col_id,
        ...sentFields,
      }),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiError(
      'Network error while updating cell. Please check your connection and try again.',
      undefined,
      error
    );
  }

  const parsed = await parseJsonResponse(response);

  if (!response.ok) {
    const unwrappedError = (() => {
      try {
        return unwrapLambdaEnvelope(parsed);
      } catch (err) {
        if (err instanceof ApiError) {
          throw err;
        }
        return parsed;
      }
    })();

    throw new ApiError(
      extractErrorMessage(
        unwrappedError,
        `Failed to update cell (HTTP ${response.status}).`
      ),
      response.status,
      unwrappedError
    );
  }

  const unwrapped = unwrapLambdaEnvelope(parsed);
  const echoedFields = extractReturnedCellFields(unwrapped);

  return echoedFields ? { ...sentFields, ...echoedFields } : sentFields;
}
