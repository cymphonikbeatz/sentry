import { useState, useEffect } from 'react';

export interface ShortcutBinding {
  key: string;
  metaOrCtrl: boolean;
  shift: boolean;
  alt: boolean;
  platform?: 'mac' | 'windows-linux' | 'all';
}

export type ShortcutCategory =
  | 'File'
  | 'Edit'
  | 'Transform'
  | 'Layers & Mask'
  | 'View & Navigation';

export interface ShortcutItem {
  id: string;
  label: string;
  category: ShortcutCategory;
  binding: ShortcutBinding;
  defaultBinding: ShortcutBinding;
  alternateBindings?: ShortcutBinding[];
  isFixed?: boolean;
  fixedNote?: string;
}

export const LAYER_VISIBILITY_SHORTCUT_IDS = [
  'toggle_layer_visibility_1',
  'toggle_layer_visibility_2',
  'toggle_layer_visibility_3',
  'toggle_layer_visibility_4',
  'toggle_layer_visibility_5',
  'toggle_layer_visibility_6',
  'toggle_layer_visibility_7',
  'toggle_layer_visibility_8',
  'toggle_layer_visibility_9',
] as const;
export type LayerVisibilityShortcutId = (typeof LAYER_VISIBILITY_SHORTCUT_IDS)[number];

export const NUDGE_SHORTCUT_IDS = [
  'nudge_layer_left',
  'nudge_layer_right',
  'nudge_layer_up',
  'nudge_layer_down',
] as const;
export type NudgeShortcutId = (typeof NUDGE_SHORTCUT_IDS)[number];

