import { useEffect, useState, type FormEvent } from 'react';
import type {
  ActionFeedback,
  CanvasDimensions,
  CellCoordinates,
  CellData,
  CellStyleCustomizations,
  CellUpdateFields,
} from '../../types/canvas';
import { isValidCol, isValidRow } from '../../utils/defaults';
import { CellEditForm } from './CellEditForm';
import './Editor.css';

interface CellEditorProps {
  dimensions: CanvasDimensions | null;
  selectedCoords: CellCoordinates | null;
  selectedCell: CellData | null;
  rememberedStyles?: CellStyleCustomizations | null;
  hasMatrix: boolean;
  isUpdating: boolean;
  actionFeedback: ActionFeedback | null;
  onRememberStyles?: (styles: CellStyleCustomizations) => void;
  onSelectCoordinates: (row: number, col: number) => void;
  onUpdateCell: (
    row: number,
    col: number,
    updates: CellUpdateFields
  ) => Promise<boolean>;
  onResetCell: (row: number, col: number) => Promise<boolean>;
}

export function CellEditor({
  dimensions,
  selectedCoords,
  selectedCell,
  rememberedStyles = null,
  hasMatrix,
  isUpdating,
  actionFeedback,
  onRememberStyles,
  onSelectCoordinates,
  onUpdateCell,
  onResetCell,
}: CellEditorProps) {
  const [jumpRow, setJumpRow] = useState<string>('0');
  const [jumpCol, setJumpCol] = useState<string>('0');
  const [jumpError, setJumpError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedCoords) {
      setJumpRow(String(selectedCoords.row));
      setJumpCol(String(selectedCoords.col));
      setJumpError(null);
    }
  }, [selectedCoords]);

  const handleJumpSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dimensions) {
      return;
    }

    const row = Number(jumpRow);
    const col = Number(jumpCol);

    if (!isValidRow(row, dimensions.height) || !isValidCol(col, dimensions.width)) {
      setJumpError(
        `Row must be 0–${dimensions.height - 1} and Col must be 0–${dimensions.width - 1}.`
      );
      return;
    }

    setJumpError(null);
    onSelectCoordinates(row, col);
  };

  return (
    <aside className="editor-panel" aria-label="Cell editor">
      <form className="editor-section" onSubmit={handleJumpSubmit} noValidate>
        <h2 className="editor-section__title">Coordinates</h2>
        <div className="editor-row">
          <label htmlFor="jump-row">Row</label>
          <input
            id="jump-row"
            type="number"
            min={0}
            max={dimensions ? dimensions.height - 1 : undefined}
            step={1}
            className="input-coord"
            value={jumpRow}
            onChange={(e) => {
              setJumpRow(e.target.value);
              setJumpError(null);
            }}
            disabled={!hasMatrix || !dimensions}
          />
          <label htmlFor="jump-col">Col</label>
          <input
            id="jump-col"
            type="number"
            min={0}
            max={dimensions ? dimensions.width - 1 : undefined}
            step={1}
            className="input-coord"
            value={jumpCol}
            onChange={(e) => {
              setJumpCol(e.target.value);
              setJumpError(null);
            }}
            disabled={!hasMatrix || !dimensions}
          />
          <button type="submit" disabled={!hasMatrix || !dimensions}>
            Select
          </button>
        </div>
        {jumpError ? (
          <p className="editor-error" role="alert">
            {jumpError}
          </p>
        ) : null}
      </form>

      {!selectedCoords || !selectedCell ? (
        <div className="editor-empty">
          <p>
            {hasMatrix
              ? 'Select any cell on the canvas (or enter coordinates above) to edit it.'
              : 'Waiting for canvas data before editing.'}
          </p>
        </div>
      ) : (
        <>
          <h2 className="editor-section__title">
            Selected Cell ({selectedCoords.row}, {selectedCoords.col})
          </h2>

          <CellEditForm
            cellKey={`${selectedCoords.row}:${selectedCoords.col}`}
            cell={selectedCell}
            rememberedStyles={rememberedStyles}
            disabled={isUpdating}
            onRememberStyles={onRememberStyles}
            onSaveCell={(updates) =>
              onUpdateCell(selectedCoords.row, selectedCoords.col, updates)
            }
            onResetCell={() =>
              onResetCell(selectedCoords.row, selectedCoords.col)
            }
          />
        </>
      )}

      {isUpdating ? (
        <p className="editor-status editor-status--pending" role="status">
          Saving change to server…
        </p>
      ) : null}

      {actionFeedback ? (
        <p
          className={
            actionFeedback.type === 'error'
              ? 'editor-status editor-status--error'
              : 'editor-status editor-status--success'
          }
          role={actionFeedback.type === 'error' ? 'alert' : 'status'}
        >
          {actionFeedback.message}
        </p>
      ) : null}
    </aside>
  );
}
