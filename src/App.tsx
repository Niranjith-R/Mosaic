import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from './components/Canvas/Canvas';
import { CellEditor } from './components/Editor/CellEditor';
import { useCanvas } from './hooks/useCanvas';
import { useIsMobile } from './hooks/useIsMobile';
import type {
  CellCoordinates,
  CellStyleCustomizations,
  CellUpdateFields,
  WebSocketStatus,
} from './types/canvas';
import { DEFAULT_THEME } from './utils/themes';
import './App.css';

const WS_STATUS_LABELS: Record<WebSocketStatus, string> = {
  connecting: 'Connecting…',
  connected: 'Live',
  reconnecting: 'Reconnecting…',
  disconnected: 'Disconnected',
  error: 'Connection error',
};

export function App() {
  const {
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
    reloadMatrix,
    selectCell,
    updateCell,
    resetCell,
  } = useCanvas();

  const isMobile = useIsMobile();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [rememberedStyles, setRememberedStyles] =
    useState<CellStyleCustomizations | null>(null);

  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const wasDrawerOpenRef = useRef(false);
  const lastEditedCoordsRef = useRef<CellCoordinates | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = DEFAULT_THEME;
  }, []);

  useEffect(() => {
    if (selectedCoords) {
      lastEditedCoordsRef.current = selectedCoords;
    }
  }, [selectedCoords]);

  useEffect(() => {
    if (!isMobile) {
      setIsDrawerOpen(false);
    }
  }, [isMobile]);

  useEffect(() => {
    if (isMobile && isDrawerOpen) {
      drawerRef.current?.focus();
    }
  }, [isDrawerOpen, isMobile]);

  useEffect(() => {
    const wasOpen = wasDrawerOpenRef.current;
    wasDrawerOpenRef.current = isDrawerOpen;

    if (wasOpen && !isDrawerOpen && isMobile) {
      const coords = lastEditedCoordsRef.current ?? selectedCoords;
      if (coords) {
        const targetCell =
          canvasContainerRef.current?.querySelector<HTMLButtonElement>(
            `button[data-row="${coords.row}"][data-col="${coords.col}"]`
          );
        targetCell?.focus();
      }
    }
  }, [isDrawerOpen, isMobile, selectedCoords]);

  useEffect(() => {
    if (!isMobile || !isDrawerOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isUpdating) {
        setIsDrawerOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDrawerOpen, isMobile, isUpdating]);

  const handleActivateCell = useCallback(
    (row: number, col: number) => {
      if (!isMobile) {
        return;
      }
      lastEditedCoordsRef.current = { row, col };
      setIsDrawerOpen(true);
    },
    [isMobile]
  );

  const handleUpdateCell = useCallback(
    async (
      row: number,
      col: number,
      updates: CellUpdateFields
    ): Promise<boolean> => {
      const saved = await updateCell(row, col, updates);
      if (saved && isMobile) {
        lastEditedCoordsRef.current = { row, col };
        setIsDrawerOpen(false);
      }
      return saved;
    },
    [isMobile, updateCell]
  );

  const handleResetCell = useCallback(
    async (row: number, col: number): Promise<boolean> => {
      const reset = await resetCell(row, col);
      if (reset && isMobile) {
        lastEditedCoordsRef.current = { row, col };
        setIsDrawerOpen(false);
      }
      return reset;
    },
    [isMobile, resetCell]
  );

  const editorProps = {
    dimensions,
    selectedCoords,
    selectedCell,
    rememberedStyles,
    hasMatrix: matrix !== null,
    isUpdating,
    actionFeedback,
    onRememberStyles: setRememberedStyles,
    onSelectCoordinates: selectCell,
    onUpdateCell: handleUpdateCell,
    onResetCell: handleResetCell,
  };

  return (
    <div className="app-shell" data-theme={DEFAULT_THEME}>
      <header className="app-header">
        <div className="app-header__title">
          <h1>Mosaic</h1>
        </div>
        <div
          className={`ws-status ws-status--${wsStatus}`}
          role="status"
          aria-live="polite"
          aria-label={`WebSocket status: ${WS_STATUS_LABELS[wsStatus]}`}
        >
          <span className="ws-status__dot" aria-hidden="true" />
          <span className="ws-status__label">{WS_STATUS_LABELS[wsStatus]}</span>
          {wsStatus === 'error' || wsStatus === 'disconnected' ? (
            <button
              type="button"
              className="ws-status__reconnect"
              onClick={reconnectWebSocket}
            >
              Reconnect
            </button>
          ) : null}
        </div>
      </header>

      <main className="app-main">
        <Canvas
          matrix={matrix}
          dimensions={dimensions}
          selectedCoords={selectedCoords}
          remoteSelectedCoords={remoteSelectedCoords}
          isLoading={isLoading}
          loadError={loadError}
          containerRef={canvasContainerRef}
          onSelectCell={selectCell}
          onActivateCell={handleActivateCell}
          onRetry={() => void reloadMatrix()}
        />
        {!isMobile ? <CellEditor {...editorProps} /> : null}
      </main>

      {isMobile && isDrawerOpen ? (
        <div
          className="editor-drawer-backdrop"
          onClick={() => {
            if (!isUpdating) {
              setIsDrawerOpen(false);
            }
          }}
        >
          <div
            ref={drawerRef}
            className="editor-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Cell editor drawer"
            tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="editor-drawer__header">
              <div className="editor-drawer__handle" aria-hidden="true" />
              <div className="editor-drawer__bar">
                <span className="editor-drawer__title">
                  {selectedCoords
                    ? `Cell (${selectedCoords.row}, ${selectedCoords.col})`
                    : 'Cell Editor'}
                </span>
                <button
                  type="button"
                  className="editor-drawer__close"
                  aria-label="Close cell editor"
                  disabled={isUpdating}
                  onClick={() => setIsDrawerOpen(false)}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M4 4L12 12M12 4L4 12"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>
            </div>
            <CellEditor {...editorProps} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default App;
