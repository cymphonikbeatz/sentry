import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { render, fireEvent } from '@testing-library/react';
import {
  shortcutManager,
  formatBinding,
  isMacPlatform,
  ShortcutBinding,
  LAYER_VISIBILITY_SHORTCUT_IDS,
  NUDGE_SHORTCUT_IDS,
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
      /key:\s*e\.key\.toLowerCase\(\)/,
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

// Hardened scanner regex covering: event.key, evt.key, ev.code, e.keyCode, switch (x.key), and .includes(x.key)
export const HARDCODED_KEY_REGEX = /(?:(?:e|ev|evt|event)\.(?:key|code|keyCode)|\bswitch\s*\([^)]*\.key\s*\)|\.includes\s*\([^)]*\.key\s*\))/;

export function checkLineForHardcodedKey(
  lineText: string,
  filePath: string,
  lineNum: number
): DiscoveredKeyCheck | null {
  if (HARDCODED_KEY_REGEX.test(lineText)) {
    const allowEntry = ALLOWLISTED_PATTERNS.find((entry) => entry.filePattern.test(filePath));
    let isAllowed = false;
    if (allowEntry) {
      isAllowed = allowEntry.allowedSnippets.some((snippetRegex) => snippetRegex.test(lineText));
    }
    if (!isAllowed) {
      return {
        file: filePath,
        line: lineNum,
        snippet: lineText.trim(),
      };
    }
  }
  return null;
}

export function scanHardcodedKeyChecks(files: string[]): DiscoveredKeyCheck[] {
  const disallowed: DiscoveredKeyCheck[] = [];

  for (const file of files) {
    if (!file.includes('/src/ui/') && !file.endsWith('/App.tsx')) {
      continue;
    }
    if (file.endsWith('shortcutManager.ts')) continue;
    if (file.includes('__tests__') || file.endsWith('.test.ts') || file.endsWith('.test.tsx')) continue;

    const content = fs.readFileSync(file, 'utf-8');
    const lines = content.split('\n');

    lines.forEach((lineText, idx) => {
      const violation = checkLineForHardcodedKey(lineText, path.relative(SRC_ROOT, file), idx + 1);
      if (violation) {
        disallowed.push(violation);
      }
    });
  }
  return disallowed;
}

describe('Shortcut Enforcement & Hardened Governance', () => {
  const allFiles = getAllSourceFiles(SRC_ROOT);

  describe('Scanner hardening: Deliberate failure examples', () => {
    it('fails scanner on "event.key" pattern', () => {
      const snippet = "if (event.key === 'Delete') { handleDelete(); }";
      const violation = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 12);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
    });

    it('fails scanner on "evt.key" pattern', () => {
      const snippet = "if (evt.key === 'Backspace') { remove(); }";
      const violation = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 15);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
    });

    it('fails scanner on "ev.code" pattern', () => {
      const snippet = "if (ev.code === 'Space') { triggerPan(); }";
      const violation = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 20);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
    });

    it('fails scanner on "e.keyCode" pattern', () => {
      const snippet = "if (e.keyCode === 27) { closeModal(); }";
      const violation = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 25);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
    });

    it('fails scanner on "switch (x.key)" pattern', () => {
      const snippet = "switch (e.key) { case 'ArrowUp': break; }";
      const violation = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 30);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
    });

    it('fails scanner on ".includes(x.key)" pattern outside allowlist', () => {
      const snippet = "if (['a', 'b', 'c'].includes(e.key)) { doSomething(); }";
      const violation = checkLineForHardcodedKey(snippet, 'src/ui/CustomWidget.tsx', 35);
      expect(violation).not.toBeNull();
      expect(violation?.snippet).toBe(snippet);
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

    it('scans UI code outside shortcutManager for hardcoded key checks and ensures all match explicit allowlist', () => {
      const disallowedChecks = scanHardcodedKeyChecks(allFiles);
      if (disallowedChecks.length > 0) {
        console.error(
          'Disallowed hardcoded key checks found:\n' +
            disallowedChecks
              .map((c) => `  ${c.file}:${c.line} -> ${c.snippet}`)
              .join('\n')
        );
      }
      expect(disallowedChecks).toEqual([]);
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

    it('supports alternate bindings: Redo matches Ctrl+Y on Windows and Cmd+Shift+Z', () => {
      // Primary binding: Cmd+Shift+Z
      const primaryMacEvent = new KeyboardEvent('keydown', {
        key: 'z',
        metaKey: true,
        shiftKey: true,
      });
      expect(shortcutManager.matches(primaryMacEvent, 'redo')).toBe(true);

      // Alternate binding: Ctrl+Y
      const altWinEvent = new KeyboardEvent('keydown', {
        key: 'y',
        ctrlKey: true,
        shiftKey: false,
      });
      expect(shortcutManager.matches(altWinEvent, 'redo')).toBe(true);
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

    it('migration test: stale localStorage without new shortcuts preserves all newly added defaults', () => {
      localStorage.clear();
      // Simulate stale storage from an older version that only had open_image and undo
      const legacyStorage = {
        open_image: { key: 'o', metaOrCtrl: true, shift: false, alt: false },
        undo: { key: 'u', metaOrCtrl: true, shift: false, alt: false }, // customized undo
      };
      localStorage.setItem('sentry_keyboard_shortcuts', JSON.stringify(legacyStorage));

      // Reset and trigger load
      shortcutManager.resetAll();

      const all = shortcutManager.getAll();
      const snap = all.find((s) => s.id === 'toggle_transform_snap');
      expect(snap).toBeDefined();
      expect(snap?.binding.key).toBe('t');
      expect(snap?.binding.shift).toBe(true);

      const pan = all.find((s) => s.id === 'pan_canvas');
      expect(pan).toBeDefined();
      expect(pan?.isFixed).toBe(true);

      const layer1 = all.find((s) => s.id === 'toggle_layer_visibility_1');
      expect(layer1).toBeDefined();
      expect(layer1?.binding.key).toBe('1');
    });
  });
});
