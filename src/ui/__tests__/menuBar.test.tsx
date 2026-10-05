import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { MenuBar } from '../MenuBar';

describe('MenuBar Small Fixes (Item G)', () => {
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
});
