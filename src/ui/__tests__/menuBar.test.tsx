import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { MenuBar } from '../MenuBar';
import { shortcutManager, isMacPlatform } from '../shortcutManager';
import { layerStore } from '../../layers/store';

describe('MenuBar Shortcut Sync & Transform Menu (Item A & G)', () => {
  beforeEach(() => {
    cleanup();
    shortcutManager.resetAll();
    layerStore.newProject();
  });

  afterEach(() => {
    cleanup();
    shortcutManager.resetAll();
  });

  it('renders Manage Presets only in Settings menu and not in Edit menu', () => {
    const handleOpenPresetManager = vi.fn();
    const { getByText, queryByText } = render(
      <MenuBar
        onOpenImage={vi.fn()}
        onNewProject={vi.fn()}
        showSidebar={true}
        showLayers={true}
        showSettings={true}
        onToggleSidebar={vi.fn()}
        onToggleLayers={vi.fn()}
        onToggleSettings={vi.fn()}
        onZoomIn={vi.fn()}
        onZoomOut={vi.fn()}
        onZoomFit={vi.fn()}
        onOpenPresetManager={handleOpenPresetManager}
        onOpenShortcuts={vi.fn()}
      />
    );

    // Open Edit menu
    fireEvent.click(getByText('Edit'));
    expect(queryByText('Manage Presets...')).toBeNull();
    expect(getByText('Undo')).not.toBeNull();
    expect(getByText('Redo')).not.toBeNull();

    // Open Settings menu
    fireEvent.click(getByText('Settings'));
    const presetsBtn = getByText('Manage Presets...');
    expect(presetsBtn).not.toBeNull();
    fireEvent.click(presetsBtn);
    expect(handleOpenPresetManager).toHaveBeenCalledTimes(1);
  });

  it('displays live shortcuts and updates when rebind occurs, resetting on resetAll', () => {
    const mod = isMacPlatform() ? 'Cmd' : 'Ctrl';
    const { getByTestId } = render(
      <MenuBar
        onOpenImage={vi.fn()}
        onNewProject={vi.fn()}
        showSidebar={true}
        showLayers={true}
        showSettings={true}
        onToggleSidebar={vi.fn()}
        onToggleLayers={vi.fn()}
        onToggleSettings={vi.fn()}
        onZoomIn={vi.fn()}
        onZoomOut={vi.fn()}
        onZoomFit={vi.fn()}
        onOpenPresetManager={vi.fn()}
      />
    );

    // 1. Initial Edit Menu: Undo should show default binding formatted for current platform
    fireEvent.click(getByTestId('menu-edit-trigger'));
    const undoAction = getByTestId('menu-action-undo');
    expect(undoAction.textContent).toContain(`${mod}+Z`);

    // 2. Rebind Undo to Mod+Shift+U
    act(() => {
      shortcutManager.update('undo', {
        key: 'u',
        metaOrCtrl: true,
        shift: true,
        alt: false,
      });
    });

    // Label should update live in the open menu
    expect(undoAction.textContent).toContain(`${mod}+Shift+U`);

    // 3. Reset All Shortcuts: Undo should return to Mod+Z
    act(() => {
      shortcutManager.resetAll();
    });
    expect(undoAction.textContent).toContain(`${mod}+Z`);

    // 4. Unbound item shows nothing
    act(() => {
      shortcutManager.update('undo', {
        key: '',
        metaOrCtrl: false,
        shift: false,
        alt: false,
      });
    });
    // With empty key, menu-shortcut element should not render inside undo button
    const undoShortcut = undoAction.querySelector('.menu-shortcut');
    expect(undoShortcut).toBeNull();
  });

  it('covers Transform menu items and disables them when no image layer is active', () => {
    const handleToggleTransform = vi.fn();
    const handleToggleSnap = vi.fn();

    const { getByTestId } = render(
      <MenuBar
        onOpenImage={vi.fn()}
        onNewProject={vi.fn()}
        showSidebar={true}
        showLayers={true}
        showSettings={true}
        onToggleSidebar={vi.fn()}
        onToggleLayers={vi.fn()}
        onToggleSettings={vi.fn()}
        onZoomIn={vi.fn()}
        onZoomOut={vi.fn()}
        onZoomFit={vi.fn()}
        onOpenPresetManager={vi.fn()}
        onToggleTransform={handleToggleTransform}
        onToggleTransformSnap={handleToggleSnap}
      />
    );

    // Open Transform menu without active image layer
    fireEvent.click(getByTestId('menu-transform-trigger'));
    const transformBtn = getByTestId('menu-action-transform-layer') as HTMLButtonElement;
    const snapBtn = getByTestId('menu-action-toggle-snap') as HTMLButtonElement;

    expect(transformBtn.disabled).toBe(true);
    expect(snapBtn.disabled).toBe(true);
    expect(transformBtn.className).toContain('disabled');
    expect(snapBtn.className).toContain('disabled');

    // Clicking disabled items should not call handlers (and does not close menu)
    fireEvent.click(transformBtn);
    expect(handleToggleTransform).not.toHaveBeenCalled();

    // Close the transform menu
    fireEvent.click(getByTestId('menu-transform-trigger'));

    // Now add an image layer and make it active
    act(() => {
      const layer = layerStore.addImageLayer({ name: 'Test Image', imageAssetId: 'asset-123' });
      layerStore.setActiveLayer(layer.id);
    });

    // Reopen transform menu
    fireEvent.click(getByTestId('menu-transform-trigger'));
    const activeTransformBtn = getByTestId('menu-action-transform-layer') as HTMLButtonElement;
    const activeSnapBtn = getByTestId('menu-action-toggle-snap') as HTMLButtonElement;

    expect(activeTransformBtn.disabled).toBe(false);
    expect(activeSnapBtn.disabled).toBe(false);

    fireEvent.click(activeTransformBtn);
    expect(handleToggleTransform).toHaveBeenCalledTimes(1);

    // Clicking an active menu item closes the dropdown, so reopen to click snap
    fireEvent.click(getByTestId('menu-transform-trigger'));
    const reOpenedSnapBtn = getByTestId('menu-action-toggle-snap') as HTMLButtonElement;
    fireEvent.click(reOpenedSnapBtn);
    expect(handleToggleSnap).toHaveBeenCalledTimes(1);
  });
});
