import React, { useState, useEffect, useRef } from 'react';
import './Modals.css';
import { X, RotateCcw, Keyboard, Check, Search, AlertTriangle } from 'lucide-react';
import {
  shortcutManager,
  useShortcuts,
  formatBinding,
  isSameBinding,
  ShortcutBinding,
  ShortcutCategory,
} from './shortcutManager';
import { loadLayout, saveLayout, clampModalSize } from './layoutPersistence';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ isOpen, onClose }) => {
  const shortcuts = useShortcuts();
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const pendingSizeRef = useRef<{ width: number; height: number } | null>(null);

  useEffect(() => {
    if (!isOpen || !modalRef.current) return;
    const el = modalRef.current;
    const initial = loadLayout().shortcutsModalSize;
    el.style.width = `${initial.width}px`;
    el.style.height = `${initial.height}px`;

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.round(el.offsetWidth || entry.contentRect.width);
          const h = Math.round(el.offsetHeight || entry.contentRect.height);
          if (w > 0 && h > 0) {
            pendingSizeRef.current = { width: w, height: h };
          }
        }
      });
      observer.observe(el);
    }

    const handleSaveOnEnd = () => {
      if (pendingSizeRef.current) {
        const clamped = clampModalSize(pendingSizeRef.current);
        saveLayout({ shortcutsModalSize: clamped });
        pendingSizeRef.current = null;
      }
    };

    window.addEventListener('mouseup', handleSaveOnEnd);
    window.addEventListener('pointerup', handleSaveOnEnd);

    return () => {
      observer?.disconnect();
      window.removeEventListener('mouseup', handleSaveOnEnd);
      window.removeEventListener('pointerup', handleSaveOnEnd);
      if (pendingSizeRef.current) {
        const clamped = clampModalSize(pendingSizeRef.current);
        saveLayout({ shortcutsModalSize: clamped });
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setRecordingId(null);
      setSearchQuery('');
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

        const isMac =
          typeof navigator !== 'undefined' &&
          (navigator.platform.toUpperCase().indexOf('MAC') >= 0 ||
            (typeof process !== 'undefined' && process.platform === 'darwin'));
        const hasCmdOrCtrl = isMac ? (e.metaKey || e.ctrlKey) : (e.ctrlKey || e.metaKey);

        let recordedKey = e.key.toLowerCase();
        if (e.code === 'BracketLeft') recordedKey = '[';
        else if (e.code === 'BracketRight') recordedKey = ']';
        else if (e.code === 'Equal') recordedKey = '=';
        else if (e.code === 'Minus') recordedKey = '-';
        else if (e.code === 'Space' || e.key === ' ') recordedKey = 'space';

        const newBinding: ShortcutBinding = {
          key: recordedKey,
          metaOrCtrl: hasCmdOrCtrl,
          shift: e.shiftKey,
          alt: e.altKey,
        };

        const conflict = shortcuts.find(
          (s) => s.id !== recordingId && isSameBinding(s.binding, newBinding)
        );
        if (conflict) {
          setConflictWarning(`Warning: Shortcut is already assigned to "${conflict.label}"`);
        } else {
          setConflictWarning(null);
        }

        shortcutManager.update(recordingId, newBinding);
        setRecordingId(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, recordingId, onClose]);

  if (!isOpen) return null;

  const categories: (ShortcutCategory | 'All')[] = [
    'All',
    'File',
    'Edit',
    'Transform',
    'Layers & Mask',
    'View & Navigation',
  ];

  const query = searchQuery.trim().toLowerCase();
  const filteredShortcuts = shortcuts.filter((item) => {
    const matchesTab = activeTab === 'All' || item.category === activeTab;
    if (!matchesTab) return false;
    if (!query) return true;
    return (
      item.label.toLowerCase().includes(query) ||
      item.category.toLowerCase().includes(query) ||
      formatBinding(item.binding).toLowerCase().includes(query) ||
      item.id.toLowerCase().includes(query)
    );
  });

  const rebindableShortcuts = filteredShortcuts.filter((s) => !s.isFixed);
  const fixedShortcuts = filteredShortcuts.filter((s) => s.isFixed);

  return (
    <div className="modal-backdrop" data-testid="shortcuts-modal-backdrop">
      <div
        ref={modalRef}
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

        <div className="shortcuts-search-wrap">
          <Search size={14} className="shortcuts-search-icon" />
          <input
            type="text"
            placeholder="Search shortcuts (e.g. snap, transform, zoom)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="shortcuts-search-input"
            data-testid="shortcuts-search-input"
          />
          {searchQuery && (
            <button
              className="shortcuts-search-clear"
              onClick={() => setSearchQuery('')}
              title="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {conflictWarning && (
          <div className="shortcut-conflict-warning" data-testid="shortcut-conflict-warning">
            <AlertTriangle size={13} />
            <span>{conflictWarning}</span>
          </div>
        )}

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
            {rebindableShortcuts.map((item) => {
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

            {fixedShortcuts.length > 0 && (
              <div className="shortcuts-fixed-group" data-testid="shortcuts-fixed-group">
                <div className="shortcuts-fixed-title">Fixed shortcuts</div>
                {fixedShortcuts.map((item) => (
                  <div
                    key={item.id}
                    className="shortcut-row fixed"
                    data-testid={`shortcut-row-${item.id}`}
                  >
                    <div className="shortcut-info">
                      <span className="shortcut-label">{item.label}</span>
                      <span className="shortcut-category-tag">{item.category}</span>
                      {item.fixedNote && (
                        <span className="shortcut-fixed-note">({item.fixedNote})</span>
                      )}
                    </div>

                    <div className="shortcut-actions">
                      <span
                        className="shortcut-fixed-badge"
                        data-testid={`shortcut-fixed-${item.id}`}
                      >
                        {formatBinding(item.binding)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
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
