import { useState, useEffect } from 'react';

export interface ShortcutBinding {
  key: string;
  metaOrCtrl: boolean;
  shift: boolean;
  alt: boolean;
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
}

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

const STORAGE_KEY = 'sentry_keyboard_shortcuts';

class ShortcutManager {
  private shortcuts: ShortcutItem[] = [];
  private listeners = new Set<() => void>();

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed: Record<string, ShortcutBinding> = JSON.parse(stored);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          this.shortcuts = DEFAULT_SHORTCUTS.map((item) => ({
            ...item,
            binding: parsed[item.id] ? { ...parsed[item.id] } : { ...item.defaultBinding },
          }));
          return;
        }
      }
    } catch {
      // Fallback to defaults
    }
    this.shortcuts = DEFAULT_SHORTCUTS.map((item) => ({
      ...item,
      binding: { ...item.defaultBinding },
    }));
  }

  private persist(): void {
    try {
      const record: Record<string, ShortcutBinding> = {};
      for (const item of this.shortcuts) {
        record[item.id] = item.binding;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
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

  matches(e: KeyboardEvent, id: string): boolean {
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

    const isMac =
      typeof navigator !== 'undefined' &&
      (navigator.platform.toUpperCase().indexOf('MAC') >= 0 ||
        (typeof process !== 'undefined' && process.platform === 'darwin'));
    const hasCmdOrCtrl = isMac ? (e.metaKey || e.ctrlKey) : (e.ctrlKey || e.metaKey);

    if (item.binding.metaOrCtrl !== hasCmdOrCtrl) return false;
    if (item.binding.shift !== e.shiftKey) return false;
    if (item.binding.alt !== e.altKey) return false;

    const pressedKey = e.key.toLowerCase();
    const boundKey = item.binding.key.toLowerCase();

    // Normalizing keys like '+' / '=' or '_' / '-' or ';' / ':' or 'Enter' / 'Escape'
    if (boundKey === '=' && (pressedKey === '=' || pressedKey === '+')) return true;
    if (boundKey === '-' && (pressedKey === '-' || pressedKey === '_')) return true;
    if (boundKey === ';' && (pressedKey === ';' || pressedKey === ':')) return true;
    if (boundKey === 'enter' && pressedKey === 'enter') return true;
    if (boundKey === 'escape' && (pressedKey === 'escape' || pressedKey === 'esc')) return true;

    return pressedKey === boundKey;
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

export function formatBinding(binding: ShortcutBinding, customPlatform?: string): string {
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
