export interface CellData {
  character: string;
  color: string;
  background_color: string;
  font_size: number;
  font_family: string;
}

export type CellMatrix = CellData[][];

export interface CanvasDimensions {
  width: number;
  height: number;
}

export interface MatrixPayload extends CanvasDimensions {
  matrix: CellMatrix;
}

export interface CellCoordinates {
  row: number;
  col: number;
}

export type CellUpdateFields = Partial<CellData>;

export interface PatchCellRequest extends CellUpdateFields {
  row_id: number;
  col_id: number;
}

export type CellUpdateSource = 'local' | 'remote';

export interface CellUpdateEvent {
  row: number;
  col: number;
  updates: CellUpdateFields;
  source: CellUpdateSource;
}

export interface ActionFeedback {
  type: 'success' | 'error';
  message: string;
}
