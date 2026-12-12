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
