import { describe, it, expect, beforeEach, afterEach } from 'vitest';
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
});
