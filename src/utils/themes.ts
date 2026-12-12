export type ThemeId =
  | 'everforest'
  | 'catppuccin'
  | 'dracula'
  | 'light'
  | 'nord'
  | 'tahoe'
  | 'solarized';

export interface ThemeOption {
  id: ThemeId;
  label: string;
}

export const THEMES: readonly ThemeOption[] = [
  { id: 'everforest', label: 'Everforest' },
  { id: 'catppuccin', label: 'Catppuccin' },
  { id: 'dracula', label: 'Dracula' },
  { id: 'light', label: 'Light' },
  { id: 'nord', label: 'Nord' },
  { id: 'tahoe', label: 'Tahoe (Glassmorphic)' },
  { id: 'solarized', label: 'Solarized Dark' },
];

export const DEFAULT_THEME: ThemeId = 'everforest';

export function isThemeId(value: string): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}
