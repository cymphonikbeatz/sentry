import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { render, fireEvent } from '@testing-library/react';
import {
  shortcutManager,
  formatBinding,
  isMacPlatform,
  ShortcutBinding,
} from '../shortcutManager';
import { ShortcutsModal } from '../ShortcutsModal';

interface DiscoveredUsage {
  file: string;
  line: number;
  id: string;
}

interface DiscoveredKeyCheck {
  file: string;
  line: number;
  snippet: string;
}

const SRC_ROOT = path.resolve(__dirname, '../../');

function getAllSourceFiles(dir: string, fileList: string[] = []): string[] {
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

export function scanShortcutsUsage(files: string[]): DiscoveredUsage[] {
  const usages: DiscoveredUsage[] = [];
  // Match shortcutManager.matches(..., '<id>') or shortcutManager.get('<id>') or shortcutManager.update('<id>')
  const usageRegex = /shortcutManager\.(?:matches|get|update|reset)\s*\(\s*(?:[^,]+,\s*)?['"]([a-zA-Z0-9_-]+)['"]/g;

  for (const file of files) {
    // Skip test files when collecting real production usages
    if (file.includes('__tests__') || file.endsWith('.test.ts') || file.endsWith('.test.tsx')) {
      continue;
    }
    const content = fs.readFileSync(file, 'utf-8');
    const lines = content.split('\n');
    lines.forEach((lineText, idx) => {
      let match: RegExpExecArray | null;
      while ((match = usageRegex.exec(lineText)) !== null) {
        usages.push({
          file: path.relative(SRC_ROOT, file),
          line: idx + 1,
          id: match[1],
        });
      }
    });
  }
  return usages;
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

// Allowlist for legitimate non-shortcut key checks (text input commit/cancel, modal capture, raw canvas gestures)
const ALLOWLISTED_PATTERNS: Array<{ filePattern: RegExp; allowedSnippets: RegExp[] }> = [
  {
    filePattern: /ShortcutsModal\.tsx$/,
    allowedSnippets: [
      /e\.key\s*===\s*['"]Escape['"]/,
      /\.includes\(\s*e\.key\s*\)/,
      /e\.key\.toLowerCase\(\)/,
    ],
  },
  {
    filePattern: /PresetManagerModal\.tsx$/,
    allowedSnippets: [
      /e\.key\s*===\s*['"]Enter['"]/,
      /e\.key\s*===\s*['"]Escape['"]/,
    ],
  },
  {
    filePattern: /SettingsPanel\.tsx$/,
    allowedSnippets: [
      /e\.key\s*===\s*['"]Enter['"]/,
      /e\.key\s*===\s*['"]Escape['"]/,
    ],
  },
  {
    filePattern: /LayersPanel\.tsx$/,
    allowedSnippets: [
      /e\.key\s*===\s*['"]Enter['"]/,
      /e\.key\s*===\s*['"]Escape['"]/,
    ],
  },
  {
    filePattern: /Canvas\.tsx$/,
    allowedSnippets: [
      /e\.code\s*===\s*['"]Space['"]/,
      /e\.code\.match\(.*Digit/,
      /e\.key\.match\(.*\[1-9\]/,
      /e\.key\s*===\s*['"]\[['"]/,
      /e\.key\s*===\s*['"]\]['"]/,
    ],
  },
  {
    filePattern: /TransformOverlay\.tsx$/,
    allowedSnippets: [
      /\.includes\(\s*e\.key\s*\)/,
      /e\.key\s*===\s*['"]Arrow/,
    ],
  },
  {
    filePattern: /TopBar\.tsx$/,
    allowedSnippets: [
      /e\.key\s*===\s*['"][yY]['"]/,
    ],
  },
];

export function scanHardcodedKeyChecks(files: string[]): DiscoveredKeyCheck[] {
  const disallowed: DiscoveredKeyCheck[] = [];
  const keyCheckRegex = /(e\.(?:key|code)\s*(?:===|!==|\.match)|\.includes\(\s*e\.key\s*\))/;

  for (const file of files) {
    // Only scan UI code outside shortcutManager and tests
    if (
      !file.includes('/src/ui/') &&
      !file.endsWith('/App.tsx')
    ) {
      continue;
    }
    if (file.endsWith('shortcutManager.ts')) continue;
    if (file.includes('__tests__') || file.endsWith('.test.ts') || file.endsWith('.test.tsx')) continue;

    const content = fs.readFileSync(file, 'utf-8');
    const lines = content.split('\n');

    const allowEntry = ALLOWLISTED_PATTERNS.find((entry) => entry.filePattern.test(file));

    lines.forEach((lineText, idx) => {
      if (keyCheckRegex.test(lineText)) {
        let isAllowed = false;
        if (allowEntry) {
          isAllowed = allowEntry.allowedSnippets.some((snippetRegex) => snippetRegex.test(lineText));
        }
        if (!isAllowed) {
          disallowed.push({
            file: path.relative(SRC_ROOT, file),
            line: idx + 1,
            snippet: lineText.trim(),
          });
        }
      }
    });
  }
  return disallowed;
}

describe('Shortcut Enforcement & Governance', () => {
  const allFiles = getAllSourceFiles(SRC_ROOT);

  it('fails when an unregistered shortcut ID is validated (proves test fails on unregistered ID)', () => {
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

  it('scans src for all shortcutManager id usages and asserts all exist in registry with label, category, defaultBinding', () => {
    const usages = scanShortcutsUsage(allFiles);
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

  it('accurately detects OS platform strings for macOS vs Windows', () => {
    // macOS variants
    expect(isMacPlatform('MacIntel')).toBe(true);
    expect(isMacPlatform('darwin')).toBe(true);
    expect(isMacPlatform('MacPPC')).toBe(true);
    expect(isMacPlatform('Macintosh')).toBe(true);

    // Windows variants
    expect(isMacPlatform('Win32')).toBe(false);
    expect(isMacPlatform('Win64')).toBe(false);
    expect(isMacPlatform('Windows')).toBe(false);
    expect(isMacPlatform('win32')).toBe(false);

    // Linux
    expect(isMacPlatform('Linux x86_64')).toBe(false);

    // Formatted keybinding on Mac vs Windows
    const testBinding: ShortcutBinding = {
      key: 'z',
      metaOrCtrl: true,
      shift: true,
      alt: false,
    };
    const macFormatted = formatBinding(testBinding, 'MacIntel');
    expect(macFormatted).toBe('Cmd+Shift+Z');

    const winFormatted = formatBinding(testBinding, 'Win32');
    expect(winFormatted).toBe('Ctrl+Shift+Z');
  });

  it('warns when recording a duplicate binding already assigned to another shortcut', () => {
    const { container } = render(<ShortcutsModal isOpen={true} onClose={() => {}} />);

    // Warning is not initially shown
    expect(container.querySelector('[data-testid="shortcut-conflict-warning"]')).toBeNull();

    // Start recording for toggle_transform_snap
    const recordBtn = container.querySelector(
      '[data-testid="shortcut-record-toggle_transform_snap"]'
    ) as HTMLButtonElement;
    expect(recordBtn).not.toBeNull();
    fireEvent.click(recordBtn);

    // Record Cmd+O, which is already assigned to "Open Image"
    fireEvent.keyDown(window, {
      key: 'o',
      metaKey: true,
      bubbles: true,
    });

    // Warning should now be visible in DOM
    const warning = container.querySelector('[data-testid="shortcut-conflict-warning"]');
    expect(warning).not.toBeNull();
    expect(warning?.textContent).toContain('Warning: Shortcut is already assigned to "Open Image"');

    // Record non-conflicting binding (Cmd+Shift+Alt+K)
    fireEvent.click(recordBtn);
    fireEvent.keyDown(window, {
      key: 'k',
      metaKey: true,
      shiftKey: true,
      altKey: true,
      bubbles: true,
    });

    // Warning should now be cleared
    expect(container.querySelector('[data-testid="shortcut-conflict-warning"]')).toBeNull();
  });
});
