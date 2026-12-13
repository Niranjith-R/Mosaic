import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { useCanvas } from './hooks/useCanvas';
import { INITIAL_RECONNECT_DELAY_MS } from './hooks/useCanvasWebSocket';
import type { CellData } from './types/canvas';
import { PRESET_COLORS } from './utils/color';
import {
  ALLOWED_FONTS,
  DEFAULT_CELL,
  toCssFontFamily,
  validateFontFamily,
} from './utils/defaults';

function makeRawMatrix(
  height: number,
  width: number,
  override?: (row: number, col: number) => Partial<CellData> | undefined
) {
  return Array.from({ length: height }, (_, row) =>
    Array.from({ length: width }, (_, col) => ({
      ...DEFAULT_CELL,
      ...(override ? override(row, col) : undefined),
    }))
  );
}

function mockMatrixResponse(
  height = 10,
  width = 14,
  matrix = makeRawMatrix(height, width)
) {
  return new Response(
    JSON.stringify({
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ width, height, matrix }),
    }),
    { status: 200 }
  );
}

describe('Mosaic App', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows loading state, reads width and height from GET /matrix, and renders height * width cells', async () => {
    const height = 10;
    const width = 14;
    const matrix = makeRawMatrix(height, width, (r, c) =>
      r === 0 && c === 0 ? { character: 'N', color: '#FF0000' } : undefined
    );
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockMatrixResponse(height, width, matrix));

    render(<App />);

    expect(screen.getByText(/Loading canvas/i)).toBeInTheDocument();
    expect(screen.getByText('Fetching matrix')).toBeInTheDocument();

    const grid = await screen.findByRole('grid');
    expect(grid).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: 'Mosaic' })).toBeInTheDocument();
    expect(
      screen.queryByText(/Collaborative Character Canvas/i)
    ).not.toBeInTheDocument();

    const cells = screen.getAllByRole('gridcell');
    expect(cells).toHaveLength(height * width);
    expect(cells[0]).toHaveTextContent('N');
  });

  it('shows error state without fabricating canvas data and supports retry', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Server error' }), { status: 500 })
      )
      .mockResolvedValueOnce(mockMatrixResponse(6, 8));

    render(<App />);

    expect(await screen.findByText(/Unable to load canvas/i)).toBeInTheDocument();
    expect(screen.getByText('Server error')).toBeInTheDocument();
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    expect(await screen.findByRole('grid')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getAllByRole('gridcell')).toHaveLength(48);
  });

  it('renders font previews, 10 preset colors, custom HSV color wheel, sends one combined PATCH, supports partial PATCH, and resets via PATCH', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      // 1. Initial GET /matrix
      .mockResolvedValueOnce(mockMatrixResponse(10, 14))
      // 2. Single combined PATCH (character + font + color + size + bg)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'OK' }), { status: 200 })
      )
      // 3. Partial PATCH (text color only via HSV wheel sliders)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'OK' }), { status: 200 })
      )
      // 4. PATCH reset
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'OK' }), { status: 200 })
      );

    const { container } = render(<App />);
    await waitFor(() => {
      expect(container.querySelector('[role="grid"]')).not.toBeNull();
    });

    const targetCell = container.querySelector<HTMLButtonElement>(
      'button[data-row="7"][data-col="12"]'
    )!;
    fireEvent.click(targetCell);

    const editor = within(
      container.querySelector<HTMLElement>('aside[aria-label="Cell editor"]')!
    );
    expect(editor.getByText('Selected Cell (7, 12)')).toBeInTheDocument();

    const charInput = editor.getByLabelText<HTMLInputElement>(
      'Character (1 char)'
    );
    expect(charInput.value).toBe('');
    expect(charInput.placeholder).toBe('-');

    // Reject multi-character submission
    fireEvent.change(charInput, { target: { value: 'AB' } });
    fireEvent.click(editor.getByRole('button', { name: 'Save Cell' }));
    expect(
      editor.getByText('A cell can contain exactly one character.')
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Open custom FontPicker and verify each font name is rendered in its own font
    const fontTrigger = editor.getByRole('button', { name: 'Font' });
    fireEvent.click(fontTrigger);
    const fontOptions = editor.getAllByRole('option');
    expect(fontOptions).toHaveLength(ALLOWED_FONTS.length);
    for (const font of ALLOWED_FONTS) {
      const opt = fontOptions.find((el) => el.textContent?.includes(font));
      expect(opt).toBeDefined();
      expect(opt!.style.fontFamily).toBe(toCssFontFamily(font));
    }

    // Select Chewy from FontPicker
    fireEvent.click(fontOptions.find((el) => el.textContent?.includes('Chewy'))!);

    // Verify 10 preset colors exist for Font color & Background color, and pick presets
    const fontPresets = within(
      editor.getByRole('group', { name: 'Font color presets' })
    ).getAllByRole('button');
    expect(fontPresets).toHaveLength(PRESET_COLORS.length);
    fireEvent.click(editor.getByRole('button', { name: 'Font color preset #EF4444' }));

    fireEvent.change(charInput, { target: { value: 'A' } });
    fireEvent.change(editor.getByLabelText(/Font size/i), {
      target: { value: '22' },
    });
    fireEvent.click(
      editor.getByRole('button', { name: 'Background color preset #000000' })
    );

    fireEvent.click(editor.getByRole('button', { name: 'Save Cell' }));

    await waitFor(() => {
      expect(editor.getByText('Updated cell (7, 12).')).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const combinedPatchCall = fetchMock.mock.calls[1]!;
    expect(combinedPatchCall[1]?.method).toBe('PATCH');
    expect(JSON.parse(combinedPatchCall[1]?.body as string)).toEqual({
      row_id: 7,
      col_id: 12,
      character: 'A',
      font_family: 'Chewy',
      color: '#EF4444',
      font_size: 22,
      background_color: '#000000',
    });
    expect(targetCell).toHaveTextContent('A');
    expect(targetCell).toHaveStyle({ color: 'rgb(239, 68, 68)' });

    // Input clears after save and placeholder reflects the cell's new character
    expect(charInput.value).toBe('');
    expect(charInput.placeholder).toBe('A');

    // Open integrated Color Wheel for Font color and adjust Hue, Saturation, Vibrance
    const wheelButtons = editor.getAllByRole('button', { name: 'Color Wheel' });
    fireEvent.click(wheelButtons[0]!);
    fireEvent.change(editor.getByLabelText('Font color Hue'), {
      target: { value: '120' },
    });
    fireEvent.change(editor.getByLabelText('Font color Saturation'), {
      target: { value: '100' },
    });
    fireEvent.change(editor.getByLabelText('Font color Vibrance'), {
      target: { value: '100' },
    });

    fireEvent.click(editor.getByRole('button', { name: 'Save Cell' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    await waitFor(() => {
      expect(editor.getByRole('button', { name: 'Save Cell' })).toBeEnabled();
    });

    const partialPatchCall = fetchMock.mock.calls[2]!;
    expect(JSON.parse(partialPatchCall[1]?.body as string)).toEqual({
      row_id: 7,
      col_id: 12,
      color: '#00FF00',
    });
    expect(targetCell).toHaveTextContent('A');
    expect(targetCell).toHaveStyle({ color: 'rgb(0, 255, 0)' });

    // Reset cell via PATCH with all 5 seeder defaults
    fireEvent.click(editor.getByRole('button', { name: 'Reset Cell' }));

    await waitFor(() => {
      expect(
        editor.getByText('Reset cell (7, 12) to defaults.')
      ).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledTimes(4);
    const resetPatchCall = fetchMock.mock.calls[3]!;
    expect(resetPatchCall[1]?.method).toBe('PATCH');
    expect(JSON.parse(resetPatchCall[1]?.body as string)).toEqual({
      row_id: 7,
      col_id: 12,
      ...DEFAULT_CELL,
    });
    expect(targetCell).toHaveTextContent('-');
  });

  it('does not update cell state when PATCH /cell fails', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockMatrixResponse(8, 10))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 })
      );

    const { container } = render(<App />);
    await waitFor(() => {
      expect(container.querySelector('[role="grid"]')).not.toBeNull();
    });

    const boundaryCell = container.querySelector<HTMLButtonElement>(
      'button[data-row="7"][data-col="9"]'
    )!;
    fireEvent.click(boundaryCell);

    const editor = within(
      container.querySelector<HTMLElement>('aside[aria-label="Cell editor"]')!
    );
    expect(editor.getByText('Selected Cell (7, 9)')).toBeInTheDocument();

    fireEvent.change(editor.getByLabelText('Character (1 char)'), {
      target: { value: 'Z' },
    });
    fireEvent.click(editor.getByRole('button', { name: 'Save Cell' }));

    expect(await editor.findByText('Forbidden')).toBeInTheDocument();
    expect(boundaryCell).toHaveTextContent('-');
  });

  it('preserves row references for untouched rows when updating a single cell (WebSocket-ready)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(mockMatrixResponse(10, 14));

    const { result } = renderHook(() => useCanvas());
    await waitFor(() => {
      expect(result.current.matrix).not.toBeNull();
    });

    const initialMatrix = result.current.matrix!;
    const row0Before = initialMatrix[0];
    const row7Before = initialMatrix[7];

    act(() => {
      result.current.applyCellUpdate(7, 12, { character: 'W' }, 'remote');
    });

    const updatedMatrix = result.current.matrix!;
    expect(updatedMatrix[0]).toBe(row0Before);
    expect(updatedMatrix[7]).not.toBe(row7Before);
    expect(updatedMatrix[7][12].character).toBe('W');
    expect(updatedMatrix[7][11]).toBe(row7Before[11]);

    // Redundant remote update with identical fields preserves matrix reference
    act(() => {
      result.current.applyCellUpdate(7, 12, { character: 'W' }, 'remote');
    });
    expect(result.current.matrix).toBe(updatedMatrix);
  });

  it('validates coordinate bounds against dynamic height/width and lists all allowed fonts', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(mockMatrixResponse(8, 12));

    const { container } = render(<App />);
    await waitFor(() => {
      expect(container.querySelector('[role="grid"]')).not.toBeNull();
    });

    const editor = within(
      container.querySelector<HTMLElement>('aside[aria-label="Cell editor"]')!
    );

    // Reject out-of-bounds coordinate jump against height=8, width=12
    fireEvent.change(editor.getByLabelText('Row'), { target: { value: '8' } });
    fireEvent.change(editor.getByLabelText('Col'), { target: { value: '0' } });
    fireEvent.click(editor.getByRole('button', { name: 'Select' }));
    expect(
      editor.getByText('Row must be 0–7 and Col must be 0–11.')
    ).toBeInTheDocument();

    // Jump to boundary cell (7, 11)
    fireEvent.change(editor.getByLabelText('Row'), { target: { value: '7' } });
    fireEvent.change(editor.getByLabelText('Col'), { target: { value: '11' } });
    fireEvent.click(editor.getByRole('button', { name: 'Select' }));
    expect(editor.getByText('Selected Cell (7, 11)')).toBeInTheDocument();

    expect(validateFontFamily('Bitcount Grid Double ')).toBeNull();
    expect(validateFontFamily('Vast Shadow')).toBeNull();
    expect(validateFontFamily('Courier New')).toMatch(/Unsupported font family/);
  });

  it('uses Everforest as the default theme without a theme button, defaults font vibrance to 100, and keeps custom cell backgrounds', async () => {
    const matrix = makeRawMatrix(6, 8, (r, c) =>
      r === 0 && c === 1 ? { background_color: '#112233' } : undefined
    );
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockMatrixResponse(6, 8, matrix)
    );

    const { container } = render(<App />);
    await waitFor(() => {
      expect(container.querySelector('[role="grid"]')).not.toBeNull();
    });

    expect(
      screen.queryByRole('button', { name: /Refresh Canvas/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Theme/i })
    ).not.toBeInTheDocument();

    const appShell = container.querySelector('.app-shell')!;
    expect(appShell).toHaveAttribute('data-theme', 'everforest');

    // Default-background cell omits inline backgroundColor (inherits theme background),
    // while custom-background cell preserves its custom inline backgroundColor
    const defaultBgCell = container.querySelector<HTMLButtonElement>(
      'button[data-row="0"][data-col="0"]'
    )!;
    const customBgCell = container.querySelector<HTMLButtonElement>(
      'button[data-row="0"][data-col="1"]'
    )!;
    expect(defaultBgCell.style.backgroundColor).toBe('');
    expect(customBgCell.style.backgroundColor).toBe('rgb(17, 34, 51)');

    // Default font color vibrance is 100 on a fresh cell
    fireEvent.click(defaultBgCell);
    const editor = within(
      container.querySelector<HTMLElement>('aside[aria-label="Cell editor"]')!
    );
    fireEvent.click(editor.getAllByRole('button', { name: 'Color Wheel' })[0]!);
    expect(editor.getByText('Vibrance (100%)')).toBeInTheDocument();
  });
});

class IntegrationMockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  static instances: IntegrationMockWebSocket[] = [];

  readonly url: string;
  readyState: number = IntegrationMockWebSocket.CONNECTING;
  sentMessages: string[] = [];

  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    IntegrationMockWebSocket.instances.push(this);
  }

  send(data: string) {
    if (this.readyState !== IntegrationMockWebSocket.OPEN) {
      throw new Error('Socket is not open');
    }
    this.sentMessages.push(data);
  }

  close() {
    this.readyState = IntegrationMockWebSocket.CLOSED;
  }

  simulateOpen() {
    this.readyState = IntegrationMockWebSocket.OPEN;
    this.onopen?.(new Event('open'));
  }

  simulateMessage(data: unknown) {
    this.onmessage?.(
      new MessageEvent('message', {
        data: typeof data === 'string' ? data : JSON.stringify(data),
      })
    );
  }

  simulateClose() {
    this.readyState = IntegrationMockWebSocket.CLOSED;
    this.onclose?.(new CloseEvent('close'));
  }
}

describe('Mosaic WebSocket Integration', () => {
  const originalWebSocket = globalThis.WebSocket;

  afterEach(() => {
    IntegrationMockWebSocket.instances = [];
    vi.useRealTimers();
    vi.stubGlobal('WebSocket', originalWebSocket);
    vi.restoreAllMocks();
  });

  it('tracks WebSocket connection state, broadcasts selection without duplicates, and renders remote selection without overwriting local selection', async () => {
    IntegrationMockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', IntegrationMockWebSocket);
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      mockMatrixResponse(10, 14)
    );

    const { container } = render(<App />);
    await waitFor(() => {
      expect(container.querySelector('[role="grid"]')).not.toBeNull();
    });

    expect(IntegrationMockWebSocket.instances).toHaveLength(1);
    const ws = IntegrationMockWebSocket.instances[0]!;
    expect(screen.getByText('Connecting…')).toBeInTheDocument();

    act(() => {
      ws.simulateOpen();
    });
    expect(screen.getByText('Live')).toBeInTheDocument();

    const cellA = container.querySelector<HTMLButtonElement>(
      'button[data-row="7"][data-col="12"]'
    )!;
    fireEvent.click(cellA);
    expect(ws.sentMessages).toHaveLength(1);
    expect(JSON.parse(ws.sentMessages[0]!)).toEqual({
      action: 'cell_selected',
      row_id: 7,
      col_id: 12,
    });

    // Clicking the already-selected cell again must not re-broadcast
    fireEvent.click(cellA);
    expect(ws.sentMessages).toHaveLength(1);

    // Receiving remote cellSelected highlights target cell without changing local selection
    act(() => {
      ws.simulateMessage({ type: 'cellSelected', row_id: 2, col_id: 4 });
    });

    const remoteCell = container.querySelector<HTMLButtonElement>(
      'button[data-row="2"][data-col="4"]'
    )!;
    expect(remoteCell).toHaveAttribute('data-remote-selected', 'true');
    expect(remoteCell).toHaveClass('canvas-cell--remote-selected');
    expect(remoteCell).toHaveAttribute('aria-selected', 'false');
    expect(cellA).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Selected Cell (7, 12)')).toBeInTheDocument();

    // Out-of-bounds remote selection is safely ignored
    act(() => {
      ws.simulateMessage({ type: 'cellSelected', row_id: 99, col_id: 99 });
    });
    expect(remoteCell).toHaveAttribute('data-remote-selected', 'true');
  });

  it('broadcasts cell_updated only after HTTP PATCH succeeds and applies incoming cell_update events without re-fetching', async () => {
    IntegrationMockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', IntegrationMockWebSocket);
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockMatrixResponse(10, 14))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'OK' }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 })
      );

    const { container } = render(<App />);
    await waitFor(() => {
      expect(container.querySelector('[role="grid"]')).not.toBeNull();
    });

    const ws = IntegrationMockWebSocket.instances[0]!;
    act(() => {
      ws.simulateOpen();
    });

    const targetCell = container.querySelector<HTMLButtonElement>(
      'button[data-row="7"][data-col="12"]'
    )!;
    fireEvent.click(targetCell);

    const editor = within(
      container.querySelector<HTMLElement>('aside[aria-label="Cell editor"]')!
    );
    fireEvent.change(editor.getByLabelText('Character (1 char)'), {
      target: { value: 'A' },
    });
    fireEvent.click(
      editor.getByRole('button', { name: 'Font color preset #EF4444' })
    );
    fireEvent.click(editor.getByRole('button', { name: 'Save Cell' }));

    await waitFor(() => {
      expect(editor.getByText('Updated cell (7, 12).')).toBeInTheDocument();
    });

    // 1: cell_selected, 2: cell_updated
    expect(ws.sentMessages).toHaveLength(2);
    expect(JSON.parse(ws.sentMessages[1]!)).toEqual({
      action: 'cell_updated',
      row_id: 7,
      col_id: 12,
      cell: {
        character: 'A',
        color: '#EF4444',
        background_color: DEFAULT_CELL.background_color,
        font_size: DEFAULT_CELL.font_size,
        font_family: DEFAULT_CELL.font_family,
      },
    });

    // Failed PATCH must NOT broadcast cell_updated
    fireEvent.change(editor.getByLabelText('Character (1 char)'), {
      target: { value: 'Z' },
    });
    fireEvent.click(editor.getByRole('button', { name: 'Save Cell' }));
    expect(await editor.findByText('Forbidden')).toBeInTheDocument();
    expect(ws.sentMessages).toHaveLength(2);

    // Incoming remote cell_update updates only the target cell and triggers no fetch or ws.send
    const fetchCountBeforeRemote = fetchMock.mock.calls.length;
    act(() => {
      ws.simulateMessage({
        type: 'cell_update',
        row_id: 1,
        col_id: 3,
        cell: {
          character: 'Q',
          color: '#00FF00',
          background_color: '#112233',
          font_size: 20,
          font_family: 'Chewy',
        },
      });
      // Malformed JSON and unknown events do not crash
      ws.simulateMessage('{invalid');
      ws.simulateMessage({ type: 'unknown_event', row_id: 1, col_id: 3 });
    });

    const remoteUpdatedCell = container.querySelector<HTMLButtonElement>(
      'button[data-row="1"][data-col="3"]'
    )!;
    expect(remoteUpdatedCell).toHaveTextContent('Q');
    expect(remoteUpdatedCell).toHaveStyle({
      color: 'rgb(0, 255, 0)',
      backgroundColor: 'rgb(17, 34, 51)',
    });
    expect(targetCell).toHaveTextContent('A');
    expect(fetchMock).toHaveBeenCalledTimes(fetchCountBeforeRemote);
    expect(ws.sentMessages).toHaveLength(2);
  });

  it('reconnects automatically after network drop and keeps HTTP updates working while disconnected', async () => {
    IntegrationMockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', IntegrationMockWebSocket);
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockMatrixResponse(8, 10))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'OK' }), { status: 200 })
      );

    const { container } = render(<App />);
    await waitFor(() => {
      expect(container.querySelector('[role="grid"]')).not.toBeNull();
    });

    const ws1 = IntegrationMockWebSocket.instances[0]!;
    act(() => {
      ws1.simulateOpen();
    });
    expect(screen.getByText('Live')).toBeInTheDocument();

    // Simulate network drop before switching to fake timers for backoff
    vi.useFakeTimers();
    act(() => {
      ws1.simulateClose();
    });
    expect(screen.getByText('Reconnecting…')).toBeInTheDocument();

    // HTTP PATCH still works while WebSocket is disconnected
    const cell = container.querySelector<HTMLButtonElement>(
      'button[data-row="0"][data-col="0"]'
    )!;
    fireEvent.click(cell);
    const editor = within(
      container.querySelector<HTMLElement>('aside[aria-label="Cell editor"]')!
    );
    fireEvent.change(editor.getByLabelText('Character (1 char)'), {
      target: { value: 'K' },
    });
    await act(async () => {
      fireEvent.click(editor.getByRole('button', { name: 'Save Cell' }));
    });
    expect(editor.getByText('Updated cell (0, 0).')).toBeInTheDocument();
    expect(cell).toHaveTextContent('K');

    // Reconnection completes after initial backoff delay
    act(() => {
      vi.advanceTimersByTime(INITIAL_RECONNECT_DELAY_MS);
    });
    expect(IntegrationMockWebSocket.instances).toHaveLength(2);
    const ws2 = IntegrationMockWebSocket.instances[1]!;
    act(() => {
      ws2.simulateOpen();
    });
    expect(screen.getByText('Live')).toBeInTheDocument();
  });
});

