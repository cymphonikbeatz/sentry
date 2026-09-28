import React from 'react';
import {
  FolderOpen,
  Undo2,
  Redo2,
  Download,
  Image as ImageIcon,
} from 'lucide-react';

interface TopBarProps {
  onOpenImage: () => void;
  imageLoaded: boolean;
  imageDimensions?: { width: number; height: number };
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenImage,
  imageLoaded,
  imageDimensions,
}) => {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand">
          <div className="brand-icon">S</div>
          <span>Sentry</span>
          <span className="brand-tag">WebGL2</span>
        </div>

        <div className="topbar-actions">
          <button
            className="topbar-btn primary"
            onClick={onOpenImage}
            title="Open Image (Tauri Native Dialog)"
          >
            <FolderOpen size={14} />
            <span>Open Image</span>
          </button>

          <button
            className="topbar-btn"
            disabled
            title="Undo (Phase 2)"
            aria-disabled="true"
          >
            <Undo2 size={14} />
          </button>

          <button
            className="topbar-btn"
            disabled
            title="Redo (Phase 2)"
            aria-disabled="true"
          >
            <Redo2 size={14} />
          </button>
        </div>
      </div>

      <div className="topbar-center">
        {imageLoaded && imageDimensions ? (
          <div className="image-status-pill">
            <span className="dot" />
            <ImageIcon size={12} />
            <span>
              {imageDimensions.width} × {imageDimensions.height} px
            </span>
          </div>
        ) : (
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
            No image loaded — open an image to begin
          </span>
        )}
      </div>

      <div className="topbar-right">
        <button
          className="topbar-btn"
          disabled
          title="Export Image (Phase 2)"
          aria-disabled="true"
        >
          <Download size={14} />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
