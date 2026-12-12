import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { CellData, CellUpdateFields } from '../../types/canvas';
import {
  DEFAULT_CELL,
  FONT_FAMILY_OPTIONS,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  diffCellProperties,
  isValidHexColor,
  toCssFontFamily,
  validateCharacter,
  validateFontFamily,
  validateFontSize,
  validateHexColor,
} from '../../utils/defaults';
import { ColorPicker } from './ColorPicker';
import { FontPicker } from './FontPicker';

interface CellEditFormProps {
  cellKey: string;
  cell: CellData;
  disabled: boolean;
  onSaveCell: (updates: CellUpdateFields) => Promise<boolean>;
  onResetCell: () => Promise<boolean>;
}

function getAllowedFontOrDefault(fontFamily: string): string {
  return FONT_FAMILY_OPTIONS.includes(fontFamily)
    ? fontFamily
    : DEFAULT_CELL.font_family;
}

export function CellEditForm({
  cellKey,
  cell,
  disabled,
  onSaveCell,
  onResetCell,
}: CellEditFormProps) {
  const [character, setCharacter] = useState<string>('');
  const [fontFamily, setFontFamily] = useState<string>(() =>
    getAllowedFontOrDefault(cell.font_family)
  );
  const [color, setColor] = useState<string>(cell.color);
  const [fontSizeInput, setFontSizeInput] = useState<string>(
    String(cell.font_size)
  );
  const [backgroundColor, setBackgroundColor] = useState<string>(
    cell.background_color
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const prevKeyRef = useRef<string>(cellKey);
  const prevCellRef = useRef<CellData>(cell);

  useEffect(() => {
    const keyChanged = prevKeyRef.current !== cellKey;
    const prev = prevCellRef.current;

    if (keyChanged) {
      setCharacter('');
      setValidationError(null);
    }
    if (keyChanged || prev.font_family !== cell.font_family) {
      setFontFamily(getAllowedFontOrDefault(cell.font_family));
    }
    if (keyChanged || prev.color !== cell.color) {
      setColor(cell.color);
    }
    if (keyChanged || prev.font_size !== cell.font_size) {
      setFontSizeInput(String(cell.font_size));
    }
    if (keyChanged || prev.background_color !== cell.background_color) {
      setBackgroundColor(cell.background_color);
    }

    prevKeyRef.current = cellKey;
    prevCellRef.current = cell;
  }, [cellKey, cell]);

  const previewChar = character.length > 0 ? character : cell.character;
  const parsedFontSize = Number(fontSizeInput);
  const previewFontSize =
    Number.isFinite(parsedFontSize) && parsedFontSize > 0
      ? parsedFontSize
      : cell.font_size;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (character.length > 0) {
      const charErr = validateCharacter(character);
      if (charErr) {
        setValidationError(charErr);
        return;
      }
    }

    const fontErr = validateFontFamily(fontFamily);
    if (fontErr) {
      setValidationError(fontErr);
      return;
    }

    const colorErr = validateHexColor(color, 'Font color');
    if (colorErr) {
      setValidationError(colorErr);
      return;
    }

    const sizeErr = validateFontSize(parsedFontSize);
    if (sizeErr) {
      setValidationError(sizeErr);
      return;
    }

    const bgErr = validateHexColor(backgroundColor, 'Background color');
    if (bgErr) {
      setValidationError(bgErr);
      return;
    }

    const updates = diffCellProperties(cell, {
      ...(character.length > 0 ? { character } : {}),
      font_family: fontFamily,
      color: color.trim(),
      font_size: parsedFontSize,
      background_color: backgroundColor.trim(),
    });

    if (Object.keys(updates).length === 0) {
      setValidationError('Enter a character or change a style before saving.');
      return;
    }

    setValidationError(null);
    const saved = await onSaveCell(updates);
    if (saved) {
      setCharacter('');
    }
  };

  const effectiveBg = isValidHexColor(backgroundColor)
    ? backgroundColor
    : cell.background_color;
  const hasCustomPreviewBg =
    effectiveBg.trim().toUpperCase() !==
    DEFAULT_CELL.background_color.toUpperCase();

  return (
    <form className="editor-section" onSubmit={handleSubmit} noValidate>
      <div className="editor-preview-row">
        <div
          className="cell-preview"
          aria-label="Live cell preview"
          style={{
            color: isValidHexColor(color) ? color : cell.color,
            backgroundColor: hasCustomPreviewBg
              ? effectiveBg
              : 'var(--cell-default-bg)',
            fontSize: `${previewFontSize}px`,
            fontFamily: toCssFontFamily(fontFamily),
          }}
        >
          {previewChar}
        </div>
        <div className="editor-field editor-field--grow">
          <label htmlFor="cell-character-input">Character (1 char)</label>
          <input
            id="cell-character-input"
            type="text"
            className="input-character"
            value={character}
            placeholder={cell.character}
            onChange={(e) => {
              setCharacter(e.target.value);
              if (validationError) {
                setValidationError(null);
              }
            }}
            disabled={disabled}
            aria-invalid={validationError !== null}
          />
        </div>
      </div>

      <FontPicker
        value={fontFamily}
        disabled={disabled}
        onChange={(nextFont) => {
          setFontFamily(nextFont);
          setValidationError(null);
        }}
      />

      <div className="editor-field">
        <label htmlFor="style-font-size">
          Font size ({FONT_SIZE_MIN}–{FONT_SIZE_MAX}px)
        </label>
        <input
          id="style-font-size"
          type="number"
          min={FONT_SIZE_MIN}
          max={FONT_SIZE_MAX}
          step={1}
          className="input-number"
          value={fontSizeInput}
          onChange={(e) => {
            setFontSizeInput(e.target.value);
            setValidationError(null);
          }}
          disabled={disabled}
        />
      </div>

      <ColorPicker
        id="style-text-color"
        label="Font color"
        value={color}
        defaultVibrance={100}
        disabled={disabled}
        onChange={(nextColor) => {
          setColor(nextColor);
          setValidationError(null);
        }}
      />

      <ColorPicker
        id="style-bg-color"
        label="Background color"
        value={backgroundColor}
        disabled={disabled}
        onChange={(nextColor) => {
          setBackgroundColor(nextColor);
          setValidationError(null);
        }}
      />

      {validationError ? (
        <p className="editor-error" role="alert">
          {validationError}
        </p>
      ) : null}

      <div className="editor-actions">
        <button type="submit" className="btn-primary" disabled={disabled}>
          Save Cell
        </button>
        <button
          type="button"
          className="btn-reset"
          disabled={disabled}
          onClick={() => void onResetCell()}
        >
          Reset Cell
        </button>
      </div>
    </form>
  );
}
