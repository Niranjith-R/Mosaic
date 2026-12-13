import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getWebSocketUrl,
  parseServerWebSocketMessage,
} from '../services/websocket';
import type {
  CellData,
  CellUpdateFields,
  OutgoingWebSocketMessage,
  WebSocketStatus,
} from '../types/canvas';

export const INITIAL_RECONNECT_DELAY_MS = 250;
export const MAX_RECONNECT_DELAY_MS = 30000;
export const MAX_RECONNECT_ATTEMPTS = 12;

export interface UseCanvasWebSocketOptions {
  url?: string;
  enabled?: boolean;
  onCellSelected?: (rowId: number, colId: number) => void;
  onCellUpdated?: (
    rowId: number,
    colId: number,
    cell: CellUpdateFields
  ) => void;
}

export interface UseCanvasWebSocketResult {
  status: WebSocketStatus;
  sendMessage: (message: OutgoingWebSocketMessage) => boolean;
  sendCellSelected: (rowId: number, colId: number) => boolean;
  sendCellUpdated: (rowId: number, colId: number, cell: CellData) => boolean;
  reconnect: () => void;
}

/**
 * Manages a single shared WebSocket connection for Mosaic, including
 * exponential-backoff reconnection, safe JSON parsing, and StrictMode cleanup.
 */
export function useCanvasWebSocket(
  options: UseCanvasWebSocketOptions = {}
): UseCanvasWebSocketResult {
  const { url, enabled = true, onCellSelected, onCellUpdated } = options;
  const resolvedUrl = url ?? getWebSocketUrl();

  const [status, setStatus] = useState<WebSocketStatus>(() =>
    enabled && typeof WebSocket !== 'undefined' ? 'connecting' : 'disconnected'
  );

  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const manualReconnectRef = useRef<(() => void) | null>(null);

  const callbacksRef = useRef({ onCellSelected, onCellUpdated });
  useEffect(() => {
    callbacksRef.current = { onCellSelected, onCellUpdated };
  }, [onCellSelected, onCellUpdated]);

  useEffect(() => {
    if (!enabled || typeof WebSocket === 'undefined' || !resolvedUrl) {
      setStatus('disconnected');
      return;
    }

    let isDisposed = false;

    const clearReconnectTimer = () => {
      if (reconnectTimerRef.current !== null) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };

    const scheduleReconnect = () => {
      if (isDisposed || reconnectTimerRef.current !== null) {
        return;
      }

      if (reconnectAttemptRef.current >= MAX_RECONNECT_ATTEMPTS) {
        setStatus('error');
        return;
      }

      const delay = Math.min(
        INITIAL_RECONNECT_DELAY_MS * 2 ** reconnectAttemptRef.current,
        MAX_RECONNECT_DELAY_MS
      );
      reconnectAttemptRef.current += 1;
      setStatus('reconnecting');

      reconnectTimerRef.current = setTimeout(() => {
        reconnectTimerRef.current = null;
        connect(true);
      }, delay);
    };

    const connect = (isReconnectAttempt: boolean) => {
      if (isDisposed) {
        return;
      }

      clearReconnectTimer();

      const existing = socketRef.current;
      if (
        existing &&
        (existing.readyState === WebSocket.CONNECTING ||
          existing.readyState === WebSocket.OPEN)
      ) {
        return;
      }

      setStatus(isReconnectAttempt ? 'reconnecting' : 'connecting');

      let ws: WebSocket;
      try {
        ws = new WebSocket(resolvedUrl);
      } catch {
        setStatus('error');
        scheduleReconnect();
        return;
      }

      socketRef.current = ws;

      ws.onopen = () => {
        if (isDisposed || socketRef.current !== ws) {
          return;
        }
        reconnectAttemptRef.current = 0;
        clearReconnectTimer();
        setStatus('connected');
      };

      ws.onmessage = (event: MessageEvent) => {
        if (isDisposed || socketRef.current !== ws) {
          return;
        }
        const parsed = parseServerWebSocketMessage(event.data);
        if (!parsed) {
          return;
        }
        if (parsed.type === 'cellSelected') {
          callbacksRef.current.onCellSelected?.(parsed.row_id, parsed.col_id);
        } else if (parsed.type === 'cell_update') {
          callbacksRef.current.onCellUpdated?.(
            parsed.row_id,
            parsed.col_id,
            parsed.cell
          );
        }
      };

      ws.onerror = () => {
        if (isDisposed || socketRef.current !== ws) {
          return;
        }
        setStatus('error');
      };

      ws.onclose = () => {
        if (isDisposed || socketRef.current !== ws) {
          return;
        }
        socketRef.current = null;
        scheduleReconnect();
      };
    };

    const triggerReconnect = () => {
      if (isDisposed) {
        return;
      }
      const existing = socketRef.current;
      if (
        existing &&
        (existing.readyState === WebSocket.CONNECTING ||
          existing.readyState === WebSocket.OPEN)
      ) {
        return;
      }
      reconnectAttemptRef.current = 0;
      clearReconnectTimer();
      connect(true);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerReconnect();
      }
    };

    manualReconnectRef.current = triggerReconnect;
    window.addEventListener('online', triggerReconnect);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    connect(false);

    return () => {
      isDisposed = true;
      manualReconnectRef.current = null;
      window.removeEventListener('online', triggerReconnect);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearReconnectTimer();

      const ws = socketRef.current;
      socketRef.current = null;
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        if (
          ws.readyState === WebSocket.CONNECTING ||
          ws.readyState === WebSocket.OPEN
        ) {
          try {
            ws.close();
          } catch {
            // Ignore close errors during unmount cleanup.
          }
        }
      }
    };
  }, [enabled, resolvedUrl]);

  const sendMessage = useCallback((message: OutgoingWebSocketMessage): boolean => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return false;
    }

    try {
      ws.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }, []);

  const sendCellSelected = useCallback(
    (rowId: number, colId: number): boolean =>
      sendMessage({
        action: 'cell_selected',
        row_id: rowId,
        col_id: colId,
      }),
    [sendMessage]
  );

  const sendCellUpdated = useCallback(
    (rowId: number, colId: number, cell: CellData): boolean =>
      sendMessage({
        action: 'cell_updated',
        row_id: rowId,
        col_id: colId,
        cell,
      }),
    [sendMessage]
  );

  const reconnect = useCallback(() => {
    manualReconnectRef.current?.();
  }, []);

  return {
    status,
    sendMessage,
    sendCellSelected,
    sendCellUpdated,
    reconnect,
  };
}
