import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  PRESET_COLORS,
  hexToHsv,
  hsvToHex,
  type HsvColor,
} from '../../utils/color';
import { DEFAULT_CELL, isValidHexColor } from '../../utils/defaults';

interface ColorPickerProps {
  id: string;
  label: string;
  value: string;
  defaultVibrance?: number;
  disabled: boolean;
  onChange: (hexColor: string) => void;
}

function deriveInitialHsv(hex: string, defaultVibrance?: number): HsvColor {
  const parsed = hexToHsv(hex);
  if (
    defaultVibrance !== undefined &&
    hex.trim().toUpperCase() === DEFAULT_CELL.color.toUpperCase()
  ) {
    return { ...parsed, v: defaultVibrance };
  }
  return parsed;
}

export function ColorPicker({
  id,
  label,
  value,
  defaultVibrance,
  disabled,
  onChange,
}: ColorPickerProps) {
  const [isWheelOpen, setIsWheelOpen] = useState(false);
  const [hsv, setHsv] = useState<HsvColor>(() =>
    deriveInitialHsv(value, defaultVibrance)
  );
  const prevValueRef = useRef<string>(value);
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);

  useEffect(() => {
    if (prevValueRef.current === value) {
      return;
    }
    prevValueRef.current = value;

    if (isValidHexColor(value)) {
      const currentDerived = hsvToHex(hsv.h, hsv.s, hsv.v);
      if (currentDerived.toUpperCase() !== value.trim().toUpperCase()) {
        setHsv(deriveInitialHsv(value, defaultVibrance));
      }
    }
  }, [defaultVibrance, hsv.h, hsv.s, hsv.v, value]);

  const applyHsv = useCallback(
    (next: HsvColor) => {
      setHsv(next);
      const nextHex = hsvToHex(next.h, next.s, next.v);
      prevValueRef.current = nextHex;
      onChange(nextHex);
    },
    [onChange]
  );

  const updateFromWheelPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = wheelRef.current;
      if (!el) {
        return;
      }
      const rect = el.getBoundingClientRect();
      const radius = rect.width / 2;
      if (radius <= 0) {
        return;
      }

      const dx = clientX - (rect.left + radius);
      const dy = clientY - (rect.top + radius);

      let angleDeg = (Math.atan2(dx, -dy) * 180) / Math.PI;
      if (angleDeg < 0) {
        angleDeg += 360;
      }

      const distance = Math.min(radius, Math.hypot(dx, dy));
      const saturation = Math.round((distance / radius) * 100);

      applyHsv({
        h: Math.round(angleDeg) % 360,
        s: saturation,
        v: hsv.v,
      });
    },
    [applyHsv, hsv.v]
  );

  const handleWheelPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (disabled) {
      return;
    }
    event.preventDefault();
    isDraggingRef.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    updateFromWheelPointer(event.clientX, event.clientY);
  };

  const handleWheelPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (!isDraggingRef.current || disabled) {
      return;
    }
    updateFromWheelPointer(event.clientX, event.clientY);
  };

  const handleWheelPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
  };

  const normalizedValue = value.trim().toUpperCase();
  const angleRad = (hsv.h * Math.PI) / 180;
  const thumbLeft = 50 + (hsv.s / 100) * 50 * Math.sin(angleRad);
  const thumbTop = 50 - (hsv.s / 100) * 50 * Math.cos(angleRad);

  return (
    <div className="editor-field">
      <div className="color-picker__header">
        <label htmlFor={id}>{label}</label>
        <button
          type="button"
          className="color-picker__toggle"
          aria-expanded={isWheelOpen}
          disabled={disabled}
          onClick={() => setIsWheelOpen((prev) => !prev)}
        >
          {isWheelOpen ? 'Hide Wheel' : 'Color Wheel'}
        </button>
      </div>

      <div className="editor-row">
        <span
          className="color-picker__swatch-current"
          aria-hidden="true"
          style={{
            backgroundColor: isValidHexColor(value) ? value : 'transparent',
          }}
        />
        <input
          id={id}
          type="text"
          className="input-hex"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        />
      </div>

      <div
        className="color-presets"
        role="group"
        aria-label={`${label} presets`}
      >
        {PRESET_COLORS.map((preset) => {
          const isSelected = normalizedValue === preset;
          return (
            <button
              key={preset}
              type="button"
              className={
                isSelected
                  ? 'color-preset color-preset--selected'
                  : 'color-preset'
              }
              aria-label={`${label} preset ${preset}`}
              aria-pressed={isSelected}
              title={preset}
              disabled={disabled}
              style={{ backgroundColor: preset }}
              onClick={() => {
                prevValueRef.current = preset;
                onChange(preset);
                setHsv(hexToHsv(preset));
              }}
            />
          );
        })}
      </div>

      {isWheelOpen ? (
        <div
          className="color-wheel-panel"
          aria-label={`${label} custom color wheel`}
        >
          <div className="color-wheel-wrap">
            <div
              ref={wheelRef}
              className="color-wheel"
              onPointerDown={handleWheelPointerDown}
              onPointerMove={handleWheelPointerMove}
              onPointerUp={handleWheelPointerUp}
              onPointerCancel={handleWheelPointerUp}
            >
              <div
                className="color-wheel__vibrance-overlay"
                style={{ opacity: 1 - hsv.v / 100 }}
              />
              <span
                className="color-wheel__thumb"
                style={{
                  left: `${thumbLeft}%`,
                  top: `${thumbTop}%`,
                  backgroundColor: hsvToHex(hsv.h, hsv.s, hsv.v),
                }}
              />
            </div>
          </div>

          <div className="hsv-sliders">
            <label className="hsv-slider">
              <span>Hue ({hsv.h}°)</span>
              <input
                type="range"
                aria-label={`${label} Hue`}
                min={0}
                max={360}
                value={hsv.h}
                disabled={disabled}
                onChange={(e) =>
                  applyHsv({ ...hsv, h: Number(e.target.value) })
                }
              />
            </label>

            <label className="hsv-slider">
              <span>Saturation ({hsv.s}%)</span>
              <input
                type="range"
                aria-label={`${label} Saturation`}
                min={0}
                max={100}
                value={hsv.s}
                disabled={disabled}
                onChange={(e) =>
                  applyHsv({ ...hsv, s: Number(e.target.value) })
                }
              />
            </label>

            <label className="hsv-slider">
              <span>Vibrance ({hsv.v}%)</span>
              <input
                type="range"
                aria-label={`${label} Vibrance`}
                min={0}
                max={100}
                value={hsv.v}
                disabled={disabled}
                onChange={(e) =>
                  applyHsv({ ...hsv, v: Number(e.target.value) })
                }
              />
            </label>
          </div>
        </div>
      ) : null}
    </div>
  );
}
