import { useEffect, useId, useRef, useState } from 'react';
import { FONT_FAMILY_OPTIONS, toCssFontFamily } from '../../utils/defaults';

interface FontPickerProps {
  value: string;
  disabled: boolean;
  onChange: (fontFamily: string) => void;
}

export function FontPicker({ value, disabled, onChange }: FontPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelId = useId();
  const listboxId = useId();

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div className="editor-field" ref={containerRef}>
      <span id={labelId} className="editor-label">
        Font
      </span>
      <div className="font-picker">
        <button
          type="button"
          className="font-picker__trigger"
          aria-labelledby={labelId}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          disabled={disabled}
          onClick={() => setIsOpen((prev) => !prev)}
        >
          <span
            className="font-picker__preview"
            style={{ fontFamily: toCssFontFamily(value) }}
          >
            {value}
          </span>
          <span className="font-picker__caret" aria-hidden="true">
            {isOpen ? '▲' : '▼'}
          </span>
        </button>

        {isOpen ? (
          <ul
            id={listboxId}
            className="font-picker__list"
            role="listbox"
            aria-labelledby={labelId}
          >
            {FONT_FAMILY_OPTIONS.map((font) => {
              const isSelected = font === value;
              return (
                <li
                  key={font}
                  role="option"
                  aria-selected={isSelected}
                  className={
                    isSelected
                      ? 'font-picker__option font-picker__option--selected'
                      : 'font-picker__option'
                  }
                  style={{ fontFamily: toCssFontFamily(font) }}
                  onClick={() => {
                    onChange(font);
                    setIsOpen(false);
                  }}
                >
                  <span>{font}</span>
                  {isSelected ? <span aria-hidden="true">✓</span> : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
