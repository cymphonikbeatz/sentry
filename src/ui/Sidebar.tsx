import React, { useState } from 'react';
import { ChevronRight, Sparkles, Sun, Palette, Plus } from 'lucide-react';
import { layerStore } from '../layers/store';
import { EffectCategory } from '../effects/registry';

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

export const Sidebar: React.FC = () => {
  // Keep TONE and COMPOSITE expanded by default so user can immediately see available effects
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    TONE: true,
    COMPOSITE: true,
  });

  const toggleCategory = (cat: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [cat]: !prev[cat],
    }));
  };

  const handleAddExposure = () => {
    layerStore.addEffectLayer('exposure');
  };

  const handleAddSolidColor = () => {
    layerStore.addEffectLayer('solid_color');
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <span>Effects Library</span>
        <Sparkles size={14} style={{ color: 'var(--accent)' }} />
      </div>

      <div className="sidebar-content">
        {EFFECT_CATEGORIES.map((cat) => {
          const isExpanded = !!expandedCategories[cat];
          const isTone = cat === 'TONE';
          const isComposite = cat === 'COMPOSITE';
          const count = isTone || isComposite ? 1 : 0;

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
                  {isTone && (
                    <button
                      className="effect-item real-effect"
                      onClick={handleAddExposure}
                      title="Add physical Exposure adjustment in linear light"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Sun size={13} style={{ color: 'var(--accent)' }} />
                        <span>Exposure</span>
                      </div>
                      <Plus size={13} className="effect-add-icon" />
                    </button>
                  )}

                  {isComposite && (
                    <button
                      className="effect-item real-effect"
                      onClick={handleAddSolidColor}
                      title="Add Solid Color fill layer to test blend modes"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Palette size={13} style={{ color: '#ff8a4c' }} />
                        <span>Solid Color</span>
                      </div>
                      <Plus size={13} className="effect-add-icon" />
                    </button>
                  )}

                  {!isTone && !isComposite && (
                    <div className="empty-category-hint">No effects available (Phase 3+)</div>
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
