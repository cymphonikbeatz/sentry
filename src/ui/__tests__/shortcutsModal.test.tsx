import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, fireEvent, act } from '@testing-library/react';
import { ShortcutsModal } from '../ShortcutsModal';
import { shortcutManager, ShortcutItem } from '../shortcutManager';

describe('ShortcutsModal & Dynamic Shortcut Registration', () => {
  beforeEach(() => {
    localStorage.clear();
    shortcutManager.resetAll();
  });

  it('renders ShortcutsModal with Transform tab and snap shortcuts', () => {
    const { container } = render(<ShortcutsModal isOpen={true} onClose={vi.fn()} />);

    // Check modal exists
    expect(container.querySelector('[data-testid="shortcuts-modal"]')).not.toBeNull();

    // Check Transform tab exists
    const tabs = Array.from(container.querySelectorAll('.shortcuts-tab-btn')).map(
      (b) => b.textContent
    );
    expect(tabs).toContain('Transform');

    // Check Toggle Transform Snap row exists
    const snapRow = container.querySelector('[data-testid="shortcut-row-toggle_transform_snap"]');
    expect(snapRow).not.toBeNull();
    expect(snapRow?.textContent).toContain('Toggle Transform Snap');
    expect(snapRow?.textContent).toContain('Transform');
  });

  it('filters shortcuts by category tab when clicking Transform', () => {
    const { container } = render(<ShortcutsModal isOpen={true} onClose={vi.fn()} />);

    const transformTab = Array.from(container.querySelectorAll('.shortcuts-tab-btn')).find(
      (b) => b.textContent === 'Transform'
    ) as HTMLButtonElement;
    expect(transformTab).not.toBeNull();

    fireEvent.click(transformTab);

    // Only transform shortcuts should be rendered
    const rows = container.querySelectorAll('.shortcut-row');
    expect(rows.length).toBeGreaterThanOrEqual(2);

    const labels = Array.from(rows).map(
      (r) => r.querySelector('.shortcut-label')?.textContent
    );
    expect(labels).toContain('Toggle Transform Snap');
    expect(labels).toContain('Free Transform Layer');
    expect(labels).not.toContain('Open Image');
  });

  it('filters shortcuts live with the search bar (e.g. searching "snap")', () => {
    const { container } = render(<ShortcutsModal isOpen={true} onClose={vi.fn()} />);

    const searchInput = container.querySelector(
      '[data-testid="shortcuts-search-input"]'
    ) as HTMLInputElement;
    expect(searchInput).not.toBeNull();

    fireEvent.change(searchInput, { target: { value: 'snap' } });

    const rows = container.querySelectorAll('.shortcut-row');
    expect(rows.length).toBe(1);
    expect(rows[0].querySelector('.shortcut-label')?.textContent).toBe('Toggle Transform Snap');

    // Clear search
    fireEvent.change(searchInput, { target: { value: '' } });
    expect(container.querySelectorAll('.shortcut-row').length).toBeGreaterThan(5);
  });

  it('dynamically registers a new shortcut via shortcutManager.register and reflects in Manager', () => {
    const { container } = render(<ShortcutsModal isOpen={true} onClose={vi.fn()} />);

    // Verify custom shortcut doesn't exist yet
    expect(container.querySelector('[data-testid="shortcut-row-custom_plugin_action"]')).toBeNull();

    // Register new shortcut dynamically
    const newShortcut: ShortcutItem = {
      id: 'custom_plugin_action',
      label: 'Custom Plugin Snap Alignment',
      category: 'Transform',
      defaultBinding: { key: 'a', metaOrCtrl: true, shift: true, alt: false },
      binding: { key: 'a', metaOrCtrl: true, shift: true, alt: false },
    };

    act(() => {
      shortcutManager.register(newShortcut);
    });

    // Check that it now immediately appears in the Shortcut Manager!
    const row = container.querySelector('[data-testid="shortcut-row-custom_plugin_action"]');
    expect(row).not.toBeNull();
    expect(row?.textContent).toContain('Custom Plugin Snap Alignment');

    // Cleanup
    shortcutManager.unregister('custom_plugin_action');
  });

  it('records and updates shortcut binding via recording UI', () => {
    const { container } = render(<ShortcutsModal isOpen={true} onClose={vi.fn()} />);

    const recordBtn = container.querySelector(
      '[data-testid="shortcut-record-toggle_transform_snap"]'
    ) as HTMLButtonElement;
    expect(recordBtn).not.toBeNull();

    // Click to start recording
    fireEvent.click(recordBtn);
    expect(recordBtn.classList.contains('recording')).toBe(true);

    // Press Cmd+K
    fireEvent.keyDown(window, {
      key: 'k',
      metaKey: true,
      bubbles: true,
    });

    expect(recordBtn.classList.contains('recording')).toBe(false);

    // Check shortcut was updated
    const item = shortcutManager.get('toggle_transform_snap');
    expect(item?.binding.key).toBe('k');
    expect(item?.binding.metaOrCtrl).toBe(true);
  });
});
