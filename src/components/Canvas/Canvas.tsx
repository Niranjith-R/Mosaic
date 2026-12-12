import type {
  CanvasDimensions,
  CellCoordinates,
  CellMatrix,
} from '../../types/canvas';
import { CanvasGrid } from './CanvasGrid';
import './Canvas.css';

interface CanvasProps {
  matrix: CellMatrix | null;
  dimensions: CanvasDimensions | null;
  selectedCoords: CellCoordinates | null;
  isLoading: boolean;
  loadError: string | null;
  onSelectCell: (row: number, col: number) => void;
  onRetry: () => void;
}

export function Canvas({
  matrix,
  dimensions,
  selectedCoords,
  isLoading,
  loadError,
  onSelectCell,
  onRetry,
}: CanvasProps) {
  if (isLoading && !matrix) {
    return (
      <section className="canvas-state" aria-busy="true" aria-live="polite">
        <p className="canvas-state__title">Loading canvas…</p>
        <p className="canvas-state__subtitle">Fetching matrix</p>
      </section>
    );
  }

  if (loadError && !matrix) {
    return (
      <section className="canvas-state canvas-state--error" role="alert">
        <p className="canvas-state__title">Unable to load canvas</p>
        <p className="canvas-state__message">{loadError}</p>
        <button type="button" className="btn-retry" onClick={onRetry}>
          Retry
        </button>
      </section>
    );
  }

  if (!matrix || !dimensions) {
    return (
      <section className="canvas-state" role="status">
        <p className="canvas-state__title">No canvas data available.</p>
        <button type="button" className="btn-retry" onClick={onRetry}>
          Load Canvas
        </button>
      </section>
    );
  }

  return (
    <div className="canvas-container">
      {loadError ? (
        <div className="canvas-banner canvas-banner--error" role="alert">
          <span>Refresh failed: {loadError}</span>
          <button type="button" onClick={onRetry}>
            Retry
          </button>
        </div>
      ) : null}
      <CanvasGrid
        matrix={matrix}
        dimensions={dimensions}
        selectedCoords={selectedCoords}
        onSelectCell={onSelectCell}
      />
    </div>
  );
}
