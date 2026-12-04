import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { render, fireEvent } from '@testing-library/react';
import {
  shortcutManager,
  formatBinding,
  isMacPlatform,
  isSameBinding,
  ShortcutBinding,
  LAYER_VISIBILITY_SHORTCUT_IDS,
  NUDGE_SHORTCUT_IDS,
  STORAGE_KEY,
  LEGACY_STORAGE_KEY,
} from '../shortcutManager';
import { ShortcutsModal } from '../ShortcutsModal';

export interface DiscoveredUsage {
  file: string;
  line: number;
  id: string;
}

export interface DiscoveredKeyCheck {
  file: string;
  line: number;
  snippet: string;
}

const SRC_ROOT = path.resolve(__dirname, '../../');

export function getAllSourceFiles(dir: string, fileList: string[] = []): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.git') {
        getAllSourceFiles(fullPath, fileList);
      }
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

export function scanShortcutsUsageFromContent(
  filePath: string,
  content: string
): { usages: DiscoveredUsage[]; scannerErrors: string[] } {
  const usages: DiscoveredUsage[] = [];
  const scannerErrors: string[] = [];

  // Match method calls: shortcutManager.(matches|get)(...)
  const methodCallRegex = /shortcutManager\.(matches|get)\s*\(\s*(?:([^,]+),\s*)?([^,)]+)/g;

  const lines = content.split('\n');
  lines.forEach((lineText, idx) => {
    let match: RegExpExecArray | null;
    while ((match = methodCallRegex.exec(lineText)) !== null) {
      const method = match[1];
      const arg = (method === 'matches' ? match[3] : (match[2] ? match[2] : match[3])).trim();

      // 1. Literal string ID: e.g. 'undo' or "redo"
      const literalMatch = arg.match(/^['"]([a-zA-Z0-9_-]+)['"]$/);
      if (literalMatch) {
        usages.push({
          file: filePath,
          line: idx + 1,
          id: literalMatch[1],
        });
        continue;
      }

      // 2. Approved typed list identifier
      const isApprovedTypedId =
        arg === 'shortcutId' ||
        arg.includes('LAYER_VISIBILITY_SHORTCUT_IDS') ||
        arg.includes('NUDGE_SHORTCUT_IDS');

      if (isApprovedTypedId) {
        if (arg.includes('LAYER_VISIBILITY') || arg === 'shortcutId') {
          for (const id of LAYER_VISIBILITY_SHORTCUT_IDS) {
            usages.push({
              file: filePath,
              line: idx + 1,
              id,
            });
          }
        } else if (arg.includes('NUDGE')) {
          for (const id of NUDGE_SHORTCUT_IDS) {
            usages.push({
              file: filePath,
              line: idx + 1,
              id,
            });
          }
        }
        continue;
      }

      // 3. Non-literal, unapproved ID passed to shortcutManager
      scannerErrors.push(
        `Non-literal shortcut ID expression "${arg}" passed to shortcutManager.${method} at ${filePath}:${idx + 1}. Must use a literal string ID or an identifier from an approved typed list.`
      );
    }
  });

  return { usages, scannerErrors };
}

export function scanShortcutsUsage(files: string[]): {
  usages: DiscoveredUsage[];
  scannerErrors: string[];
} {
  const allUsages: DiscoveredUsage[] = [];
  const allErrors: string[] = [];

  for (const file of files) {
    if (file.includes('__tests__') || file.endsWith('.test.ts') || file.endsWith('.test.tsx')) {
      continue;
    }
    const content = fs.readFileSync(file, 'utf-8');
    const { usages, scannerErrors } = scanShortcutsUsageFromContent(
      path.relative(SRC_ROOT, file),
      content
    );
    allUsages.push(...usages);
    allErrors.push(...scannerErrors);
  }

  return { usages: allUsages, scannerErrors: allErrors };
}

export function validateShortcutIds(usages: DiscoveredUsage[]): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  for (const usage of usages) {
    const item = shortcutManager.get(usage.id);
    if (!item) {
      errors.push(
        `Unregistered shortcut ID "${usage.id}" used at ${usage.file}:${usage.line}. Must be registered in DEFAULT_SHORTCUTS.`
      );
      continue;
    }
    if (!item.label || typeof item.label !== 'string') {
      errors.push(`Shortcut "${usage.id}" missing a human-readable label.`);
    }
    if (!item.category) {
      errors.push(`Shortcut "${usage.id}" missing a category.`);
    }
    if (!item.defaultBinding || !item.defaultBinding.key) {
      errors.push(`Shortcut "${usage.id}" missing a valid defaultBinding.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

// Minimal, shrunk allowlist: ONLY text inputs and ShortcutsModal key recording
export const ALLOWLISTED_PATTERNS: Array<{
  filePattern: RegExp;
  comment: string;
  allowedSnippets: RegExp[];
}> = [
  {
    // ShortcutsModal: modal close/recording-cancel on Escape, modifier detection, and key recording capture
    filePattern: /ShortcutsModal\.tsx$/,
    comment: 'Key-capture logic for recording shortcuts and modal close on Escape in ShortcutsModal',
    allowedSnippets: [
      /e\.key\s*===\s*['"]Escape['"]/,
      /\.includes\(\s*e\.key\s*\)/,
      /recordedKey\s*=\s*e\.key\.toLowerCase\(\)/,
      /key:\s*recordedKey/,
      /e\.code\s*===/,
      /e\.key\s*===/,
      /e\.key\.toLowerCase\(\)/,
    ],
  },
  {
    // PresetManagerModal: commit or cancel preset name edit inside text input
    filePattern: /PresetManagerModal\.tsx$/,
    comment: 'Enter/Escape handling inside text input for preset renaming in PresetManagerModal',
    allowedSnippets: [
      /e\.key\s*===\s*['"]Enter['"]/,
      /e\.key\s*===\s*['"]Escape['"]/,
    ],
  },
  {
    // SettingsPanel: commit or revert numeric adjustment inside text input
    filePattern: /SettingsPanel\.tsx$/,
    comment: 'Enter/Escape handling inside text input for numeric property editing in SettingsPanel',
    allowedSnippets: [
      /e\.key\s*===\s*['"]Enter['"]/,
      /e\.key\s*===\s*['"]Escape['"]/,
    ],
  },
  {
    // LayersPanel: commit or cancel layer name edit inside text input
    filePattern: /LayersPanel\.tsx$/,
    comment: 'Enter/Escape handling inside text input for layer renaming in LayersPanel',
    allowedSnippets: [
      /e\.key\s*===\s*['"]Enter['"]/,
      /e\.key\s*===\s*['"]Escape['"]/,
    ],
  },
];

// Generalized scanner regex:
// 1. Property access on keyboard events: matches any variable.key, .code, .keyCode, .which
//    (excluding non-event schema models like param.key / item.key / token.key)
// 2. Destructuring: const { key } =, let { code } =, ({ key }: ...), ({ code }) =>
export const HARDCODED_KEY_PROP_REGEX = /(?:(?:\b(?!(?:param|schema|item|entry|pref|token|record|dict)\b)\w+)\.(?:key|code|keyCode|which)\b|\bswitch\s*\([^)]*\.key\s*\)|\.includes\s*\([^)]*\.key\s*\))/;
export const HARDCODED_DESTRUCTURE_REGEX = /(?:(?:const|let|var)\s*\{[^}]*\b(?:key|code|keyCode|which)\b[^}]*\}\s*=|(?:\(|=>)\s*\{[^}]*\b(?:key|code|keyCode|which)\b[^}]*\}\s*(?::|\)|=>))/;

export interface DiscoveredShortcutAllow {
  file: string;
  line: number;
  reason: string;
}

export function checkLineForHardcodedKey(
  lineText: string,
  filePath: string,
  lineNum: number
): { violation: DiscoveredKeyCheck | null; allowReason: string | null } {
  // Check for inline shortcut-allow comment: // shortcut-allow: <reason>
  const inlineAllowMatch = lineText.match(/\/\/\s*shortcut-allow:\s*(.+)$/);
  if (inlineAllowMatch) {
    return { violation: null, allowReason: inlineAllowMatch[1].trim() };
  }

  const isHardcodedAccess =
    HARDCODED_KEY_PROP_REGEX.test(lineText) || HARDCODED_DESTRUCTURE_REGEX.test(lineText);

  if (isHardcodedAccess) {
    const allowEntry = ALLOWLISTED_PATTERNS.find((entry) => entry.filePattern.test(filePath));
    let isAllowed = false;
    if (allowEntry) {
      isAllowed = allowEntry.allowedSnippets.some((snippetRegex) => snippetRegex.test(lineText));
    }
    if (!isAllowed) {
      return {
        violation: {
          file: filePath,
          line: lineNum,
          snippet: lineText.trim(),
        },
        allowReason: null,
      };
    }
  }
  return { violation: null, allowReason: null };
}

export function scanHardcodedKeyChecks(files: string[]): {
  disallowed: DiscoveredKeyCheck[];
  allowedExceptions: DiscoveredShortcutAllow[];
} {
  const disallowed: DiscoveredKeyCheck[] = [];
  const allowedExceptions: DiscoveredShortcutAllow[] = [];

  for (const file of files) {
    if (!file.includes('/src/ui/') && !file.endsWith('/App.tsx')) {
      continue;
    }
    if (file.endsWith('shortcutManager.ts')) continue;
    if (file.includes('__tests__') || file.endsWith('.test.ts') || file.endsWith('.test.tsx')) continue;

    const content = fs.readFileSync(file, 'utf-8');
    const lines = content.split('\n');

    lines.forEach((lineText, idx) => {
      const relPath = path.relative(SRC_ROOT, file);
      const { violation, allowReason } = checkLineForHardcodedKey(lineText, relPath, idx + 1);
      if (violation) {
        disallowed.push(violation);
      }
      if (allowReason) {
        allowedExceptions.push({
          file: relPath,
          line: idx + 1,
          reason: allowReason,
        });
      }
    });
  }
  return { disallowed, allowedExceptions };
}

describe('Shortcut Enforcement & Hardened Governance', () => {
  const allFiles = getAllSourceFiles(SRC_ROOT);

  describe('Scanner hardening: Deliberate failure examples', () => {
    it('fails scanner on "keyEvent.key" pattern', () => {
      const snippet = "if (keyEvent.key === 'Delete') { handleDelete(); }";
      const { violation } = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 12);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
    });

    it('fails scanner on "ke.code" pattern', () => {
      const snippet = "if (ke.code === 'Space') { triggerPan(); }";
      const { violation } = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 20);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
    });

    it('fails scanner on destructured "{ key }" pattern', () => {
      const snippet = "const { key } = event;";
      const { violation } = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 22);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
    });

    it('fails scanner on destructured function parameter "({ key }: KeyboardEvent)"', () => {
      const snippet = "const handler = ({ key }: KeyboardEvent) => { return key; };";
      const { violation } = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 24);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
    });

    it('fails scanner on "e.keyCode" pattern', () => {
      const snippet = "if (e.keyCode === 27) { closeModal(); }";
      const { violation } = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 25);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
    });

    it('fails scanner on "evt.which" pattern', () => {
      const snippet = "if (evt.which === 13) { submit(); }";
      const { violation } = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 26);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
    });

    it('fails scanner on "switch (x.key)" pattern', () => {
      const snippet = "switch (e.key) { case 'ArrowUp': break; }";
      const { violation } = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 30);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
    });

    it('fails scanner on ".includes(x.key)" pattern outside allowlist', () => {
      const snippet = "if (['a', 'b', 'c'].includes(e.key)) { doSomething(); }";
      const { violation } = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 35);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
    });

    it('allows hardcoded pattern when an inline shortcut-allow comment is provided', () => {
      const snippet = "const { key } = event; // shortcut-allow: Raw input inspection in third-party bridge";
      const { violation, allowReason } = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 40);
      expect(violation).toBeNull();
      expect(allowReason).toBe('Raw input inspection in third-party bridge');
    });

    it('fails ID scanner on non-literal ID not from typed list', () => {
      const code = "if (shortcutManager.matches(e, dynamicKeyVariable)) { return; }";
      const { scannerErrors } = scanShortcutsUsageFromContent('src/ui/TestFile.tsx', code);
      expect(scannerErrors.length).toBe(1);
      expect(scannerErrors[0]).toContain(
        'Non-literal shortcut ID expression "dynamicKeyVariable"'
      );
    });

    it('fails ID scanner on unregistered shortcut ID', () => {
      const fakeUsages: DiscoveredUsage[] = [
        {
          file: 'src/ui/DummyComponent.tsx',
          line: 42,
          id: 'deliberately_unregistered_id_for_testing',
        },
      ];
      const result = validateShortcutIds(fakeUsages);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBe(1);
      expect(result.errors[0]).toContain(
        'Unregistered shortcut ID "deliberately_unregistered_id_for_testing"'
      );
    });
  });

  describe('Production Codebase Verification', () => {
    it('scans src for all shortcutManager id usages and asserts all exist in registry with label, category, defaultBinding', () => {
      const { usages, scannerErrors } = scanShortcutsUsage(allFiles);
      expect(scannerErrors).toEqual([]);
      expect(usages.length).toBeGreaterThan(0);

      const validation = validateShortcutIds(usages);
      if (!validation.valid) {
        console.error('Shortcut validation errors:\n' + validation.errors.join('\n'));
      }
      expect(validation.errors).toEqual([]);
      expect(validation.valid).toBe(true);
    });

    it('scans UI code outside shortcutManager for hardcoded key checks and ensures all match explicit allowlist or shortcut-allow comments', () => {
      const { disallowed, allowedExceptions } = scanHardcodedKeyChecks(allFiles);
      if (disallowed.length > 0) {
        console.error(
          'Disallowed hardcoded key checks found:\n' +
            disallowed
              .map((c) => `  ${c.file}:${c.line} -> ${c.snippet}`)
              .join('\n')
        );
      }
      expect(disallowed).toEqual([]);
      expect(allowedExceptions).toEqual([]);
    });

    it('fails if allowlist grows or changes without updating explicit allowlist structure', () => {
      // Exactly 4 files are permitted in the shrunk allowlist
      expect(ALLOWLISTED_PATTERNS.length).toBe(4);
      const filesInAllowlist = ALLOWLISTED_PATTERNS.map((entry) => entry.filePattern.source);
      expect(filesInAllowlist).toEqual([
        'ShortcutsModal\\.tsx$',
        'PresetManagerModal\\.tsx$',
        'SettingsPanel\\.tsx$',
        'LayersPanel\\.tsx$',
      ]);

      // Every allowlist entry must provide a descriptive comment
      for (const entry of ALLOWLISTED_PATTERNS) {
        expect(entry.comment).toBeTruthy();
        expect(entry.comment.length).toBeGreaterThan(15);
      }
    });

    it('accurately detects OS platform strings for macOS vs Windows', () => {
      expect(isMacPlatform('MacIntel')).toBe(true);
      expect(isMacPlatform('darwin')).toBe(true);
      expect(isMacPlatform('MacPPC')).toBe(true);
      expect(isMacPlatform('Macintosh')).toBe(true);

      expect(isMacPlatform('Win32')).toBe(false);
      expect(isMacPlatform('Win64')).toBe(false);
      expect(isMacPlatform('Windows')).toBe(false);
      expect(isMacPlatform('Linux x86_64')).toBe(false);

      const testBinding: ShortcutBinding = {
        key: 'z',
        metaOrCtrl: true,
        shift: true,
        alt: false,
      };
      expect(formatBinding(testBinding, 'MacIntel')).toBe('Cmd+Shift+Z');
      expect(formatBinding(testBinding, 'Win32')).toBe('Ctrl+Shift+Z');
    });

    it('applies Ctrl+Y as an alternate redo shortcut only on Windows/Linux and not on macOS', () => {
      const ctrlYEvent = new KeyboardEvent('keydown', {
        key: 'y',
        code: 'KeyY',
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
      });

      const cmdShiftZEvent = new KeyboardEvent('keydown', {
        key: 'z',
        code: 'KeyZ',
        ctrlKey: false,
        metaKey: true,
        shiftKey: true,
        altKey: false,
      });

      const ctrlShiftZEvent = new KeyboardEvent('keydown', {
        key: 'z',
        code: 'KeyZ',
        ctrlKey: true,
        metaKey: false,
        shiftKey: true,
        altKey: false,
      });

      // On macOS: Cmd+Shift+Z matches, but Ctrl+Y does NOT match
      expect(shortcutManager.matches(cmdShiftZEvent, 'redo', { customPlatform: 'MacIntel' })).toBe(true);
      expect(shortcutManager.matches(ctrlYEvent, 'redo', { customPlatform: 'MacIntel' })).toBe(false);

      // On Windows: both Ctrl+Shift+Z and Ctrl+Y match
      expect(shortcutManager.matches(ctrlShiftZEvent, 'redo', { customPlatform: 'Win32' })).toBe(true);
      expect(shortcutManager.matches(ctrlYEvent, 'redo', { customPlatform: 'Win32' })).toBe(true);

      // On Linux: both Ctrl+Shift+Z and Ctrl+Y match
      expect(shortcutManager.matches(ctrlShiftZEvent, 'redo', { customPlatform: 'Linux x86_64' })).toBe(true);
      expect(shortcutManager.matches(ctrlYEvent, 'redo', { customPlatform: 'Linux x86_64' })).toBe(true);
    });

    it('matches decrease/increase brush hardness with realistic shifted KeyboardEvent (key "{" / "}", code BracketLeft / BracketRight, shiftKey true)', () => {
      // Shift+[ on US keyboard emits key="{" and code="BracketLeft"
      const shiftBracketLeftEvent = new KeyboardEvent('keydown', {
        key: '{',
        code: 'BracketLeft',
        shiftKey: true,
      });

      // Shift+] on US keyboard emits key="}" and code="BracketRight"
      const shiftBracketRightEvent = new KeyboardEvent('keydown', {
        key: '}',
        code: 'BracketRight',
        shiftKey: true,
      });

      // Hardness shortcuts must match
      expect(shortcutManager.matches(shiftBracketLeftEvent, 'decrease_brush_hardness')).toBe(true);
      expect(shortcutManager.matches(shiftBracketRightEvent, 'increase_brush_hardness')).toBe(true);

      // Sizing shortcuts must NOT match when Shift is pressed
      expect(shortcutManager.matches(shiftBracketLeftEvent, 'decrease_brush_size')).toBe(false);
      expect(shortcutManager.matches(shiftBracketRightEvent, 'increase_brush_size')).toBe(false);
    });

    it('matches decrease/increase brush size with realistic unshifted KeyboardEvent (key "[" / "]", code BracketLeft / BracketRight, shiftKey false)', () => {
      const bracketLeftEvent = new KeyboardEvent('keydown', {
        key: '[',
        code: 'BracketLeft',
        shiftKey: false,
      });

      const bracketRightEvent = new KeyboardEvent('keydown', {
        key: ']',
        code: 'BracketRight',
        shiftKey: false,
      });

      // Sizing shortcuts must match
      expect(shortcutManager.matches(bracketLeftEvent, 'decrease_brush_size')).toBe(true);
      expect(shortcutManager.matches(bracketRightEvent, 'increase_brush_size')).toBe(true);

      // Hardness shortcuts must NOT match when Shift is false
      expect(shortcutManager.matches(bracketLeftEvent, 'decrease_brush_hardness')).toBe(false);
      expect(shortcutManager.matches(bracketRightEvent, 'increase_brush_hardness')).toBe(false);
    });

    it('matches other shifted symbol keys appropriately (e.g. zoom_in with Shift+= or +, shifted minus, shifted semicolon)', () => {
      const plusEvent = new KeyboardEvent('keydown', {
        key: '+',
        code: 'Equal',
        shiftKey: true,
        metaKey: true,
      });
      expect(shortcutManager.matches(plusEvent, 'zoom_in')).toBe(true);

      const equalEvent = new KeyboardEvent('keydown', {
        key: '=',
        code: 'Equal',
        shiftKey: false,
        metaKey: true,
      });
      expect(shortcutManager.matches(equalEvent, 'zoom_in')).toBe(true);
    });

    it('warns when recording a duplicate binding already assigned to another shortcut', () => {
      const { container } = render(<ShortcutsModal isOpen={true} onClose={() => {}} />);

      expect(container.querySelector('[data-testid="shortcut-conflict-warning"]')).toBeNull();

      const recordBtn = container.querySelector(
        '[data-testid="shortcut-record-toggle_transform_snap"]'
      ) as HTMLButtonElement;
      expect(recordBtn).not.toBeNull();
      fireEvent.click(recordBtn);

      // Record Cmd+O (assigned to Open Image)
      fireEvent.keyDown(window, {
        key: 'o',
        metaKey: true,
        bubbles: true,
      });

      const warning = container.querySelector('[data-testid="shortcut-conflict-warning"]');
      expect(warning).not.toBeNull();
      expect(warning?.textContent).toContain('Warning: Shortcut is already assigned to "Open Image"');

      // Record non-conflicting binding
      fireEvent.click(recordBtn);
      fireEvent.keyDown(window, {
        key: 'k',
        metaKey: true,
        shiftKey: true,
        altKey: true,
        bubbles: true,
      });

      expect(container.querySelector('[data-testid="shortcut-conflict-warning"]')).toBeNull();
    });

    it('renders Fixed shortcuts group in ShortcutsModal for holding/nudge behaviors', () => {
      const { container } = render(<ShortcutsModal isOpen={true} onClose={() => {}} />);

      const fixedGroup = container.querySelector('[data-testid="shortcuts-fixed-group"]');
      expect(fixedGroup).not.toBeNull();

      // Pan Canvas is fixed
      const panRow = container.querySelector('[data-testid="shortcut-row-pan_canvas"]');
      expect(panRow).not.toBeNull();
      expect(panRow?.textContent).toContain('Pan Canvas');
      expect(panRow?.textContent).toContain('Hold Space to pan viewport');

      // Fixed items do NOT have rebind buttons
      expect(container.querySelector('[data-testid="shortcut-record-pan_canvas"]')).toBeNull();
      expect(container.querySelector('[data-testid="shortcut-fixed-pan_canvas"]')).not.toBeNull();
    });
  });

  describe('Overrides-Only Storage and Legacy Key Migration', () => {
    // Copied directly from commit 4376d30 (PR #5) / ba52039 persist() serialization:
    // const record: Record<string, ShortcutBinding> = {};
    // for (const item of this.shortcuts) {
    //   record[item.id] = item.binding;
    // }
    // localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
    function generateOldPersistPayload(customOverrides: Record<string, ShortcutBinding> = {}): string {
      const oldShortcuts: Array<{ id: string; binding: ShortcutBinding }> = [
        { id: 'open_image', binding: { key: 'o', metaOrCtrl: true, shift: false, alt: false } },
        { id: 'import_image_layer', binding: { key: 'o', metaOrCtrl: true, shift: true, alt: false } },
        { id: 'new_project', binding: { key: 'n', metaOrCtrl: true, shift: false, alt: false } },
        { id: 'undo', binding: { key: 'z', metaOrCtrl: true, shift: false, alt: false } },
        { id: 'redo', binding: { key: 'z', metaOrCtrl: true, shift: true, alt: false } },
        { id: 'transform_layer', binding: { key: 't', metaOrCtrl: true, shift: false, alt: false } },
        { id: 'toggle_transform_snap', binding: { key: 't', metaOrCtrl: true, shift: true, alt: false } },
        { id: 'commit_transform', binding: { key: 'enter', metaOrCtrl: false, shift: false, alt: false } },
        { id: 'cancel_transform', binding: { key: 'escape', metaOrCtrl: false, shift: false, alt: false } },
        { id: 'invert_mask', binding: { key: 'i', metaOrCtrl: true, shift: false, alt: false } },
        { id: 'swap_brush_mode', binding: { key: 'x', metaOrCtrl: false, shift: false, alt: false } },
        { id: 'zoom_in', binding: { key: '=', metaOrCtrl: true, shift: false, alt: false } },
        { id: 'zoom_out', binding: { key: '-', metaOrCtrl: true, shift: false, alt: false } },
        { id: 'zoom_fit', binding: { key: '0', metaOrCtrl: true, shift: false, alt: false } },
        { id: 'shortcuts_manager', binding: { key: ',', metaOrCtrl: true, shift: false, alt: false } },
      ];

      const record: Record<string, ShortcutBinding> = {};
      for (const item of oldShortcuts) {
        record[item.id] = customOverrides[item.id] ? { ...customOverrides[item.id] } : item.binding;
      }
      return JSON.stringify(record);
    }

    beforeEach(() => {
      localStorage.clear();
      shortcutManager.init();
    });

    it('migrates legacy key with 0 customizations: writes {} to sentry_shortcuts / circe_shortcuts and leaves no leftover legacy key', () => {
      const legacyPayload = generateOldPersistPayload({});
      localStorage.setItem(LEGACY_STORAGE_KEY, legacyPayload);
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(localStorage.getItem(LEGACY_STORAGE_KEY)).not.toBeNull();

      shortcutManager.init();

      // Legacy key 'sentry_keyboard_shortcuts' must be completely cleaned up
      expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();

      // Primary key (circe_shortcuts) must hold {}
      const stored = localStorage.getItem(STORAGE_KEY);
      expect(stored).not.toBeNull();
      const overrides = JSON.parse(stored!);
      expect(overrides).toEqual({});

      // All shortcuts retain their current code defaults
      for (const item of shortcutManager.getAll()) {
        expect(isSameBinding(item.binding, item.defaultBinding)).toBe(true);
      }
    });

    it('migrates legacy key with 1 customization: keeps override in sentry_shortcuts / circe_shortcuts and leaves no leftover legacy key', () => {
      const customBinding: ShortcutBinding = {
        key: 'k',
        metaOrCtrl: true,
        shift: true,
        alt: false,
      };
      const legacyPayload = generateOldPersistPayload({ open_image: customBinding });
      localStorage.setItem(LEGACY_STORAGE_KEY, legacyPayload);
      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(localStorage.getItem(LEGACY_STORAGE_KEY)).not.toBeNull();

      shortcutManager.init();

      // Legacy key 'sentry_keyboard_shortcuts' must be completely removed
      expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();

      // Primary key stores only the single user override
      const stored = localStorage.getItem(STORAGE_KEY);
      expect(stored).not.toBeNull();
      const overrides = JSON.parse(stored!);
      expect(overrides).toEqual({ open_image: customBinding });

      // Custom shortcut is preserved
      expect(shortcutManager.get('open_image')?.binding).toEqual(customBinding);

      // Unmodified shortcuts retain code defaults
      expect(shortcutManager.get('undo')?.binding).toEqual(shortcutManager.get('undo')?.defaultBinding);
    });

    it('stores overrides only when updated in current app and clears to {} on reset', () => {
      const customBinding: ShortcutBinding = {
        key: 'p',
        metaOrCtrl: true,
        shift: true,
        alt: false,
      };
      shortcutManager.update('open_image', customBinding);

      const stored = localStorage.getItem(STORAGE_KEY);
      expect(stored).not.toBeNull();
      const parsed = JSON.parse(stored!);
      expect(Object.keys(parsed)).toEqual(['open_image']);
      expect(parsed.open_image).toEqual(customBinding);
      expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();

      shortcutManager.reset('open_image');
      const storedAfterReset = localStorage.getItem(STORAGE_KEY);
      expect(storedAfterReset).not.toBeNull();
      const overridesAfterReset = JSON.parse(storedAfterReset!);
      expect(overridesAfterReset).toEqual({});
      expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
    });

    it('migrates legacy array format if encountered and cleans up old legacy key', () => {
      const legacyArray = [
        {
          id: 'undo',
          label: 'Undo',
          category: 'Edit',
          defaultBinding: { key: 'z', metaOrCtrl: true, shift: false, alt: false },
          binding: { key: 'z', metaOrCtrl: true, shift: false, alt: false },
        },
        {
          id: 'open_image',
          label: 'Open Image',
          category: 'File',
          defaultBinding: { key: 'o', metaOrCtrl: true, shift: false, alt: false },
          binding: { key: 'k', metaOrCtrl: true, shift: true, alt: false },
        },
      ];

      localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(legacyArray));

      shortcutManager.init();

      expect(localStorage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
      const stored = localStorage.getItem(STORAGE_KEY);
      expect(stored).not.toBeNull();
      const overrides = JSON.parse(stored!);

      expect(overrides.open_image).toEqual({
        key: 'k',
        metaOrCtrl: true,
        shift: true,
        alt: false,
      });
      expect(overrides.undo).toBeUndefined();
    });
  });
});
