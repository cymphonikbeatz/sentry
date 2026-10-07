import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, act, cleanup } from '@testing-library/react';
import { App } from '../../App';
import { layerStore } from '../../layers/store';
import { shortcutManager } from '../shortcutManager';

describe('New Project Confirmation Modal (Item D)', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    shortcutManager.resetAll();
    layerStore.newProject();
  });

  afterEach(() => {
    cleanup();
    shortcutManager.resetAll();
  });

  it('resets immediately without modal if there are no unsaved changes', () => {
    const { getByTestId, queryByTestId } = render(<App />);

    expect(layerStore.hasUnsavedChanges).toBe(false);

    // Open File menu and click New Project
    fireEvent.click(getByTestId('menu-file-trigger'));
    const newProjectBtn = getByTestId('menu-action-new-project');
    fireEvent.click(newProjectBtn);

    // No confirmation dialog should appear
    expect(queryByTestId('confirm-new-project-modal')).toBeNull();
  });

  it('prompts confirmation when unsaved changes exist, allowing Cancel or Discard', () => {
    const { getByTestId, queryByTestId, getByText } = render(<App />);

    // Add a layer to create unsaved changes
    act(() => {
      layerStore.addEffectLayer('exposure');
    });
    expect(layerStore.hasUnsavedChanges).toBe(true);
    expect(layerStore.getState().layers.length).toBe(2);

    // Click New Project in File menu
    fireEvent.click(getByTestId('menu-file-trigger'));
    fireEvent.click(getByTestId('menu-action-new-project'));

    // Modal appears with required prompt
    const modal = getByTestId('confirm-new-project-modal');
    expect(modal).not.toBeNull();
    expect(getByText(/You have unsaved changes\. Discard and start a new project\?/i)).not.toBeNull();

    // 1. Click Cancel: modal closes, changes preserved
    const cancelBtn = getByTestId('confirm-new-project-cancel');
    fireEvent.click(cancelBtn);
    expect(queryByTestId('confirm-new-project-modal')).toBeNull();
    expect(layerStore.getState().layers.length).toBe(2);
    expect(layerStore.hasUnsavedChanges).toBe(true);

    // 2. Click New Project again, then click Discard
    fireEvent.click(getByTestId('menu-file-trigger'));
    fireEvent.click(getByTestId('menu-action-new-project'));
    expect(getByTestId('confirm-new-project-modal')).not.toBeNull();

    const discardBtn = getByTestId('confirm-new-project-discard');
    fireEvent.click(discardBtn);

    // Modal closes, project is reset to clean initial state, hasUnsavedChanges is false
    expect(queryByTestId('confirm-new-project-modal')).toBeNull();
    expect(layerStore.getState().layers.length).toBe(1);
    expect(layerStore.hasUnsavedChanges).toBe(false);
  });

  it('sets initial focus to Cancel, allows Escape to cancel, and does not trigger Discard on Enter unless Discard is focused', () => {
    const { getByTestId, queryByTestId } = render(<App />);

    act(() => {
      layerStore.addEffectLayer('exposure');
    });
    expect(layerStore.hasUnsavedChanges).toBe(true);

    // Open File -> New Project
    fireEvent.click(getByTestId('menu-file-trigger'));
    fireEvent.click(getByTestId('menu-action-new-project'));
    expect(getByTestId('confirm-new-project-modal')).not.toBeNull();

    // 1. Initial focus must be Cancel
    const cancelBtn = getByTestId('confirm-new-project-cancel');
    expect(document.activeElement).toBe(cancelBtn);

    // 2. Pressing Enter when Cancel is focused cancels (does NOT discard)
    fireEvent.keyDown(cancelBtn, { key: 'Enter', code: 'Enter' });
    expect(queryByTestId('confirm-new-project-modal')).toBeNull();
    expect(layerStore.getState().layers.length).toBe(2);
    expect(layerStore.hasUnsavedChanges).toBe(true);

    // 3. Re-open modal and test Escape key cancels
    fireEvent.click(getByTestId('menu-file-trigger'));
    fireEvent.click(getByTestId('menu-action-new-project'));
    expect(getByTestId('confirm-new-project-modal')).not.toBeNull();

    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    expect(queryByTestId('confirm-new-project-modal')).toBeNull();
    expect(layerStore.getState().layers.length).toBe(2);
    expect(layerStore.hasUnsavedChanges).toBe(true);

    // 4. Re-open modal and test Enter key when Discard is focused discards
    fireEvent.click(getByTestId('menu-file-trigger'));
    fireEvent.click(getByTestId('menu-action-new-project'));
    expect(getByTestId('confirm-new-project-modal')).not.toBeNull();

    const newDiscardBtn = getByTestId('confirm-new-project-discard');
    newDiscardBtn.focus();
    expect(document.activeElement).toBe(newDiscardBtn);
    fireEvent.keyDown(newDiscardBtn, { key: 'Enter', code: 'Enter' });

    expect(queryByTestId('confirm-new-project-modal')).toBeNull();
    expect(layerStore.getState().layers.length).toBe(1);
    expect(layerStore.hasUnsavedChanges).toBe(false);
  });

  it('guards Open Image when unsaved changes exist and allows Cancel or Discard', () => {
    const { getByTestId, queryByTestId, getByText } = render(<App />);

    act(() => {
      layerStore.addEffectLayer('exposure');
    });
    expect(layerStore.hasUnsavedChanges).toBe(true);

    // Click Open in File menu
    fireEvent.click(getByTestId('menu-file-trigger'));
    fireEvent.click(getByTestId('menu-action-open-image'));

    // Modal appears with Open Image specific text
    expect(getByTestId('confirm-new-project-modal')).not.toBeNull();
    expect(getByText(/You have unsaved changes\. Discard and open an image\?/i)).not.toBeNull();

    // Cancel preserves state
    fireEvent.click(getByTestId('confirm-new-project-cancel'));
    expect(queryByTestId('confirm-new-project-modal')).toBeNull();
    expect(layerStore.getState().layers.length).toBe(2);
    expect(layerStore.hasUnsavedChanges).toBe(true);

    // Open again and click Discard
    fireEvent.click(getByTestId('menu-file-trigger'));
    fireEvent.click(getByTestId('menu-action-open-image'));
    expect(getByTestId('confirm-new-project-modal')).not.toBeNull();

    fireEvent.click(getByTestId('confirm-new-project-discard'));
    expect(queryByTestId('confirm-new-project-modal')).toBeNull();
    expect(layerStore.getState().layers.length).toBe(1);
    expect(layerStore.hasUnsavedChanges).toBe(false);
  });

  it('triggers new project and open image guards via Cmd+N and Cmd+O shortcuts', () => {
    const { getByTestId, queryByTestId } = render(<App />);

    act(() => {
      layerStore.addEffectLayer('exposure');
    });
    expect(layerStore.hasUnsavedChanges).toBe(true);

    // Press Cmd+N
    fireEvent.keyDown(window, { key: 'n', code: 'KeyN', metaKey: true });
    expect(getByTestId('confirm-new-project-modal')).not.toBeNull();

    // Cancel modal
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    expect(queryByTestId('confirm-new-project-modal')).toBeNull();

    // Press Cmd+O
    fireEvent.keyDown(window, { key: 'o', code: 'KeyO', metaKey: true });
    expect(getByTestId('confirm-new-project-modal')).not.toBeNull();

    // Cancel modal
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    expect(queryByTestId('confirm-new-project-modal')).toBeNull();
  });

  it('triggers exactly one call per keypress without duplicate events (new_project)', () => {
    render(<App />);

    const newProjectSpy = vi.spyOn(layerStore, 'newProject');
    act(() => {
      layerStore.newProject();
    });
    newProjectSpy.mockClear();

    // Exactly one keydown event fires handler exactly once
    fireEvent.keyDown(window, { key: 'n', code: 'KeyN', metaKey: true });
    expect(newProjectSpy).toHaveBeenCalledTimes(1);

    newProjectSpy.mockRestore();
  });

  it('triggers exactly one open_image call and file dialog per keypress without duplicate events', () => {
    const { container } = render(<App />);

    const fileInputs = container.querySelectorAll('input[type="file"]');
    const bgFileInput = fileInputs[0] as HTMLInputElement;
    const clickSpy = vi.spyOn(bgFileInput, 'click');

    // Exactly one keydown event fires file dialog click exactly once
    fireEvent.keyDown(window, { key: 'o', code: 'KeyO', metaKey: true });
    expect(clickSpy).toHaveBeenCalledTimes(1);

    clickSpy.mockRestore();
  });
});