const DEFAULT_SHORTCUTS: ShortcutItem[] = [
  {
    id: 'open_image',
    label: 'Open Image',
    category: 'File',
    defaultBinding: { key: 'o', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: 'o', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'import_image_layer',
    label: 'Import Image Layer',
    category: 'File',
    defaultBinding: { key: 'o', metaOrCtrl: true, shift: true, alt: false },
    binding: { key: 'o', metaOrCtrl: true, shift: true, alt: false },
  },
  {
    id: 'new_project',
    label: 'New Project',
    category: 'File',
    defaultBinding: { key: 'n', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: 'n', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'undo',
    label: 'Undo',
    category: 'Edit',
    defaultBinding: { key: 'z', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: 'z', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'redo',
    label: 'Redo',
    category: 'Edit',
    defaultBinding: { key: 'z', metaOrCtrl: true, shift: true, alt: false },
    binding: { key: 'z', metaOrCtrl: true, shift: true, alt: false },
    alternateBindings: [{ key: 'y', metaOrCtrl: true, shift: false, alt: false, platform: 'windows-linux' }],
  },
  {
    id: 'transform_layer',
    label: 'Free Transform Layer',
    category: 'Transform',
    defaultBinding: { key: 't', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: 't', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'toggle_transform_snap',
    label: 'Toggle Transform Snap',
    category: 'Transform',
    defaultBinding: { key: 't', metaOrCtrl: true, shift: true, alt: false },
    binding: { key: 't', metaOrCtrl: true, shift: true, alt: false },
  },
  {
    id: 'commit_transform',
    label: 'Commit Transform',
    category: 'Transform',
    defaultBinding: { key: 'enter', metaOrCtrl: false, shift: false, alt: false },
    binding: { key: 'enter', metaOrCtrl: false, shift: false, alt: false },
  },
  {
    id: 'cancel_transform',
    label: 'Cancel Transform',
    category: 'Transform',
    defaultBinding: { key: 'escape', metaOrCtrl: false, shift: false, alt: false },
    binding: { key: 'escape', metaOrCtrl: false, shift: false, alt: false },
  },
  {
    id: 'nudge_layer_left',
    label: 'Nudge Layer Left',
    category: 'Transform',
    defaultBinding: { key: 'arrowleft', metaOrCtrl: false, shift: false, alt: false },
    binding: { key: 'arrowleft', metaOrCtrl: false, shift: false, alt: false },
    isFixed: true,
    fixedNote: 'Hold Shift for 10x nudge',
  },
  {
    id: 'nudge_layer_right',
    label: 'Nudge Layer Right',
    category: 'Transform',
    defaultBinding: { key: 'arrowright', metaOrCtrl: false, shift: false, alt: false },
    binding: { key: 'arrowright', metaOrCtrl: false, shift: false, alt: false },
    isFixed: true,
    fixedNote: 'Hold Shift for 10x nudge',
  },
  {
    id: 'nudge_layer_up',
    label: 'Nudge Layer Up',
    category: 'Transform',
    defaultBinding: { key: 'arrowup', metaOrCtrl: false, shift: false, alt: false },
    binding: { key: 'arrowup', metaOrCtrl: false, shift: false, alt: false },
    isFixed: true,
    fixedNote: 'Hold Shift for 10x nudge',
  },
  {
    id: 'nudge_layer_down',
    label: 'Nudge Layer Down',
    category: 'Transform',
    defaultBinding: { key: 'arrowdown', metaOrCtrl: false, shift: false, alt: false },
    binding: { key: 'arrowdown', metaOrCtrl: false, shift: false, alt: false },
    isFixed: true,
    fixedNote: 'Hold Shift for 10x nudge',
  },
  {
    id: 'invert_mask',
    label: 'Invert Layer Mask',
    category: 'Layers & Mask',
    defaultBinding: { key: 'i', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: 'i', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'swap_brush_mode',
    label: 'Swap Mask Brush (Hide / Reveal)',
    category: 'Layers & Mask',
    defaultBinding: { key: 'x', metaOrCtrl: false, shift: false, alt: false },
    binding: { key: 'x', metaOrCtrl: false, shift: false, alt: false },
  },
  {
    id: 'decrease_brush_size',
    label: 'Decrease Brush Size',
    category: 'Layers & Mask',
    defaultBinding: { key: '[', metaOrCtrl: false, shift: false, alt: false },
    binding: { key: '[', metaOrCtrl: false, shift: false, alt: false },
  },
  {
    id: 'increase_brush_size',
    label: 'Increase Brush Size',
    category: 'Layers & Mask',
    defaultBinding: { key: ']', metaOrCtrl: false, shift: false, alt: false },
    binding: { key: ']', metaOrCtrl: false, shift: false, alt: false },
  },
  {
    id: 'decrease_brush_hardness',
    label: 'Decrease Brush Hardness',
    category: 'Layers & Mask',
    defaultBinding: { key: '[', metaOrCtrl: false, shift: true, alt: false },
    binding: { key: '[', metaOrCtrl: false, shift: true, alt: false },
  },
  {
    id: 'increase_brush_hardness',
    label: 'Increase Brush Hardness',
    category: 'Layers & Mask',
    defaultBinding: { key: ']', metaOrCtrl: false, shift: true, alt: false },
    binding: { key: ']', metaOrCtrl: false, shift: true, alt: false },
  },
  {
    id: 'toggle_layer_visibility_1',
    label: 'Toggle Layer 1 Visibility',
    category: 'Layers & Mask',
    defaultBinding: { key: '1', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: '1', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'toggle_layer_visibility_2',
    label: 'Toggle Layer 2 Visibility',
    category: 'Layers & Mask',
    defaultBinding: { key: '2', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: '2', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'toggle_layer_visibility_3',
    label: 'Toggle Layer 3 Visibility',
    category: 'Layers & Mask',
    defaultBinding: { key: '3', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: '3', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'toggle_layer_visibility_4',
    label: 'Toggle Layer 4 Visibility',
    category: 'Layers & Mask',
    defaultBinding: { key: '4', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: '4', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'toggle_layer_visibility_5',
    label: 'Toggle Layer 5 Visibility',
    category: 'Layers & Mask',
    defaultBinding: { key: '5', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: '5', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'toggle_layer_visibility_6',
    label: 'Toggle Layer 6 Visibility',
    category: 'Layers & Mask',
    defaultBinding: { key: '6', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: '6', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'toggle_layer_visibility_7',
    label: 'Toggle Layer 7 Visibility',
    category: 'Layers & Mask',
    defaultBinding: { key: '7', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: '7', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'toggle_layer_visibility_8',
    label: 'Toggle Layer 8 Visibility',
    category: 'Layers & Mask',
    defaultBinding: { key: '8', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: '8', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'toggle_layer_visibility_9',
    label: 'Toggle Layer 9 Visibility',
    category: 'Layers & Mask',
    defaultBinding: { key: '9', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: '9', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'pan_canvas',
    label: 'Pan Canvas',
    category: 'View & Navigation',
    defaultBinding: { key: 'space', metaOrCtrl: false, shift: false, alt: false },
    binding: { key: 'space', metaOrCtrl: false, shift: false, alt: false },
    isFixed: true,
    fixedNote: 'Hold Space to pan viewport',
  },
  {
    id: 'zoom_in',
    label: 'Zoom In',
    category: 'View & Navigation',
    defaultBinding: { key: '=', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: '=', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'zoom_out',
    label: 'Zoom Out',
    category: 'View & Navigation',
    defaultBinding: { key: '-', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: '-', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'zoom_fit',
    label: 'Fit to Window (Reset Zoom)',
    category: 'View & Navigation',
    defaultBinding: { key: '0', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: '0', metaOrCtrl: true, shift: false, alt: false },
  },
  {
    id: 'shortcuts_manager',
    label: 'Keyboard Shortcuts Settings',
    category: 'Edit',
    defaultBinding: { key: ',', metaOrCtrl: true, shift: false, alt: false },
    binding: { key: ',', metaOrCtrl: true, shift: false, alt: false },
  },
];

export const STORAGE_KEY = 'circe_shortcuts';
export const LEGACY_SENTRY_STORAGE_KEY = 'sentry_shortcuts';
export const LEGACY_KEYBOARD_STORAGE_KEY = 'sentry_keyboard_shortcuts';
export const LEGACY_STORAGE_KEY = LEGACY_KEYBOARD_STORAGE_KEY;

class ShortcutManager {
  private shortcuts: ShortcutItem[] = [];
  private listeners = new Set<() => void>();

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      const overrides: Record<string, ShortcutBinding> = {};
      let needsPersist = false;

      // 1. Check and migrate legacy storage keys in chain:
      // sentry_keyboard_shortcuts -> sentry_shortcuts -> circe_shortcuts
      const currentStored = localStorage.getItem(STORAGE_KEY);
      if (currentStored === null) {
        // If circe_shortcuts is absent, check sentry_shortcuts
        const sentryStored = localStorage.getItem(LEGACY_SENTRY_STORAGE_KEY);
        if (sentryStored !== null) {
          localStorage.setItem(STORAGE_KEY, sentryStored);
          if (localStorage.getItem(STORAGE_KEY) === sentryStored) {
            localStorage.removeItem(LEGACY_SENTRY_STORAGE_KEY);
          }
        }
      }

      // Check legacy sentry_keyboard_shortcuts (pre-overrides schema)
      const legacyStored = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyStored) {
        try {
          const parsedLegacy = JSON.parse(legacyStored);
          if (parsedLegacy && typeof parsedLegacy === 'object') {
            if (Array.isArray(parsedLegacy)) {
              for (const oldItem of parsedLegacy) {
                if (oldItem && typeof oldItem.id === 'string' && oldItem.binding) {
                  const defaultItem = DEFAULT_SHORTCUTS.find((d) => d.id === oldItem.id);
                  if (defaultItem) {
                    const oldDefault = oldItem.defaultBinding || defaultItem.defaultBinding;
                    if (!isSameBinding(oldItem.binding, oldDefault)) {
                      overrides[oldItem.id] = { ...oldItem.binding };
                    }
                  }
                }
              }
            } else {
              for (const [id, userBinding] of Object.entries(parsedLegacy)) {
                const defaultItem = DEFAULT_SHORTCUTS.find((d) => d.id === id);
                if (
                  defaultItem &&
                  userBinding &&
                  typeof (userBinding as any).key === 'string' &&
                  typeof (userBinding as any).metaOrCtrl === 'boolean' &&
                  typeof (userBinding as any).shift === 'boolean' &&
                  typeof (userBinding as any).alt === 'boolean'
                ) {
                  const binding = userBinding as ShortcutBinding;
                  if (!isSameBinding(binding, defaultItem.defaultBinding)) {
                    overrides[id] = { ...binding };
                  }
                }
              }
            }
          }
        } catch {
          // ignore corrupted legacy storage
        }
        // Clean up legacy key after migrating
        try {
          localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
          // ignore storage removal errors
        }
        needsPersist = true;
      }

      // 2. Read primary overrides storage ('circe_shortcuts')
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            for (const oldItem of parsed) {
              if (oldItem && typeof oldItem.id === 'string' && oldItem.binding) {
                const defaultItem = DEFAULT_SHORTCUTS.find((d) => d.id === oldItem.id);
                if (defaultItem) {
                  const oldDefault = oldItem.defaultBinding || defaultItem.defaultBinding;
                  if (!isSameBinding(oldItem.binding, oldDefault)) {
                    overrides[oldItem.id] = { ...oldItem.binding };
                  }
                }
              }
            }
            needsPersist = true;
          } else if (parsed && typeof parsed === 'object') {
            for (const [id, userBinding] of Object.entries(parsed)) {
              const defaultItem = DEFAULT_SHORTCUTS.find((d) => d.id === id);
              if (
                defaultItem &&
                userBinding &&
                typeof (userBinding as any).key === 'string' &&
                typeof (userBinding as any).metaOrCtrl === 'boolean' &&
                typeof (userBinding as any).shift === 'boolean' &&
                typeof (userBinding as any).alt === 'boolean'
              ) {
                const binding = userBinding as ShortcutBinding;
                if (!isSameBinding(binding, defaultItem.defaultBinding)) {
                  overrides[id] = { ...binding };
                }
              }
            }
          }
        } catch {
          // ignore parse errors
        }
      }

      if (needsPersist) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
        } catch {
          // ignore storage quota errors
        }
      }

      this.shortcuts = DEFAULT_SHORTCUTS.map((item) => ({
        ...item,
        binding: overrides[item.id] ? { ...overrides[item.id] } : { ...item.defaultBinding },
      }));
      return;
    } catch {
      // Fallback to defaults
    }

    this.shortcuts = DEFAULT_SHORTCUTS.map((item) => ({
      ...item,
      binding: { ...item.defaultBinding },
    }));
  }

  init(): void {
    this.load();
    this.notify();
  }

  private persist(): void {
    try {
      const overrides: Record<string, ShortcutBinding> = {};
      for (const item of this.shortcuts) {
        if (!isSameBinding(item.binding, item.defaultBinding)) {
          overrides[item.id] = { ...item.binding };
        }
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // Ignore localStorage quotas / private browsing errors
    }
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getAll(): ShortcutItem[] {
    return [...this.shortcuts];
  }

  get(id: string): ShortcutItem | undefined {
    return this.shortcuts.find((s) => s.id === id);
  }

  register(item: ShortcutItem): void {
    const existingIndex = this.shortcuts.findIndex((s) => s.id === item.id);
    if (existingIndex >= 0) {
      const existing = this.shortcuts[existingIndex];
      const isCustomized =
        JSON.stringify(existing.binding) !== JSON.stringify(existing.defaultBinding);
      this.shortcuts[existingIndex] = {
        ...item,
        binding: isCustomized ? existing.binding : item.binding,
      };
    } else {
      let binding = { ...item.defaultBinding };
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed[item.id]) {
            binding = { ...parsed[item.id] };
          }
        }
      } catch {
        // use default
      }
      this.shortcuts.push({
        ...item,
        binding,
      });
    }

    if (!DEFAULT_SHORTCUTS.some((s) => s.id === item.id)) {
      DEFAULT_SHORTCUTS.push({ ...item });
    }

    this.notify();
  }

  unregister(id: string): void {
    const index = this.shortcuts.findIndex((s) => s.id === id);
    if (index >= 0) {
      this.shortcuts.splice(index, 1);
      this.notify();
    }
  }

  update(id: string, binding: ShortcutBinding): void {
    this.shortcuts = this.shortcuts.map((item) =>
      item.id === id ? { ...item, binding } : item
    );
    this.persist();
  }

  reset(id: string): void {
    this.shortcuts = this.shortcuts.map((item) =>
      item.id === id ? { ...item, binding: { ...item.defaultBinding } } : item
    );
    this.persist();
  }

  resetAll(): void {
    this.shortcuts = DEFAULT_SHORTCUTS.map((item) => ({
      ...item,
      binding: { ...item.defaultBinding },
    }));
    this.persist();
  }

  matches(
    e: KeyboardEvent,
    id: string,
    options?: { allowShift?: boolean; customPlatform?: string }
  ): boolean {
    const item = this.get(id);
    if (!item) return false;

    // Ignore shortcuts while user is actively typing in a text field or editable area
    const target = e.target as HTMLElement | null;
    if (target) {
      const tag = target.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target.isContentEditable)
      ) {
        return false;
      }
    }

    const isMac = isMacPlatform(options?.customPlatform);
    const hasCmdOrCtrl = isMac ? (e.metaKey || e.ctrlKey) : (e.ctrlKey || e.metaKey);

    const rawKey = e.key || '';
    const pressedKey = (rawKey === ' ' || e.code === 'Space') ? 'space' : rawKey.toLowerCase();
    const pressedCode = e.code || '';

    const checkBinding = (b: ShortcutBinding): boolean => {
      if (b.platform === 'windows-linux' && isMac) return false;
      if (b.platform === 'mac' && !isMac) return false;

      if (b.metaOrCtrl !== hasCmdOrCtrl) return false;

      const boundKey = b.key.toLowerCase();

      // Check shift modifier
      if (!options?.allowShift && b.shift !== e.shiftKey) {
        // Special case: shifted '+' for unshifted '=' zoom_in
        const isShiftedPlusForEqual = boundKey === '=' && (pressedKey === '+' || pressedCode === 'Equal') && !b.shift;
        if (!isShiftedPlusForEqual) {
          return false;
        }
      }
      if (b.alt !== e.altKey) return false;

      // Normalizing physical codes and keys for symbols, brackets, and shifted characters
      // Bracket keys: '[' <-> BracketLeft ('[' or '{'), ']' <-> BracketRight (']' or '}')
      if (boundKey === '[' && (pressedKey === '[' || pressedKey === '{' || pressedCode === 'BracketLeft')) return true;
      if (boundKey === ']' && (pressedKey === ']' || pressedKey === '}' || pressedCode === 'BracketRight')) return true;

      // Minus and Plus/Equal keys
      if (boundKey === '=' && (pressedKey === '=' || pressedKey === '+' || pressedCode === 'Equal')) return true;
      if (boundKey === '-' && (pressedKey === '-' || pressedKey === '_' || pressedCode === 'Minus')) return true;

      // Semicolon / Colon
      if (boundKey === ';' && (pressedKey === ';' || pressedKey === ':' || pressedCode === 'Semicolon')) return true;

      // Comma / Period / Slash / Backslash / Backquote / Quote
      if (boundKey === ',' && (pressedKey === ',' || pressedKey === '<' || pressedCode === 'Comma')) return true;
      if (boundKey === '.' && (pressedKey === '.' || pressedKey === '>' || pressedCode === 'Period')) return true;
      if (boundKey === '/' && (pressedKey === '/' || pressedKey === '?' || pressedCode === 'Slash')) return true;
      if (boundKey === '\\' && (pressedKey === '\\' || pressedKey === '|' || pressedCode === 'Backslash')) return true;
      if (boundKey === '`' && (pressedKey === '`' || pressedKey === '~' || pressedCode === 'Backquote')) return true;
      if (boundKey === '\'' && (pressedKey === '\'' || pressedKey === '"' || pressedCode === 'Quote')) return true;

      // Enter, Escape, Space
      if (boundKey === 'enter' && (pressedKey === 'enter' || pressedCode === 'Enter')) return true;
      if (boundKey === 'escape' && (pressedKey === 'escape' || pressedKey === 'esc' || pressedCode === 'Escape')) return true;
      if (boundKey === 'space' && (pressedKey === 'space' || pressedCode === 'Space')) return true;

      // Arrow keys
      if (boundKey === 'arrowleft' && (pressedKey === 'arrowleft' || pressedCode === 'ArrowLeft')) return true;
      if (boundKey === 'arrowright' && (pressedKey === 'arrowright' || pressedCode === 'ArrowRight')) return true;
      if (boundKey === 'arrowup' && (pressedKey === 'arrowup' || pressedCode === 'ArrowUp')) return true;
      if (boundKey === 'arrowdown' && (pressedKey === 'arrowdown' || pressedCode === 'ArrowDown')) return true;

      // Digits (Digit0-Digit9)
      if (/^[0-9]$/.test(boundKey) && (pressedKey === boundKey || pressedCode === `Digit${boundKey}`)) return true;

      return pressedKey === boundKey;
    };

    if (checkBinding(item.binding)) return true;
    if (item.alternateBindings && item.alternateBindings.some(checkBinding)) return true;

    return false;
  }
}

export const shortcutManager = new ShortcutManager();

export function isSameBinding(a: ShortcutBinding, b: ShortcutBinding): boolean {
  return (
    a.key.toLowerCase() === b.key.toLowerCase() &&
    Boolean(a.metaOrCtrl) === Boolean(b.metaOrCtrl) &&
    Boolean(a.shift) === Boolean(b.shift) &&
    Boolean(a.alt) === Boolean(b.alt)
  );
}

export function isMacPlatform(customPlatform?: string): boolean {
  if (typeof customPlatform === 'string') {
    return customPlatform.toUpperCase().indexOf('MAC') >= 0 || customPlatform.toLowerCase() === 'darwin';
  }
  if (typeof navigator !== 'undefined' && navigator.platform) {
    return navigator.platform.toUpperCase().indexOf('MAC') >= 0;
  }
  if (typeof process !== 'undefined' && process.platform) {
    return process.platform === 'darwin';
  }
  return false;
}

export function formatBinding(binding?: ShortcutBinding | null, customPlatform?: string): string {
  if (!binding || !binding.key) {
    return '';
  }
  const isMac = isMacPlatform(customPlatform);
  const parts: string[] = [];

  if (binding.metaOrCtrl) {
    parts.push(isMac ? 'Cmd' : 'Ctrl');
  }
  if (binding.shift) {
    parts.push('Shift');
  }
  if (binding.alt) {
    parts.push(isMac ? 'Option' : 'Alt');
  }

  let keyDisplay = binding.key.toUpperCase();
  if (binding.key === '=') keyDisplay = '+';
  if (binding.key === '-') keyDisplay = '-';
  if (binding.key === ',') keyDisplay = ',';
  if (binding.key === ';') keyDisplay = ';';
  if (binding.key.toLowerCase() === 'enter') keyDisplay = 'Enter';
  if (binding.key.toLowerCase() === 'escape') keyDisplay = 'Esc';
  if (binding.key.toLowerCase() === 'space') keyDisplay = 'Space';
  if (binding.key.toLowerCase() === 'arrowleft') keyDisplay = 'Left';
  if (binding.key.toLowerCase() === 'arrowright') keyDisplay = 'Right';
  if (binding.key.toLowerCase() === 'arrowup') keyDisplay = 'Up';
  if (binding.key.toLowerCase() === 'arrowdown') keyDisplay = 'Down';

  parts.push(keyDisplay);
  return parts.join('+');
}

export function useShortcuts(): ShortcutItem[] {
  const [shortcuts, setShortcuts] = useState<ShortcutItem[]>(() => shortcutManager.getAll());

  useEffect(() => {
    return shortcutManager.subscribe(() => {
      setShortcuts(shortcutManager.getAll());
    });
  }, []);

  return shortcuts;
}

export function isEscapeKey(e: KeyboardEvent | React.KeyboardEvent): boolean {
  return e.key === 'Escape';
}

export function isEnterKey(e: KeyboardEvent | React.KeyboardEvent): boolean {
  return e.key === 'Enter';
}
