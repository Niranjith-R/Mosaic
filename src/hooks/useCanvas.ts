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
  WebSocketStatus,
} from '../types/canvas';
import {
  DEFAULT_CELL,
  isValidCoordinates,
  normalizeCell,
} from '../utils/defaults';
import { useCanvasWebSocket } from './useCanvasWebSocket';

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
  remoteSelectedCoords: CellCoordinates | null;
  selectedCell: CellData | null;
  isLoading: boolean;
  loadError: string | null;
  isUpdating: boolean;
  actionFeedback: ActionFeedback | null;
  wsStatus: WebSocketStatus;
  reconnectWebSocket: () => void;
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
  const [remoteSelectedCoords, setRemoteSelectedCoords] =
    useState<CellCoordinates | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [actionFeedback, setActionFeedback] = useState<ActionFeedback | null>(
    null
  );

  const fetchAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const matrixRef = useRef<CellMatrix | null>(null);
  const dimensionsRef = useRef<CanvasDimensions | null>(null);
  const selectedCoordsRef = useRef<CellCoordinates | null>(null);

  useEffect(() => {
    matrixRef.current = matrix;
  }, [matrix]);

  useEffect(() => {
    dimensionsRef.current = dimensions;
  }, [dimensions]);

  useEffect(() => {
    selectedCoordsRef.current = selectedCoords;
  }, [selectedCoords]);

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
      dimensionsRef.current = nextDimensions;
      matrixRef.current = payload.matrix;
      setMatrix(payload.matrix);
      setDimensions(nextDimensions);
      setSelectedCoords((prev) => {
        const next =
          prev && isValidCoordinates(prev, nextDimensions) ? prev : null;
        selectedCoordsRef.current = next;
        return next;
      });
      setRemoteSelectedCoords((prev) =>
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
   * do not re-render. Serves both confirmed local PATCH updates and remote
   * WebSocket broadcast events.
   */
  const applyCellUpdate = useCallback(
    (
      row: number,
      col: number,
      updates: CellUpdateFields,
      _source: CellUpdateSource = 'remote'
    ) => {
      const currentDimensions = dimensionsRef.current;
      if (
        !currentDimensions ||
        !isValidCoordinates({ row, col }, currentDimensions)
      ) {
        return;
      }

      setMatrix((prevMatrix) => {
        if (!prevMatrix || !prevMatrix[row] || !prevMatrix[row][col]) {
          return prevMatrix;
        }

        const currentCell = prevMatrix[row][col];
        const mergedCell = normalizeCell({ ...currentCell, ...updates });

        if (
          mergedCell.character === currentCell.character &&
          mergedCell.color === currentCell.color &&
          mergedCell.background_color === currentCell.background_color &&
          mergedCell.font_size === currentCell.font_size &&
          mergedCell.font_family === currentCell.font_family
        ) {
          return prevMatrix;
        }

        const nextRow = prevMatrix[row].slice();
        nextRow[col] = mergedCell;

        const nextMatrix = prevMatrix.slice();
        nextMatrix[row] = nextRow;
        matrixRef.current = nextMatrix;
        return nextMatrix;
      });
    },
    []
  );

  const handleRemoteCellSelected = useCallback((rowId: number, colId: number) => {
    const currentDimensions = dimensionsRef.current;
    if (
      !currentDimensions ||
      !isValidCoordinates({ row: rowId, col: colId }, currentDimensions)
    ) {
      return;
    }

    setRemoteSelectedCoords((prev) =>
      prev && prev.row === rowId && prev.col === colId
        ? prev
        : { row: rowId, col: colId }
    );
  }, []);

  const handleRemoteCellUpdated = useCallback(
    (rowId: number, colId: number, cell: CellUpdateFields) => {
      applyCellUpdate(rowId, colId, cell, 'remote');
    },
    [applyCellUpdate]
  );

  const {
    status: wsStatus,
    sendCellSelected,
    sendCellUpdated,
    reconnect: reconnectWebSocket,
  } = useCanvasWebSocket({
    onCellSelected: handleRemoteCellSelected,
    onCellUpdated: handleRemoteCellUpdated,
  });

  const selectCell = useCallback(
    (row: number, col: number) => {
      const currentDimensions = dimensionsRef.current;
      if (
        !currentDimensions ||
        !isValidCoordinates({ row, col }, currentDimensions)
      ) {
        return;
      }

      const prev = selectedCoordsRef.current;
      const changed = !prev || prev.row !== row || prev.col !== col;
      if (changed) {
        const nextCoords = { row, col };
        selectedCoordsRef.current = nextCoords;
        sendCellSelected(row, col);
        setSelectedCoords(nextCoords);
      }
      setActionFeedback(null);
    },
    [sendCellSelected]
  );

  const clearSelection = useCallback(() => {
    selectedCoordsRef.current = null;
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
      const currentDimensions = dimensionsRef.current;
      if (
        !currentDimensions ||
        !isValidCoordinates({ row, col }, currentDimensions)
      ) {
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

        const baseCell = matrixRef.current?.[row]?.[col] ?? DEFAULT_CELL;
        const confirmedCell = normalizeCell({ ...baseCell, ...confirmed });
        sendCellUpdated(row, col, confirmedCell);
        applyCellUpdate(row, col, confirmedCell, 'local');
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
    [applyCellUpdate, sendCellUpdated]
  );

  const resetCell = useCallback(
    async (row: number, col: number): Promise<boolean> => {
      const currentDimensions = dimensionsRef.current;
      if (
        !currentDimensions ||
        !isValidCoordinates({ row, col }, currentDimensions)
      ) {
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

        const resetCellData = normalizeCell({ ...DEFAULT_CELL, ...confirmed });
        sendCellUpdated(row, col, resetCellData);
        applyCellUpdate(row, col, resetCellData, 'local');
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
    [applyCellUpdate, sendCellUpdated]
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
    remoteSelectedCoords,
    selectedCell,
    isLoading,
    loadError,
    isUpdating,
    actionFeedback,
    wsStatus,
    reconnectWebSocket,
    reloadMatrix: loadMatrix,
    selectCell,
    clearSelection,
    updateCell,
    resetCell,
    applyCellUpdate,
    clearActionFeedback,
  };
}
