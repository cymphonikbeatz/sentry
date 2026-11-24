import React, { useState, useRef, useEffect } from 'react';
import { PROJECT_FILE_EXTENSION } from '../constants';
import './MenuBar.css';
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
  Move,
  Magnet,
} from 'lucide-react';
import { useLayerStore, layerStore } from '../layers/store';
import { useShortcuts, formatBinding } from './shortcutManager';

export interface MenuBarProps {
  onOpenImage: () => void;
  onAddImageLayer?: () => void;
  onNewProject: () => void;
  onOpenPresetManager: () => void;
  onOpenShortcuts?: () => void;
  onToggleTransform?: () => void;
  onToggleTransformSnap?: () => void;
  onToggleSidebar: () => void;
  onToggleLayers: () => void;
  onToggleSettings: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomFit: () => void;
  onResetLayout?: () => void;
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
  onToggleTransform,
  onToggleTransformSnap,
  onToggleSidebar,
  onToggleLayers,
  onToggleSettings,
  onZoomIn,
  onZoomOut,
  onZoomFit,
  onResetLayout,
  showSidebar,
  showLayers,
  showSettings,
}) => {
  const [openMenu, setOpenMenu] = useState<'file' | 'edit' | 'transform' | 'settings' | 'view' | null>(null);
  const menuBarRef = useRef<HTMLDivElement>(null);

  const canUndo = useLayerStore(() => layerStore.canUndo);
  const canRedo = useLayerStore(() => layerStore.canRedo);
  const activeLayer = useLayerStore((s) => s.layers.find((l) => l.id === s.activeLayerId));
  const isImageLayerActive = activeLayer?.type === 'image_layer';

  const shortcuts = useShortcuts();
  const getShortcutDisplay = (id: string): string => {
    const item = shortcuts.find((s) => s.id === id);
    return item ? formatBinding(item.binding) : '';
  };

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

  const handleMenuClick = (menu: 'file' | 'edit' | 'transform' | 'settings' | 'view') => {
    setOpenMenu((current) => (current === menu ? null : menu));
  };

  const handleItemClick = (action?: () => void) => {
    if (!action) return;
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
          data-testid="menu-file-trigger"
        >
          File
        </button>

        {openMenu === 'file' && (
          <div className="menubar-dropdown">
            <button
              className="menu-action"
              onClick={() => handleItemClick(onOpenImage)}
              data-testid="menu-action-open-image"
            >
              <div className="menu-action-left">
                <FolderOpen size={13} />
                <span>Open Image...</span>
              </div>
              {getShortcutDisplay('open_image') ? (
                <span className="menu-shortcut">{getShortcutDisplay('open_image')}</span>
              ) : null}
            </button>

            {onAddImageLayer && (
              <button
                className="menu-action"
                onClick={() => handleItemClick(onAddImageLayer)}
                data-testid="menu-action-import-layer"
              >
                <div className="menu-action-left">
                  <FolderOpen size={13} style={{ color: 'var(--accent)' }} />
                  <span>Import Image Layer...</span>
                </div>
                {getShortcutDisplay('import_image_layer') ? (
                  <span className="menu-shortcut">{getShortcutDisplay('import_image_layer')}</span>
                ) : null}
              </button>
            )}

            <button
              className="menu-action"
              onClick={() => handleItemClick(onNewProject)}
              data-testid="menu-action-new-project"
            >
              <div className="menu-action-left">
                <FilePlus size={13} />
                <span>New Project</span>
              </div>
              {getShortcutDisplay('new_project') ? (
                <span className="menu-shortcut">{getShortcutDisplay('new_project')}</span>
              ) : null}
            </button>

            <button
              className="menu-action disabled"
              title={`Save Project (${PROJECT_FILE_EXTENSION} file format coming in Phase 9)`}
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
          data-testid="menu-edit-trigger"
        >
          Edit
        </button>

        {openMenu === 'edit' && (
          <div className="menubar-dropdown">
            <button
              className={`menu-action ${!canUndo ? 'disabled' : ''}`}
              disabled={!canUndo}
              onClick={() => handleItemClick(() => layerStore.undo())}
              data-testid="menu-action-undo"
            >
              <div className="menu-action-left">
                <Undo2 size={13} />
                <span>Undo</span>
              </div>
              {getShortcutDisplay('undo') ? (
                <span className="menu-shortcut">{getShortcutDisplay('undo')}</span>
              ) : null}
            </button>

            <button
              className={`menu-action ${!canRedo ? 'disabled' : ''}`}
              disabled={!canRedo}
              onClick={() => handleItemClick(() => layerStore.redo())}
              data-testid="menu-action-redo"
            >
              <div className="menu-action-left">
                <Redo2 size={13} />
                <span>Redo</span>
              </div>
              {getShortcutDisplay('redo') ? (
                <span className="menu-shortcut">{getShortcutDisplay('redo')}</span>
              ) : null}
            </button>
          </div>
        )}
      </div>

      {/* Transform Menu */}
      <div className="menubar-item-wrap">
        <button
          className={`menubar-trigger ${openMenu === 'transform' ? 'active' : ''}`}
          onClick={() => handleMenuClick('transform')}
          data-testid="menu-transform-trigger"
        >
          Transform
        </button>

        {openMenu === 'transform' && (
          <div className="menubar-dropdown">
            <button
              className={`menu-action ${!isImageLayerActive ? 'disabled' : ''}`}
              disabled={!isImageLayerActive}
              onClick={() => onToggleTransform && handleItemClick(onToggleTransform)}
              data-testid="menu-action-transform-layer"
            >
              <div className="menu-action-left">
                <Move size={13} />
                <span>Free Transform Layer</span>
              </div>
              {getShortcutDisplay('transform_layer') ? (
                <span className="menu-shortcut">{getShortcutDisplay('transform_layer')}</span>
              ) : null}
            </button>

            <button
              className={`menu-action ${!isImageLayerActive ? 'disabled' : ''}`}
              disabled={!isImageLayerActive}
              onClick={() => onToggleTransformSnap && handleItemClick(onToggleTransformSnap)}
              data-testid="menu-action-toggle-snap"
            >
              <div className="menu-action-left">
                <Magnet size={13} />
                <span>Toggle Transform Snap</span>
              </div>
              {getShortcutDisplay('toggle_transform_snap') ? (
                <span className="menu-shortcut">{getShortcutDisplay('toggle_transform_snap')}</span>
              ) : null}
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
                {getShortcutDisplay('shortcuts_manager') ? (
                  <span className="menu-shortcut">{getShortcutDisplay('shortcuts_manager')}</span>
                ) : null}
              </button>
            )}

            <button
              className="menu-action"
              onClick={() => handleItemClick(onOpenPresetManager)}
              data-testid="menu-action-presets"
            >
              <div className="menu-action-left">
                <Bookmark size={13} style={{ color: 'var(--accent)' }} />
                <span>Manage Presets...</span>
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
          data-testid="menu-view-trigger"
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
                <span>Properties Panel</span>
              </div>
            </button>

            <div className="menu-divider" />

            <button className="menu-action" onClick={() => handleItemClick(onZoomIn)}>
              <div className="menu-action-left">
                <ZoomIn size={13} />
                <span>Zoom In</span>
              </div>
              {getShortcutDisplay('zoom_in') ? (
                <span className="menu-shortcut">{getShortcutDisplay('zoom_in')}</span>
              ) : null}
            </button>

            <button className="menu-action" onClick={() => handleItemClick(onZoomOut)}>
              <div className="menu-action-left">
                <ZoomOut size={13} />
                <span>Zoom Out</span>
              </div>
              {getShortcutDisplay('zoom_out') ? (
                <span className="menu-shortcut">{getShortcutDisplay('zoom_out')}</span>
              ) : null}
            </button>

            <button className="menu-action" onClick={() => handleItemClick(onZoomFit)}>
              <div className="menu-action-left">
                <Maximize2 size={13} />
                <span>Fit to Window (Reset Zoom)</span>
              </div>
              {getShortcutDisplay('zoom_fit') ? (
                <span className="menu-shortcut">{getShortcutDisplay('zoom_fit')}</span>
              ) : null}
            </button>

            {onResetLayout && (
              <>
                <div className="menu-divider" />
                <button
                  className="menu-action"
                  onClick={() => handleItemClick(onResetLayout)}
                  data-testid="menu-action-reset-layout"
                >
                  <div className="menu-action-left">
                    <span>Reset Layout</span>
                  </div>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