function stubMobileMatchMedia(matches: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mql = {
    matches,
    media: '(max-width: 900px)',
    onchange: null,
    addEventListener: (_: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners.add(cb);
    },
    removeEventListener: (_: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners.delete(cb);
    },
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  };

  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn().mockReturnValue(mql),
  });

  return mql;
}

describe('Mosaic Mobile Responsive Drawer', () => {
  const originalMatchMedia = window.matchMedia;
  const originalWebSocket = globalThis.WebSocket;

  afterEach(() => {
    IntegrationMockWebSocket.instances = [];
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: originalMatchMedia,
    });
    vi.stubGlobal('WebSocket', originalWebSocket);
    vi.restoreAllMocks();
  });

  it('keeps the matrix unobstructed initially, opens drawer on cell tap, closes on submit, and returns focus to the matrix', async () => {
    stubMobileMatchMedia(true);
    IntegrationMockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', IntegrationMockWebSocket);
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockMatrixResponse(10, 14))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'OK' }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 })
      );

    const { container } = render(<App />);
    await waitFor(() => {
      expect(container.querySelector('[role="grid"]')).not.toBeNull();
    });

    // On mobile, editor panel is hidden until user taps a cell
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      container.querySelector('aside[aria-label="Cell editor"]')
    ).toBeNull();

    const targetCell = container.querySelector<HTMLButtonElement>(
      'button[data-row="7"][data-col="12"]'
    )!;
    fireEvent.click(targetCell);

    // Drawer opens for the tapped cell
    const drawer = screen.getByRole('dialog', { name: 'Cell editor drawer' });
    expect(drawer).toBeInTheDocument();
    const drawerScope = within(drawer);
    expect(drawerScope.getByText('Selected Cell (7, 12)')).toBeInTheDocument();

    fireEvent.change(drawerScope.getByLabelText('Character (1 char)'), {
      target: { value: 'M' },
    });
    fireEvent.click(drawerScope.getByRole('button', { name: 'Save Cell' }));

    // After submit succeeds, drawer closes and focus returns to the cell on the matrix
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(targetCell).toHaveTextContent('M');
    expect(targetCell).toHaveFocus();

    // Tapping the same already-selected cell again reopens the drawer
    fireEvent.click(targetCell);
    const reopened = screen.getByRole('dialog', { name: 'Cell editor drawer' });
    const reopenedScope = within(reopened);

    // Failed PATCH keeps drawer open so error feedback remains visible
    fireEvent.change(reopenedScope.getByLabelText('Character (1 char)'), {
      target: { value: 'X' },
    });
    fireEvent.click(reopenedScope.getByRole('button', { name: 'Save Cell' }));
    expect(await reopenedScope.findByText('Forbidden')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Closing via Close button returns focus back to the matrix cell
    fireEvent.click(
      reopenedScope.getByRole('button', { name: 'Close cell editor' })
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(targetCell).toHaveFocus();
  });

  it('remembers previous customizations on desktop and across mobile drawer cycles when clicking a new cell', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockMatrixResponse(10, 14))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'OK' }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'OK' }), { status: 200 })
      );

    const { container } = render(<App />);
    await waitFor(() => {
      expect(container.querySelector('[role="grid"]')).not.toBeNull();
    });

    const firstCell = container.querySelector<HTMLButtonElement>(
      'button[data-row="2"][data-col="3"]'
    )!;
    fireEvent.click(firstCell);

    const editor = within(
      container.querySelector<HTMLElement>('aside[aria-label="Cell editor"]')!
    );

    // Customize font, size, text color, and background color on first cell
    fireEvent.click(editor.getByRole('button', { name: 'Font' }));
    fireEvent.click(
      editor.getAllByRole('option').find((el) => el.textContent?.includes('Chewy'))!
    );
    fireEvent.change(editor.getByLabelText(/Font size/i), {
      target: { value: '24' },
    });
    fireEvent.click(
      editor.getByRole('button', { name: 'Font color preset #EF4444' })
    );
    fireEvent.click(
      editor.getByRole('button', { name: 'Background color preset #000000' })
    );
    fireEvent.change(editor.getByLabelText('Character (1 char)'), {
      target: { value: 'P' },
    });
    fireEvent.click(editor.getByRole('button', { name: 'Save Cell' }));

    await waitFor(() => {
      expect(editor.getByText('Updated cell (2, 3).')).toBeInTheDocument();
    });

    // Click a brand new untouched cell (4, 5): previous customizations are pre-loaded
    const secondCell = container.querySelector<HTMLButtonElement>(
      'button[data-row="4"][data-col="5"]'
    )!;
    fireEvent.click(secondCell);

    expect(editor.getByRole('button', { name: 'Font' })).toHaveTextContent(
      'Chewy'
    );
    expect(editor.getByLabelText<HTMLInputElement>(/Font size/i).value).toBe('24');
    expect(editor.getByLabelText('Live cell preview')).toHaveStyle({
      color: 'rgb(239, 68, 68)',
      backgroundColor: 'rgb(0, 0, 0)',
    });
    expect(
      editor.getByLabelText<HTMLInputElement>('Character (1 char)').value
    ).toBe('');

    // Submitting immediately on the new cell applies all remembered styles
    fireEvent.change(editor.getByLabelText('Character (1 char)'), {
      target: { value: 'R' },
    });
    fireEvent.click(editor.getByRole('button', { name: 'Save Cell' }));

    await waitFor(() => {
      expect(editor.getByText('Updated cell (4, 5).')).toBeInTheDocument();
    });

    const secondPatchBody = JSON.parse(
      fetchMock.mock.calls[2]![1]!.body as string
    );
    expect(secondPatchBody).toEqual({
      row_id: 4,
      col_id: 5,
      character: 'R',
      font_family: 'Chewy',
      font_size: 24,
      color: '#EF4444',
      background_color: '#000000',
    });
  });

  it('remembers previous customizations across mobile drawer unmount/remount cycles', async () => {
    stubMobileMatchMedia(true);
    IntegrationMockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', IntegrationMockWebSocket);
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mockMatrixResponse(10, 14))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'OK' }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'OK' }), { status: 200 })
      );

    const { container } = render(<App />);
    await waitFor(() => {
      expect(container.querySelector('[role="grid"]')).not.toBeNull();
    });

    // Tap cell (1, 1), customize styles, save -> drawer closes
    fireEvent.click(
      container.querySelector<HTMLButtonElement>('button[data-row="1"][data-col="1"]')!
    );
    const drawer1 = within(
      screen.getByRole('dialog', { name: 'Cell editor drawer' })
    );
    fireEvent.click(
      drawer1.getByRole('button', { name: 'Font color preset #3B82F6' })
    );
    fireEvent.change(drawer1.getByLabelText(/Font size/i), {
      target: { value: '20' },
    });
    fireEvent.click(drawer1.getByRole('button', { name: 'Save Cell' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Tap a new cell (3, 6) -> drawer opens with previous customizations pre-loaded
    fireEvent.click(
      container.querySelector<HTMLButtonElement>('button[data-row="3"][data-col="6"]')!
    );
    const drawer2 = within(
      screen.getByRole('dialog', { name: 'Cell editor drawer' })
    );
    expect(drawer2.getByLabelText<HTMLInputElement>(/Font size/i).value).toBe(
      '20'
    );
    expect(drawer2.getByLabelText('Live cell preview')).toHaveStyle({
      color: 'rgb(59, 130, 246)',
    });

    // Can immediately submit without re-picking styles
    fireEvent.click(drawer2.getByRole('button', { name: 'Save Cell' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(JSON.parse(fetchMock.mock.calls[2]![1]!.body as string)).toEqual({
      row_id: 3,
      col_id: 6,
      color: '#3B82F6',
      font_size: 20,
    });
  });
});
