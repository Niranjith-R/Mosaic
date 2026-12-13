import { describe, expect, it } from 'vitest';
import {
  getWebSocketUrl,
  parseCellUpdateFields,
  parseServerWebSocketMessage,
} from './websocket';

describe('websocket service', () => {
  it('resolves the configured WebSocket URL', () => {
    expect(getWebSocketUrl()).toMatch(/^wss?:\/\//);
  });

  it('parses valid cellSelected events', () => {
    expect(
      parseServerWebSocketMessage(
        JSON.stringify({ type: 'cellSelected', row_id: 7, col_id: 12 })
      )
    ).toEqual({
      type: 'cellSelected',
      row_id: 7,
      col_id: 12,
    });
  });

  it('parses valid cell_update events', () => {
    expect(
      parseServerWebSocketMessage(
        JSON.stringify({
          type: 'cell_update',
          row_id: 3,
          col_id: 5,
          cell: {
            character: 'A',
            color: '#FF0000',
            background_color: '#FFFFFF',
            font_size: 18,
            font_family: 'Roboto Mono',
          },
        })
      )
    ).toEqual({
      type: 'cell_update',
      row_id: 3,
      col_id: 5,
      cell: {
        character: 'A',
        color: '#FF0000',
        background_color: '#FFFFFF',
        font_size: 18,
        font_family: 'Roboto Mono',
      },
    });
  });

  it('returns null safely for malformed JSON, unknown types, and invalid coordinates', () => {
    expect(parseServerWebSocketMessage('{invalid json')).toBeNull();
    expect(parseServerWebSocketMessage(12345)).toBeNull();
    expect(parseServerWebSocketMessage('[]')).toBeNull();
    expect(
      parseServerWebSocketMessage(
        JSON.stringify({ type: 'unknownEvent', row_id: 0, col_id: 0 })
      )
    ).toBeNull();
    expect(
      parseServerWebSocketMessage(
        JSON.stringify({ type: 'cellSelected', row_id: -1, col_id: 0 })
      )
    ).toBeNull();
    expect(
      parseServerWebSocketMessage(
        JSON.stringify({ type: 'cellSelected', row_id: 1.5, col_id: 0 })
      )
    ).toBeNull();
    expect(
      parseServerWebSocketMessage(
        JSON.stringify({ type: 'cell_update', row_id: 1, col_id: 1, cell: {} })
      )
    ).toBeNull();
    expect(parseCellUpdateFields(null)).toBeNull();
  });
});
