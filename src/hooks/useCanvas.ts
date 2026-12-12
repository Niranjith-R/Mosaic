import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, fetchMatrix, patchCell } from '../services/api';
import type {
  ActionFeedback,
  CanvasDimensions,
  CellCoordinates,
  CellData,
  CellMatrix,
  CellUpdateFields,
  CellUpdateSource,
} from '../types/canvas';
import {
  DEFAULT_CELL,
  isValidCoordinates,
  normalizeCell,
} from '../utils/defaults';

function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError || error instanceof Error) {
    return error.message || fallback;
  }
  return fallback;
}

export interface UseCanvasResult {
  matrix: CellMatrix | null;
  dimensions: CanvasDimensions | null;
  selectedCoords: CellCoordinates | null;
  selectedCell: CellData | null;
  isLoading: boolean;
  loadError: string | null;
  isUpdating: boolean;
  actionFeedback: ActionFeedback | null;
  reloadMatrix: () => Promise<void>;
  selectCell: (row: number, col: number) => void;
  clearSelection: () => void;
  updateCell: (
    row: number,
    col: number,
    updates: CellUpdateFields
  ) => Promise<boolean>;
  resetCell: (row: number, col: number) => Promise<boolean>;
  applyCellUpdate: (
    row: number,
    col: number,
    updates: CellUpdateFields,
    source?: CellUpdateSource
  ) => void;
  clearActionFeedback: () => void;
}

export function useCanvas(): UseCanvasResult {
  const [matrix, setMatrix] = useState<CellMatrix | null>(null);
  const [dimensions, setDimensions] = useState<CanvasDimensions | null>(null);
  const [selectedCoords, setSelectedCoords] = useState<CellCoordinates | null>(
    null
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [actionFeedback, setActionFeedback] = useState<ActionFeedback | null>(
    null
  );

  const fetchAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef<boolean>(true);

  const loadMatrix = useCallback(async () => {
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    setIsLoading(true);
    setLoadError(null);

    try {
      const payload = await fetchMatrix(controller.signal);
      if (!isMountedRef.current || controller.signal.aborted) {
        return;
      }
      const nextDimensions: CanvasDimensions = {
        width: payload.width,
        height: payload.height,
      };
      setMatrix(payload.matrix);
      setDimensions(nextDimensions);
      setSelectedCoords((prev) =>
        prev && isValidCoordinates(prev, nextDimensions) ? prev : null
      );
      setIsLoading(false);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      if (!isMountedRef.current) {
        return;
      }
      setLoadError(
        toErrorMessage(error, 'Failed to load canvas matrix from server.')
      );
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void loadMatrix();

    return () => {
      isMountedRef.current = false;
      fetchAbortRef.current?.abort();
    };
  }, [loadMatrix]);

  /**
   * Source-agnostic single-cell state updater.
   * Updates only the target row and cell reference so unaffected rows/cells
   * do not re-render. Designed to serve both confirmed local PATCH updates
   * and future WebSocket broadcast events.
   */
  const applyCellUpdate = useCallback(
    (
      row: number,
      col: number,
      updates: CellUpdateFields,
      _source: CellUpdateSource = 'remote'
    ) => {
      if (!dimensions || !isValidCoordinates({ row, col }, dimensions)) {
        return;
      }

      setMatrix((prevMatrix) => {
        if (!prevMatrix || !prevMatrix[row] || !prevMatrix[row][col]) {
          return prevMatrix;
        }

        const currentCell = prevMatrix[row][col];
        const mergedCell = normalizeCell({ ...currentCell, ...updates });

        const nextRow = prevMatrix[row].slice();
        nextRow[col] = mergedCell;

        const nextMatrix = prevMatrix.slice();
        nextMatrix[row] = nextRow;
        return nextMatrix;
      });
    },
    [dimensions]
  );

  const selectCell = useCallback(
    (row: number, col: number) => {
      if (!dimensions || !isValidCoordinates({ row, col }, dimensions)) {
        return;
      }
      setSelectedCoords((prev) =>
        prev && prev.row === row && prev.col === col ? prev : { row, col }
      );
      setActionFeedback(null);
    },
    [dimensions]
  );

  const clearSelection = useCallback(() => {
    setSelectedCoords(null);
    setActionFeedback(null);
  }, []);

  const clearActionFeedback = useCallback(() => {
    setActionFeedback(null);
  }, []);

  const updateCell = useCallback(
    async (
      row: number,
      col: number,
      updates: CellUpdateFields
    ): Promise<boolean> => {
      if (!dimensions || !isValidCoordinates({ row, col }, dimensions)) {
        setActionFeedback({
          type: 'error',
          message: `Invalid cell coordinates (${row}, ${col}).`,
        });
        return false;
      }

      if (Object.keys(updates).length === 0) {
        setActionFeedback({
          type: 'error',
          message: 'No changes to submit.',
        });
        return false;
      }

      setIsUpdating(true);
      setActionFeedback(null);

      try {
        const confirmed = await patchCell({
          row_id: row,
          col_id: col,
          ...updates,
        });

        if (!isMountedRef.current) {
          return false;
        }

        applyCellUpdate(row, col, confirmed, 'local');
        setActionFeedback({
          type: 'success',
          message: `Updated cell (${row}, ${col}).`,
        });
        return true;
      } catch (error) {
        if (!isMountedRef.current) {
          return false;
        }
        setActionFeedback({
          type: 'error',
          message: toErrorMessage(error, `Failed to update cell (${row}, ${col}).`),
        });
        return false;
      } finally {
        if (isMountedRef.current) {
          setIsUpdating(false);
        }
      }
    },
    [applyCellUpdate, dimensions]
  );

  const resetCell = useCallback(
    async (row: number, col: number): Promise<boolean> => {
      if (!dimensions || !isValidCoordinates({ row, col }, dimensions)) {
        setActionFeedback({
          type: 'error',
          message: `Invalid cell coordinates (${row}, ${col}).`,
        });
        return false;
      }

      setIsUpdating(true);
      setActionFeedback(null);

      try {
        const confirmed = await patchCell({
          row_id: row,
          col_id: col,
          character: DEFAULT_CELL.character,
          color: DEFAULT_CELL.color,
          background_color: DEFAULT_CELL.background_color,
          font_size: DEFAULT_CELL.font_size,
          font_family: DEFAULT_CELL.font_family,
        });

        if (!isMountedRef.current) {
          return false;
        }

        applyCellUpdate(row, col, { ...DEFAULT_CELL, ...confirmed }, 'local');
        setActionFeedback({
          type: 'success',
          message: `Reset cell (${row}, ${col}) to defaults.`,
        });
        return true;
      } catch (error) {
        if (!isMountedRef.current) {
          return false;
        }
        setActionFeedback({
          type: 'error',
          message: toErrorMessage(error, `Failed to reset cell (${row}, ${col}).`),
        });
        return false;
      } finally {
        if (isMountedRef.current) {
          setIsUpdating(false);
        }
      }
    },
    [applyCellUpdate, dimensions]
  );

  const selectedCell = useMemo(() => {
    if (!matrix || !selectedCoords) {
      return null;
    }
    return matrix[selectedCoords.row]?.[selectedCoords.col] ?? null;
  }, [matrix, selectedCoords]);

  return {
    matrix,
    dimensions,
    selectedCoords,
    selectedCell,
    isLoading,
    loadError,
    isUpdating,
    actionFeedback,
    reloadMatrix: loadMatrix,
    selectCell,
    clearSelection,
    updateCell,
    resetCell,
    applyCellUpdate,
    clearActionFeedback,
  };
}
