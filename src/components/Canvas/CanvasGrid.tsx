import {
  useCallback,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import type {
  CanvasDimensions,
  CellCoordinates,
  CellMatrix,
} from '../../types/canvas';
import { CanvasRow } from './CanvasRow';

interface CanvasGridProps {
  matrix: CellMatrix;
  dimensions: CanvasDimensions;
  selectedCoords: CellCoordinates | null;
  remoteSelectedCoords: CellCoordinates | null;
  onSelectCell: (row: number, col: number) => void;
  onActivateCell?: (row: number, col: number) => void;
}

export function CanvasGrid({
  matrix,
  dimensions,
  selectedCoords,
  remoteSelectedCoords,
  onSelectCell,
  onActivateCell,
}: CanvasGridProps) {
  const handleGridClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null;
      const cellEl = target?.closest<HTMLButtonElement>('button[data-row][data-col]');
      if (!cellEl) {
        return;
      }

      const row = Number(cellEl.dataset.row);
      const col = Number(cellEl.dataset.col);
      if (Number.isInteger(row) && Number.isInteger(col)) {
        onSelectCell(row, col);
        onActivateCell?.(row, col);
      }
    },
    [onActivateCell, onSelectCell]
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (!selectedCoords) {
        return;
      }

      let nextRow = selectedCoords.row;
      let nextCol = selectedCoords.col;

      switch (event.key) {
        case 'ArrowUp':
          nextRow = Math.max(0, selectedCoords.row - 1);
          break;
        case 'ArrowDown':
          nextRow = Math.min(dimensions.height - 1, selectedCoords.row + 1);
          break;
        case 'ArrowLeft':
          nextCol = Math.max(0, selectedCoords.col - 1);
          break;
        case 'ArrowRight':
          nextCol = Math.min(dimensions.width - 1, selectedCoords.col + 1);
          break;
        default:
          return;
      }

      if (nextRow !== selectedCoords.row || nextCol !== selectedCoords.col) {
        event.preventDefault();
        onSelectCell(nextRow, nextCol);
      }
    },
    [dimensions.height, dimensions.width, onSelectCell, selectedCoords]
  );

  const gridStyle = {
    '--canvas-cols': dimensions.width,
  } as CSSProperties;

  return (
    <div className="canvas-viewport">
      <div
        className="canvas-grid"
        role="grid"
        aria-label={`Mosaic ${dimensions.width} by ${dimensions.height} character canvas`}
        aria-rowcount={dimensions.height}
        aria-colcount={dimensions.width}
        style={gridStyle}
        onClick={handleGridClick}
        onKeyDown={handleKeyDown}
      >
        {matrix.map((rowCells, rowIndex) => (
          <CanvasRow
            key={rowIndex}
            rowIndex={rowIndex}
            rowCells={rowCells}
            selectedCol={
              selectedCoords && selectedCoords.row === rowIndex
                ? selectedCoords.col
                : -1
            }
            remoteSelectedCol={
              remoteSelectedCoords && remoteSelectedCoords.row === rowIndex
                ? remoteSelectedCoords.col
                : -1
            }
          />
        ))}
      </div>
    </div>
  );
}
