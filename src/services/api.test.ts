import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, fetchMatrix, patchCell } from './api';
import { DEFAULT_CELL } from '../utils/defaults';
import type { CellData } from '../types/canvas';

function buildMatrix(
  height: number,
  width: number,
  override?: (row: number, col: number) => Partial<CellData> | undefined
): Record<string, unknown>[][] {
  return Array.from({ length: height }, (_, row) =>
    Array.from({ length: width }, (_, col) => ({
      ...DEFAULT_CELL,
      ...(override ? override(row, col) : undefined),
    }))
  );
}

describe('api service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches and unwraps Lambda proxy envelope matrix using returned width and height', async () => {
    const rawMatrix = buildMatrix(8, 12, (r, c) =>
      r === 0 && c === 0
        ? { character: 'N', color: '#FF0000', background_color: '#FFFFFF', font_size: 18 }
        : r === 1 && c === 1
          ? { character: 'Z', color: undefined, font_size: undefined }
          : undefined
    );

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          statusCode: 200,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            width: 12,
            height: 8,
            matrix: rawMatrix,
          }),
        }),
        { status: 200 }
      )
    );

    const result = await fetchMatrix();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('GET');
    expect(result.width).toBe(12);
    expect(result.height).toBe(8);
    expect(result.matrix).toHaveLength(8);
    expect(result.matrix[0]).toHaveLength(12);
    expect(result.matrix[0][0]).toEqual({
      character: 'N',
      color: '#FF0000',
      background_color: '#FFFFFF',
      font_size: 18,
      font_family: 'Roboto Mono',
    });
    // Missing styling properties fall back to canonical defaults
    expect(result.matrix[1][1]).toEqual({
      ...DEFAULT_CELL,
      character: 'Z',
    });
  });

  it('throws ApiError when matrix rows do not match declared height/width', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ width: 5, height: 4, matrix: [[{ character: 'A' }]] }),
        { status: 200 }
      )
    );

    await expect(fetchMatrix()).rejects.toThrow(ApiError);
  });

  it('throws ApiError when Lambda envelope contains error statusCode', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          statusCode: 500,
          body: JSON.stringify({ error: 'DynamoDB unavailable' }),
        }),
        { status: 200 }
      )
    );

    await expect(fetchMatrix()).rejects.toThrow('DynamoDB unavailable');
  });

  it('throws ApiError on network failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(fetchMatrix()).rejects.toThrow(ApiError);
  });

  it('sends partial PATCH /cell request with only changed properties', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          statusCode: 200,
          body: JSON.stringify({ message: 'Cell updated' }),
        }),
        { status: 200 }
      )
    );

    const confirmed = await patchCell({
      row_id: 7,
      col_id: 12,
      color: '#00FF00',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(init?.body as string)).toEqual({
      row_id: 7,
      col_id: 12,
      color: '#00FF00',
    });
    expect(confirmed).toEqual({ color: '#00FF00' });
  });

  it('rejects negative or non-integer coordinates before calling fetch', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    await expect(
      patchCell({ row_id: -1, col_id: 0, character: 'A' })
    ).rejects.toThrow(ApiError);
    await expect(
      patchCell({ row_id: 1.5, col_id: 0, character: 'A' })
    ).rejects.toThrow(ApiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws ApiError when PATCH /cell returns HTTP error', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Validation failed' }), {
        status: 400,
      })
    );

    await expect(
      patchCell({ row_id: 7, col_id: 12, character: 'A' })
    ).rejects.toThrow('Validation failed');
  });
});
