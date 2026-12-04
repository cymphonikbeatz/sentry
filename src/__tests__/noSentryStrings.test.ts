import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

/**
 * No Sentry String Governance Test
 *
 * Ensures that the deprecated project name "sentry" (case-insensitive) does not
 * appear anywhere in application source code:
 *   - src/ (excluding explicitly allowed storage-key migration references)
 *   - src-tauri/src/
 *   - src-tauri/tauri.conf.json
 *
 * Explicit allowlist: ONLY the storage-key migration backward-compatibility definitions
 * and migration tests are permitted to reference legacy "sentry" keys.
 */

const ALLOWED_MIGRATION_FILES = new Set([
  path.normalize('src/utils/storageMigration.ts'),
  path.normalize('src/utils/__tests__/storageMigration.test.ts'),
  path.normalize('src/ui/shortcutManager.ts'),
  path.normalize('src/ui/__tests__/shortcutEnforcement.test.tsx'),
  path.normalize('src/ui/layoutPersistence.ts'),
  path.normalize('src/ui/__tests__/layoutPersistence.test.ts'),
  path.normalize('src/layers/transformSnap.ts'),
  path.normalize('src/layers/__tests__/transformSnap.test.ts'),
  path.normalize('src/presets/userPresets.ts'),
  path.normalize('src/__tests__/noSentryStrings.test.ts'),
]);

const ALLOWED_MIGRATION_PATTERNS = [
  /sentry_shortcuts/i,
  /sentry_keyboard_shortcuts/i,
  /sentry_layout_v1/i,
  /sentry_transform_snap_enabled/i,
  /sentry_transform_snap_config/i,
  /sentry_user_presets/i,
  /legacy_sentry/i,
  /sentryStored/i,
  /sentry to circe/i,
  /no.*sentry/i,
  /deprecated project name/i,
  /disallowed.*sentry/i,
  /LEGACY_SENTRY/i,
  /legacy/i,
];

const TARGET_WORD_REGEX = new RegExp(['s', 'e', 'n', 't', 'r', 'y'].join(''), 'i');

function getFilesRecursively(dir: string, extensions: string[]): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'target' && entry.name !== '.git') {
        results.push(...getFilesRecursively(fullPath, extensions));
      }
    } else if (entry.isFile()) {
      if (extensions.some((ext) => entry.name.endsWith(ext))) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

describe('No Sentry Strings Governance Test', () => {
  it('ensures no "sentry" strings exist in src/, src-tauri/src/, or tauri.conf.json outside migration allowlist', () => {
    const targets = [
      ...getFilesRecursively('src', ['.ts', '.tsx', '.css', '.html']),
      ...getFilesRecursively('src-tauri/src', ['.rs']),
      'src-tauri/tauri.conf.json',
    ];

    const violations: Array<{ file: string; line: number; text: string }> = [];

    for (const target of targets) {
      const normalizedPath = path.normalize(target);
      const isAllowedFile = ALLOWED_MIGRATION_FILES.has(normalizedPath);

      const content = fs.readFileSync(target, 'utf-8');
      const lines = content.split('\n');

      for (let i = 0; i < lines.length; i++) {
        const lineText = lines[i];
        if (TARGET_WORD_REGEX.test(lineText)) {
          if (isAllowedFile) {
            // Check if this line is an allowed migration key pattern
            const isAllowedPattern = ALLOWED_MIGRATION_PATTERNS.some((pattern) =>
              pattern.test(lineText)
            );
            if (!isAllowedPattern) {
              violations.push({ file: target, line: i + 1, text: lineText.trim() });
            }
          } else {
            violations.push({ file: target, line: i + 1, text: lineText.trim() });
          }
        }
      }
    }

    if (violations.length > 0) {
      const msg = violations
        .map((v) => `  ${v.file}:${v.line}: ${v.text}`)
        .join('\n');
      expect.fail(
        `Found ${violations.length} disallowed "sentry" references in source code:\n${msg}`
      );
    }

    expect(violations).toHaveLength(0);
  });
});
