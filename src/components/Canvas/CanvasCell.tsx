import { memo, type CSSProperties } from 'react';
import type { CellData } from '../../types/canvas';
import { DEFAULT_CELL, toCssFontFamily } from '../../utils/defaults';

interface CanvasCellProps {
  row: number;
  col: number;
  cell: CellData;
  isSelected: boolean;
  isRemoteSelected?: boolean;
}

export const CanvasCell = memo(function CanvasCell({
  row,
  col,
  cell,
  isSelected,
  isRemoteSelected = false,
}: CanvasCellProps) {
  const hasCustomBackground =
    cell.background_color.trim().toUpperCase() !==
    DEFAULT_CELL.background_color.toUpperCase();

  const style: CSSProperties = {
    color: cell.color,
    ...(hasCustomBackground ? { backgroundColor: cell.background_color } : {}),
    fontSize: `${cell.font_size}px`,
    fontFamily: toCssFontFamily(cell.font_family),
  };

  const classNames = ['canvas-cell'];
  if (isSelected) {
    classNames.push('canvas-cell--selected');
  }
  if (isRemoteSelected) {
    classNames.push('canvas-cell--remote-selected');
  }

  return (
    <button
      type="button"
      role="gridcell"
      aria-selected={isSelected}
      aria-label={`Row ${row}, Column ${col}: ${cell.character}${isRemoteSelected ? ' (selected by another user)' : ''}`}
      data-row={row}
      data-col={col}
      data-remote-selected={isRemoteSelected ? 'true' : undefined}
      className={classNames.join(' ')}
      style={style}
      tabIndex={isSelected ? 0 : -1}
    >
      {cell.character}
    </button>
  );
});
