import { useEffect } from 'react';
import { Canvas } from './components/Canvas/Canvas';
import { CellEditor } from './components/Editor/CellEditor';
import { useCanvas } from './hooks/useCanvas';
import { DEFAULT_THEME } from './utils/themes';
import './App.css';

export function App() {
  const {
    matrix,
    dimensions,
    selectedCoords,
    selectedCell,
    isLoading,
    loadError,
    isUpdating,
    actionFeedback,
    reloadMatrix,
    selectCell,
    updateCell,
    resetCell,
  } = useCanvas();

  useEffect(() => {
    document.documentElement.dataset.theme = DEFAULT_THEME;
  }, []);

  return (
    <div className="app-shell" data-theme={DEFAULT_THEME}>
      <header className="app-header">
        <div className="app-header__title">
          <h1>Mosaic</h1>
        </div>
      </header>

      <main className="app-main">
        <Canvas
          matrix={matrix}
          dimensions={dimensions}
          selectedCoords={selectedCoords}
          isLoading={isLoading}
          loadError={loadError}
          onSelectCell={selectCell}
          onRetry={() => void reloadMatrix()}
        />
        <CellEditor
          dimensions={dimensions}
          selectedCoords={selectedCoords}
          selectedCell={selectedCell}
          hasMatrix={matrix !== null}
          isUpdating={isUpdating}
          actionFeedback={actionFeedback}
          onSelectCoordinates={selectCell}
          onUpdateCell={updateCell}
          onResetCell={resetCell}
        />
      </main>
    </div>
  );
}

export default App;
