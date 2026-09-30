import React, { useState, useEffect } from 'react';
import { X, RotateCcw, Keyboard, Check } from 'lucide-react';
import {
  shortcutManager,
  useShortcuts,
  formatBinding,
  ShortcutBinding,
} from './shortcutManager';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ isOpen, onClose }) => {
  const shortcuts = useShortcuts();
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>('All');

  useEffect(() => {
    if (!isOpen) {
      setRecordingId(null);
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (recordingId) {
          setRecordingId(null);
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        onClose();
        return;
      }

      if (recordingId) {
        e.preventDefault();
        e.stopPropagation();

        // Don't record modifier keys alone
        if (['Meta', 'Control', 'Shift', 'Alt', 'Command'].includes(e.key)) {
          return;
        }

        const isMac = typeof navigator !== 'undefined' && navigator.platform.toUpperCase().indexOf('MAC') >= 0;
        const hasCmdOrCtrl = isMac ? e.metaKey : e.ctrlKey;

        const newBinding: ShortcutBinding = {
          key: e.key.toLowerCase(),
          metaOrCtrl: hasCmdOrCtrl,
          shift: e.shiftKey,
          alt: e.altKey,
        };

        shortcutManager.update(recordingId, newBinding);
        setRecordingId(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, recordingId, onClose]);

  if (!isOpen) return null;

  const categories = ['All', 'File', 'Edit', 'Layers & Mask', 'View & Navigation'];
  const filteredShortcuts =
    activeTab === 'All'
      ? shortcuts
      : shortcuts.filter((item) => item.category === activeTab);

  return (
    <div className="modal-backdrop" onClick={onClose} data-testid="shortcuts-modal-backdrop">
      <div
        className="modal-container shortcuts-modal"
        onClick={(e) => e.stopPropagation()}
        data-testid="shortcuts-modal"
      >
        <div className="modal-header">
          <div className="modal-title-wrap">
            <Keyboard size={16} style={{ color: 'var(--accent)' }} />
            <h2 className="modal-title">Keyboard Shortcuts Manager</h2>
          </div>
          <button
            className="modal-close-btn"
            onClick={onClose}
            title="Close (Esc)"
            data-testid="shortcuts-modal-close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="shortcuts-modal-tabs">
          {categories.map((cat) => (
            <button
              key={cat}
              className={`shortcuts-tab-btn ${activeTab === cat ? 'active' : ''}`}
              onClick={() => setActiveTab(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="shortcuts-list-container">
          <div className="shortcuts-list">
            {filteredShortcuts.map((item) => {
              const isRecording = recordingId === item.id;
              const isCustom =
                JSON.stringify(item.binding) !== JSON.stringify(item.defaultBinding);

              return (
                <div key={item.id} className="shortcut-row" data-testid={`shortcut-row-${item.id}`}>
                  <div className="shortcut-info">
                    <span className="shortcut-label">{item.label}</span>
                    <span className="shortcut-category-tag">{item.category}</span>
                  </div>

                  <div className="shortcut-actions">
                    <button
                      className={`shortcut-badge-btn ${isRecording ? 'recording' : ''}`}
                      onClick={() => setRecordingId(isRecording ? null : item.id)}
                      title={isRecording ? 'Press desired key combination...' : 'Click to customize shortcut'}
                      data-testid={`shortcut-record-${item.id}`}
                    >
                      {isRecording ? (
                        <span className="recording-prompt">Press keys...</span>
                      ) : (
                        <span>{formatBinding(item.binding)}</span>
                      )}
                    </button>

                    {isCustom && (
                      <button
                        className="shortcut-reset-item-btn"
                        onClick={() => shortcutManager.reset(item.id)}
                        title="Reset to default shortcut"
                        data-testid={`shortcut-reset-${item.id}`}
                      >
                        <RotateCcw size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="modal-footer shortcuts-modal-footer">
          <button
            className="btn-secondary"
            onClick={() => shortcutManager.resetAll()}
            title="Restore all shortcuts to factory defaults"
            data-testid="shortcuts-reset-all-btn"
          >
            <RotateCcw size={13} />
            <span>Reset All to Defaults</span>
          </button>
          <button
            className="btn-primary"
            onClick={onClose}
            data-testid="shortcuts-done-btn"
          >
            <Check size={13} />
            <span>Done</span>
          </button>
        </div>
      </div>
    </div>
  );
};
