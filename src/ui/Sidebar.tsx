import React, { useState } from 'react';
import {
  ChevronRight,
  Sparkles,
  Sun,
  Palette,
  Plus,
  Flame,
  Wand2,
  Eye,
  Sliders,
} from 'lucide-react';
import { layerStore } from '../layers/store';
import { EffectCategory, getEffectsByCategory } from '../effects/registry';
import { HALATION_PRESETS } from '../presets';

export const EFFECT_CATEGORIES: EffectCategory[] = [
  'TONE',
  'LIGHT',
  'FOCUS',
  'TEXTURE',
  'COMPOSITE',
  'TEXT',
  'PIXEL',
  'SYSTEMS',
  'LINE',
  'GLITCH',
];

function getCategoryIcon(cat: EffectCategory) {
  switch (cat) {
    case 'TONE':
      return <Sun size={13} style={{ color: 'var(--accent)' }} />;
    case 'LIGHT':
      return <Flame size={13} style={{ color: '#ffb238' }} />;
    case 'FOCUS':
      return <Eye size={13} style={{ color: '#38bdf8' }} />;
    case 'TEXTURE':
      return <Sliders size={13} style={{ color: '#a78bfa' }} />;
    case 'COMPOSITE':
      return <Palette size={13} style={{ color: '#ec4899' }} />;
    default:
      return <Sparkles size={13} style={{ color: 'var(--accent)' }} />;
  }
}

export const Sidebar: React.FC = () => {
  // Keep active categories expanded by default
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    TONE: true,
    LIGHT: true,
    FOCUS: true,
    TEXTURE: true,
    COMPOSITE: true,
  });

  const toggleCategory = (cat: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [cat]: !prev[cat],
    }));
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <span>Effects & Presets</span>
        <Sparkles size={14} style={{ color: 'var(--accent)' }} />
      </div>

      <div className="sidebar-content">
        {/* Halation Stack Presets */}
        <div className="sidebar-presets-section">
          <div className="sidebar-section-title">
            <Wand2 size={12} style={{ color: 'var(--accent)' }} />
            <span>Halation Looks</span>
          </div>
          <div className="preset-pill-grid">
            {HALATION_PRESETS.map((preset) => (
              <button
                key={preset.id}
                className="preset-pill-btn"
                onClick={() => layerStore.applyPreset(preset)}
                title={preset.description}
              >
                <span>{preset.name}</span>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>6 layers</span>
              </button>
            ))}
          </div>
        </div>

        {/* Dynamic Category Engine */}
        {EFFECT_CATEGORIES.map((cat) => {
          const isExpanded = !!expandedCategories[cat];
          const effects = getEffectsByCategory(cat);
          const count = effects.length;

          return (
            <div key={cat} className="category-group">
              <button
                className={`category-header ${isExpanded ? 'expanded' : ''}`}
                onClick={() => toggleCategory(cat)}
                aria-expanded={isExpanded}
              >
                <div className="category-title-wrap">
                  <ChevronRight
                    size={14}
                    className={`category-icon-chevron ${isExpanded ? 'expanded' : ''}`}
                  />
                  <span>{cat}</span>
                </div>
                <span className={`category-badge ${count > 0 ? 'active' : ''}`}>{count}</span>
              </button>

              {isExpanded && (
                <div className="category-items">
                  {effects.map((eff) => (
                    <button
                      key={eff.id}
                      className="effect-item real-effect"
                      onClick={() => layerStore.addEffectLayer(eff.id)}
                      title={eff.description}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {getCategoryIcon(cat)}
                        <span>{eff.label}</span>
                      </div>
                      <Plus size={13} className="effect-add-icon" />
                    </button>
                  ))}

                  {count === 0 && (
                    <div className="empty-category-hint">No effects available (Phase 4+)</div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
};
