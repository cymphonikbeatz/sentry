import React, { useState, useEffect } from 'react';
import './Modals.css';
import {
  Wand2,
  Trash2,
  Edit2,
  Check,
  X,
  Plus,
  Bookmark,
  Layers,
} from 'lucide-react';
import {
  getUserPresets,
  saveCurrentStackAsPreset,
  renameUserPreset,
  deleteUserPreset,
  subscribeUserPresets,
} from '../presets/userPresets';
import { StackPreset } from '../presets/types';
import { layerStore, useLayerStore } from '../layers/store';

interface PresetManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PresetManagerModal: React.FC<PresetManagerModalProps> = ({ isOpen, onClose }) => {
  const [presets, setPresets] = useState<StackPreset[]>([]);
  const [newPresetName, setNewPresetName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const currentLayers = useLayerStore((s) => s.layers);
  const nonBgCount = currentLayers.length - 1;

  useEffect(() => {
    if (!isOpen) return;
    setPresets(getUserPresets());
    const unsub = subscribeUserPresets(() => {
      setPresets([...getUserPresets()]);
    });
    return unsub;
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSaveCurrent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPresetName.trim() || nonBgCount === 0) return;
    saveCurrentStackAsPreset(newPresetName.trim());
    setNewPresetName('');
  };

  const handleStartRename = (preset: StackPreset) => {
    setEditingId(preset.id);
    setEditingName(preset.name);
  };

  const handleSaveRename = (id: string) => {
    if (editingName.trim()) {
      renameUserPreset(id, editingName.trim());
    }
    setEditingId(null);
  };

  const handleApplyPreset = (preset: StackPreset) => {
    layerStore.applyPreset(preset);
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="preset-manager-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-wrap">
            <Bookmark size={15} style={{ color: 'var(--accent)' }} />
            <span>Preset Manager</span>
          </div>
          <button className="modal-close-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        {/* Section: Save Current Stack */}
        <div className="save-preset-card">
          <div className="save-preset-header">
            <Layers size={13} style={{ color: 'var(--accent)' }} />
            <span>Save Current Layer Stack as Preset</span>
            <span className="layer-count-chip">{nonBgCount} effect layers</span>
          </div>
          <form className="save-preset-form" onSubmit={handleSaveCurrent}>
            <input
              type="text"
              placeholder={nonBgCount === 0 ? 'Add effect layers first...' : 'Enter preset name (e.g. Vintage Chrome)...'}
              value={newPresetName}
              disabled={nonBgCount === 0}
              onChange={(e) => setNewPresetName(e.target.value)}
              className="preset-input"
            />
            <button
              type="submit"
              className="primary-btn"
              disabled={!newPresetName.trim() || nonBgCount === 0}
            >
              <Plus size={13} />
              <span>Save Preset</span>
            </button>
          </form>
        </div>

        {/* Section: Saved Presets List */}
        <div className="saved-presets-list-section">
          <span className="section-label">Your Saved Presets ({presets.length})</span>

          {presets.length === 0 ? (
            <div className="empty-presets-state">
              <Wand2 size={24} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
              <p>No user presets saved yet.</p>
              <span>Build an effect stack and click "Save Preset" above to reuse it anytime.</span>
            </div>
          ) : (
            <div className="preset-items-scroll">
              {presets.map((preset) => (
                <div key={preset.id} className="preset-manager-item">
                  <div className="preset-item-info">
                    {editingId === preset.id ? (
                      <div className="inline-rename-wrap">
                        <input
                          type="text"
                          value={editingName}
                          autoFocus
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveRename(preset.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="preset-rename-input"
                        />
                        <button
                          className="icon-btn-confirm"
                          onClick={() => handleSaveRename(preset.id)}
                          title="Save name"
                        >
                          <Check size={12} />
                        </button>
                        <button
                          className="icon-btn-cancel"
                          onClick={() => setEditingId(null)}
                          title="Cancel"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="preset-item-name">{preset.name}</span>
                        <span className="preset-item-meta">{preset.description}</span>
                      </>
                    )}
                  </div>

                  <div className="preset-item-actions">
                    <button
                      className="preset-apply-btn"
                      onClick={() => handleApplyPreset(preset)}
                      title="Apply preset to image"
                    >
                      Apply
                    </button>
                    <button
                      className="icon-action-btn"
                      onClick={() => handleStartRename(preset)}
                      title="Rename preset"
                    >
                      <Edit2 size={12} />
                    </button>
                    <button
                      className="icon-action-btn delete"
                      onClick={() => deleteUserPreset(preset.id)}
                      title="Delete preset"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="secondary-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
