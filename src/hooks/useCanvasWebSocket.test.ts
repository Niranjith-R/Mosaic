import { StrictMode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  INITIAL_RECONNECT_DELAY_MS,
  MAX_RECONNECT_ATTEMPTS,
  MAX_RECONNECT_DELAY_MS,
  useCanvasWebSocket,
} from './useCanvasWebSocket';

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  static instances: MockWebSocket[] = [];

  readonly url: string;
  readyState: number = MockWebSocket.CONNECTING;
  sentMessages: string[] = [];
  closeCalls = 0;

  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    if (this.readyState !== MockWebSocket.OPEN) {
      throw new Error('Socket is not open');
    }
    this.sentMessages.push(data);
  }

  close() {
    this.closeCalls += 1;
    this.readyState = MockWebSocket.CLOSED;
  }

  simulateOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.(new Event('open'));
  }

  simulateMessage(data: unknown) {
    this.onmessage?.(
      new MessageEvent('message', {
        data: typeof data === 'string' ? data : JSON.stringify(data),
      })
    );
  }

  simulateError() {
    this.onerror?.(new Event('error'));
  }

  simulateClose() {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.(new CloseEvent('close'));
  }
}

describe('useCanvasWebSocket', () => {
  const originalWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', MockWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.stubGlobal('WebSocket', originalWebSocket);
    vi.restoreAllMocks();
  });

  it('connects once, tracks status, sends messages only when open, and cleans up on unmount', () => {
    const onCellSelected = vi.fn();
    const onCellUpdated = vi.fn();

    const { result, unmount } = renderHook(() =>
      useCanvasWebSocket({
        url: 'wss://example.test/beta',
        onCellSelected,
        onCellUpdated,
      })
    );

    expect(MockWebSocket.instances).toHaveLength(1);
    const socket = MockWebSocket.instances[0]!;
    expect(socket.url).toBe('wss://example.test/beta');
    expect(result.current.status).toBe('connecting');

    // Cannot send while still connecting
    expect(result.current.sendCellSelected(1, 2)).toBe(false);
    expect(socket.sentMessages).toHaveLength(0);

    act(() => {
      socket.simulateOpen();
    });
    expect(result.current.status).toBe('connected');

    expect(result.current.sendCellSelected(7, 12)).toBe(true);
    expect(JSON.parse(socket.sentMessages[0]!)).toEqual({
      action: 'cell_selected',
      row_id: 7,
      col_id: 12,
    });

    const cellPayload = {
      character: 'A',
      color: '#FF0000',
      background_color: '#FFFFFF',
      font_size: 18,
      font_family: 'Roboto Mono',
    };
    expect(result.current.sendCellUpdated(7, 12, cellPayload)).toBe(true);
    expect(JSON.parse(socket.sentMessages[1]!)).toEqual({
      action: 'cell_updated',
      row_id: 7,
      col_id: 12,
      cell: cellPayload,
    });

    // Incoming events dispatch properly and malformed ones are ignored safely
    act(() => {
      socket.simulateMessage({ type: 'cellSelected', row_id: 2, col_id: 3 });
      socket.simulateMessage({
        type: 'cell_update',
        row_id: 4,
        col_id: 5,
        cell: cellPayload,
      });
      socket.simulateMessage('{bad json');
      socket.simulateMessage({ type: 'unknown', row_id: 1, col_id: 1 });
    });

    expect(onCellSelected).toHaveBeenCalledWith(2, 3);
    expect(onCellUpdated).toHaveBeenCalledWith(4, 5, cellPayload);

    unmount();
    expect(socket.closeCalls).toBe(1);
  });

  it('prevents duplicate active connections under React StrictMode', () => {
    const onCellSelected = vi.fn();

    const { result } = renderHook(
      () =>
        useCanvasWebSocket({
          url: 'wss://example.test/beta',
          onCellSelected,
        }),
      { wrapper: StrictMode }
    );

    expect(MockWebSocket.instances).toHaveLength(2);
    const staleSocket = MockWebSocket.instances[0]!;
    const activeSocket = MockWebSocket.instances[1]!;

    expect(staleSocket.closeCalls).toBe(1);
    expect(staleSocket.onopen).toBeNull();

    act(() => {
      activeSocket.simulateOpen();
      activeSocket.simulateMessage({ type: 'cellSelected', row_id: 1, col_id: 1 });
    });

    expect(result.current.status).toBe('connected');
    expect(onCellSelected).toHaveBeenCalledTimes(1);
  });

  it('reconnects with exponential backoff, resets retry count on open, and clears timers on unmount', () => {
    vi.useFakeTimers();

    const { result, unmount } = renderHook(() =>
      useCanvasWebSocket({ url: 'wss://example.test/beta' })
    );

    const socket1 = MockWebSocket.instances[0]!;
    act(() => {
      socket1.simulateOpen();
    });
    expect(result.current.status).toBe('connected');

    // Unexpected close triggers 1s backoff
    act(() => {
      socket1.simulateClose();
    });
    expect(result.current.status).toBe('reconnecting');
    expect(MockWebSocket.instances).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(INITIAL_RECONNECT_DELAY_MS - 1);
    });
    expect(MockWebSocket.instances).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(MockWebSocket.instances).toHaveLength(2);
    const socket2 = MockWebSocket.instances[1]!;

    // Second close doubles delay to 2s
    act(() => {
      socket2.simulateError();
      socket2.simulateClose();
    });
    expect(result.current.status).toBe('reconnecting');

    act(() => {
      vi.advanceTimersByTime(INITIAL_RECONNECT_DELAY_MS * 2);
    });
    expect(MockWebSocket.instances).toHaveLength(3);
    const socket3 = MockWebSocket.instances[2]!;

    // Successful reconnect resets retry count back to initial delay
    act(() => {
      socket3.simulateOpen();
    });
    expect(result.current.status).toBe('connected');

    act(() => {
      socket3.simulateClose();
    });
    expect(result.current.status).toBe('reconnecting');
    act(() => {
      vi.advanceTimersByTime(INITIAL_RECONNECT_DELAY_MS);
    });
    expect(MockWebSocket.instances).toHaveLength(4);

    // Unmount cancels any pending reconnect timer
    const socket4 = MockWebSocket.instances[3]!;
    act(() => {
      socket4.simulateClose();
    });
    unmount();

    act(() => {
      vi.advanceTimersByTime(MAX_RECONNECT_DELAY_MS);
    });
    expect(MockWebSocket.instances).toHaveLength(4);
  });

  it('stops reconnecting after MAX_RECONNECT_ATTEMPTS and supports manual reconnect', () => {
    vi.useFakeTimers();

    const { result } = renderHook(() =>
      useCanvasWebSocket({ url: 'wss://example.test/beta' })
    );

    for (let attempt = 0; attempt < MAX_RECONNECT_ATTEMPTS; attempt += 1) {
      const latest = MockWebSocket.instances[MockWebSocket.instances.length - 1]!;
      act(() => {
        latest.simulateClose();
      });
      const expectedDelay = Math.min(
        INITIAL_RECONNECT_DELAY_MS * 2 ** attempt,
        MAX_RECONNECT_DELAY_MS
      );
      act(() => {
        vi.advanceTimersByTime(expectedDelay);
      });
    }

    const finalSocket =
      MockWebSocket.instances[MockWebSocket.instances.length - 1]!;
    act(() => {
      finalSocket.simulateClose();
    });
    expect(result.current.status).toBe('error');

    const countBeforeManual = MockWebSocket.instances.length;
    act(() => {
      result.current.reconnect();
    });
    expect(MockWebSocket.instances).toHaveLength(countBeforeManual + 1);
    expect(result.current.status).toBe('reconnecting');
  });

  it('reconnects immediately when tab becomes visible after a drop', () => {
    vi.useFakeTimers();

    const { result } = renderHook(() =>
      useCanvasWebSocket({ url: 'wss://example.test/beta' })
    );

    const socket1 = MockWebSocket.instances[0]!;
    act(() => {
      socket1.simulateOpen();
      socket1.simulateClose();
    });
    expect(result.current.status).toBe('reconnecting');
    expect(MockWebSocket.instances).toHaveLength(1);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(MockWebSocket.instances).toHaveLength(2);
    act(() => {
      MockWebSocket.instances[1]!.simulateOpen();
    });
    expect(result.current.status).toBe('connected');
  });
});
