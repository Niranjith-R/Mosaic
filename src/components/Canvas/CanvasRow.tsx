import { memo } from 'react';
import type { CellData } from '../../types/canvas';
import { CanvasCell } from './CanvasCell';

interface CanvasRowProps {
  rowIndex: number;
  rowCells: CellData[];
  selectedCol: number;
  remoteSelectedCol: number;
}

export const CanvasRow = memo(function CanvasRow({
  rowIndex,
  rowCells,
  selectedCol,
  remoteSelectedCol,
}: CanvasRowProps) {
  return (
    <div className="canvas-row" role="row" aria-rowindex={rowIndex + 1}>
      {rowCells.map((cell, colIndex) => (
        <CanvasCell
          key={colIndex}
          row={rowIndex}
          col={colIndex}
          cell={cell}
          isSelected={selectedCol === colIndex}
          isRemoteSelected={remoteSelectedCol === colIndex}
        />
      ))}
    </div>
  );
});
