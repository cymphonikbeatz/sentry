import React, { useState, useRef, useEffect } from 'react';
import {
  FolderOpen,
  Download,
  FilePlus,
  Save,
  Undo2,
  Redo2,
  Bookmark,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Check,
  Keyboard,
} from 'lucide-react';
import { useLayerStore, layerStore } from '../layers/store';

export interface MenuBarProps {
  onOpenImage: () => void;
  onAddImageLayer?: () => void;
  onNewProject: () => void;
  onOpenPresetManager: () => void;
  onOpenShortcuts?: () => void;
  onToggleSidebar: () => void;
  onToggleLayers: () => void;
  onToggleSettings: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomFit: () => void;
  showSidebar: boolean;
  showLayers: boolean;
  showSettings: boolean;
}

export const MenuBar: React.FC<MenuBarProps> = ({
  onOpenImage,
  onAddImageLayer,
  onNewProject,
  onOpenPresetManager,
  onOpenShortcuts,
  onToggleSidebar,
  onToggleLayers,
  onToggleSettings,
  onZoomIn,
  onZoomOut,
  onZoomFit,
  showSidebar,
  showLayers,
  showSettings,
}) => {
  const [openMenu, setOpenMenu] = useState<'file' | 'edit' | 'settings' | 'view' | null>(null);
  const menuBarRef = useRef<HTMLDivElement>(null);

  const canUndo = useLayerStore(() => layerStore.canUndo);
  const canRedo = useLayerStore(() => layerStore.canRedo);

  // Close menus when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };

    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleMenuClick = (menu: 'file' | 'edit' | 'settings' | 'view') => {
    setOpenMenu((current) => (current === menu ? null : menu));
  };

  const handleItemClick = (action: () => void) => {
    action();
    setOpenMenu(null);
  };

  return (
    <div className="menubar" ref={menuBarRef}>
      {/* File Menu */}
      <div className="menubar-item-wrap">
        <button
          className={`menubar-trigger ${openMenu === 'file' ? 'active' : ''}`}
          onClick={() => handleMenuClick('file')}
        >
          File
        </button>

        {openMenu === 'file' && (
          <div className="menubar-dropdown">
            <button className="menu-action" onClick={() => handleItemClick(onOpenImage)}>
              <div className="menu-action-left">
                <FolderOpen size={13} />
                <span>Open Image...</span>
              </div>
              <span className="menu-shortcut">Cmd+O</span>
            </button>

            {onAddImageLayer && (
              <button className="menu-action" onClick={() => handleItemClick(onAddImageLayer)}>
                <div className="menu-action-left">
                  <FolderOpen size={13} style={{ color: 'var(--accent)' }} />
                  <span>Import Image Layer...</span>
                </div>
                <span className="menu-shortcut">Cmd+Shift+O</span>
              </button>
            )}

            <button className="menu-action" onClick={() => handleItemClick(onNewProject)}>
              <div className="menu-action-left">
                <FilePlus size={13} />
                <span>New Project</span>
              </div>
              <span className="menu-shortcut">Cmd+N</span>
            </button>

            <button
              className="menu-action disabled"
              title="Save Project (.sentry file format coming in Phase 9)"
            >
              <div className="menu-action-left">
                <Save size={13} />
                <span>Save Project</span>
              </div>
              <span className="menu-tag">Phase 9</span>
            </button>

            <div className="menu-divider" />

            <button
              className="menu-action disabled"
              title="Export Full-Res Render (coming in Phase 9)"
            >
              <div className="menu-action-left">
                <Download size={13} />
                <span>Export Image...</span>
              </div>
              <span className="menu-tag">Phase 9</span>
            </button>
          </div>
        )}
      </div>

      {/* Edit Menu */}
      <div className="menubar-item-wrap">
        <button
          className={`menubar-trigger ${openMenu === 'edit' ? 'active' : ''}`}
          onClick={() => handleMenuClick('edit')}
        >
          Edit
        </button>

        {openMenu === 'edit' && (
          <div className="menubar-dropdown">
            <button
              className={`menu-action ${!canUndo ? 'disabled' : ''}`}
              disabled={!canUndo}
              onClick={() => handleItemClick(() => layerStore.undo())}
            >
              <div className="menu-action-left">
                <Undo2 size={13} />
                <span>Undo</span>
              </div>
              <span className="menu-shortcut">Cmd+Z</span>
            </button>

            <button
              className={`menu-action ${!canRedo ? 'disabled' : ''}`}
              disabled={!canRedo}
              onClick={() => handleItemClick(() => layerStore.redo())}
            >
              <div className="menu-action-left">
                <Redo2 size={13} />
                <span>Redo</span>
              </div>
              <span className="menu-shortcut">Shift+Cmd+Z</span>
            </button>

            <div className="menu-divider" />

            <button
              className="menu-action"
              onClick={() => handleItemClick(onOpenPresetManager)}
            >
              <div className="menu-action-left">
                <Bookmark size={13} style={{ color: 'var(--accent)' }} />
                <span>Manage Presets...</span>
              </div>
            </button>
          </div>
        )}
      </div>

      {/* Settings Menu */}
      <div className="menubar-item-wrap">
        <button
          className={`menubar-trigger ${openMenu === 'settings' ? 'active' : ''}`}
          onClick={() => handleMenuClick('settings')}
          data-testid="menu-settings-trigger"
        >
          Settings
        </button>

        {openMenu === 'settings' && (
          <div className="menubar-dropdown">
            {onOpenShortcuts && (
              <button
                className="menu-action"
                onClick={() => handleItemClick(onOpenShortcuts)}
                data-testid="menu-action-shortcuts"
              >
                <div className="menu-action-left">
                  <Keyboard size={13} style={{ color: 'var(--accent)' }} />
                  <span>Keyboard Shortcuts...</span>
                </div>
                <span className="menu-shortcut">Cmd+,</span>
              </button>
            )}

            <button
              className="menu-action"
              onClick={() => handleItemClick(onOpenPresetManager)}
            >
              <div className="menu-action-left">
                <Bookmark size={13} style={{ color: 'var(--accent)' }} />
                <span>Preset Manager...</span>
              </div>
            </button>
          </div>
        )}
      </div>

      {/* View Menu */}
      <div className="menubar-item-wrap">
        <button
          className={`menubar-trigger ${openMenu === 'view' ? 'active' : ''}`}
          onClick={() => handleMenuClick('view')}
        >
          View
        </button>

        {openMenu === 'view' && (
          <div className="menubar-dropdown">
            <button className="menu-action" onClick={() => handleItemClick(onToggleSidebar)}>
              <div className="menu-action-left">
                <span className="menu-check">{showSidebar && <Check size={12} />}</span>
                <span>Sidebar (Effects & Presets)</span>
              </div>
            </button>

            <button className="menu-action" onClick={() => handleItemClick(onToggleLayers)}>
              <div className="menu-action-left">
                <span className="menu-check">{showLayers && <Check size={12} />}</span>
                <span>Layers Panel</span>
              </div>
            </button>

            <button className="menu-action" onClick={() => handleItemClick(onToggleSettings)}>
              <div className="menu-action-left">
                <span className="menu-check">{showSettings && <Check size={12} />}</span>
                <span>Inspector (Settings)</span>
              </div>
            </button>

            <div className="menu-divider" />

            <button className="menu-action" onClick={() => handleItemClick(onZoomIn)}>
              <div className="menu-action-left">
                <ZoomIn size={13} />
                <span>Zoom In</span>
              </div>
              <span className="menu-shortcut">Cmd++</span>
            </button>

            <button className="menu-action" onClick={() => handleItemClick(onZoomOut)}>
              <div className="menu-action-left">
                <ZoomOut size={13} />
                <span>Zoom Out</span>
              </div>
              <span className="menu-shortcut">Cmd+-</span>
            </button>

            <button className="menu-action" onClick={() => handleItemClick(onZoomFit)}>
              <div className="menu-action-left">
                <Maximize2 size={13} />
                <span>Fit to Window (Reset Zoom)</span>
              </div>
              <span className="menu-shortcut">Cmd+0</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
