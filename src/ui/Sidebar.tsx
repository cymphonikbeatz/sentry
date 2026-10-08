import React, { useState, useEffect } from 'react';
import './Sidebar.css';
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
  Bookmark,
  BookmarkPlus,
  Settings,
  Type,
  Grid,
} from 'lucide-react';
import { layerStore, useLayerStore } from '../layers/store';
import { EffectCategory, getEffectsByCategory } from '../effects/registry';
import { HALATION_PRESETS } from '../presets';
import { getUserPresets, subscribeUserPresets } from '../presets/userPresets';
import { StackPreset } from '../presets/types';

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
    case 'TEXT':
      return <Type size={13} style={{ color: '#10b981' }} />;
    case 'PIXEL':
      return <Grid size={13} style={{ color: '#f59e0b' }} />;
    default:
      return <Sparkles size={13} style={{ color: 'var(--accent)' }} />;
  }
}

interface SidebarProps {
  onOpenPresetManager?: () => void;
  onAddImageLayer?: () => void;
  activeTab?: 'effects' | 'presets';
  onTabChange?: (tab: 'effects' | 'presets') => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  onOpenPresetManager,
  onAddImageLayer,
  activeTab: controlledTab,
  onTabChange,
}) => {
  const [internalTab, setInternalTab] = useState<'effects' | 'presets'>('effects');
  const activeTab = controlledTab ?? internalTab;

  const handleTabClick = (tab: 'effects' | 'presets') => {
    if (onTabChange) {
      onTabChange(tab);
    } else {
      setInternalTab(tab);
    }
  };

  const [userPresets, setUserPresets] = useState<StackPreset[]>([]);

  useEffect(() => {
    setUserPresets(getUserPresets());
    const unsub = subscribeUserPresets(() => {
      setUserPresets([...getUserPresets()]);
    });
    return unsub;
  }, []);

  // Compute distinct effect IDs applied in the current layer stack.
  // Note on hidden/disabled layers: Layers present in the project stack are counted
  // regardless of visibility state, representing effects instantiated in the composition.
  const layers = useLayerStore((s) => s.layers);
  const appliedEffectIds = React.useMemo(() => {
    const ids = new Set<string>();
    for (const l of layers) {
      if (l.type === 'effect' && l.effectId) {
        ids.add(l.effectId);
      } else if (l.type === 'image') {
        ids.add('image_layer');
      }
    }
    return ids;
  }, [layers]);

  // Keep active categories expanded by default
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    TONE: true,
    LIGHT: true,
    FOCUS: true,
    TEXTURE: true,
    COMPOSITE: true,
    TEXT: true,
  });

  const toggleCategory = (cat: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [cat]: !prev[cat],
    }));
  };

  return (
    <aside className="sidebar">
      {/* Sidebar Top: Switchable Tabs (Effects vs Presets - Priority 2 Item 5 & Priority 3 Item 12) */}
      <div className="sidebar-tab-header">
        <button
          className={`sidebar-tab-btn ${activeTab === 'effects' ? 'active' : ''}`}
          onClick={() => handleTabClick('effects')}
          title="Browse Effects Library"
        >
          <Sparkles size={13} />
          <span>Effects</span>
        </button>

        <button
          className={`sidebar-tab-btn ${activeTab === 'presets' ? 'active' : ''}`}
          onClick={() => handleTabClick('presets')}
          title="Browse Built-in & User Presets"
        >
          <Bookmark size={13} />
          <span>Presets</span>
        </button>
      </div>

      <div className="sidebar-content">
        {activeTab === 'effects' ? (
          /* Dynamic Category Engine (Halation Looks removed from here per Priority 3 Item 12) */
          <div className="effects-categories-list">
            {EFFECT_CATEGORIES.map((cat) => {
              const isExpanded = !!expandedCategories[cat];
              const effects = getEffectsByCategory(cat);
              const availableCount = effects.length;
              const appliedCount = effects.filter((e) => appliedEffectIds.has(e.id)).length;

              return (
                <div key={cat} className="category-group">
                  <button
                    className={`category-header ${isExpanded ? 'expanded' : ''}`}
                    onClick={() => toggleCategory(cat)}
                    aria-expanded={isExpanded}
                  >
                    <div className="category-title-wrap">
                      <ChevronRight
                        size={13}
                        className={`category-icon-chevron ${isExpanded ? 'expanded' : ''}`}
                      />
                      <span>{cat}</span>
                    </div>
                    {appliedCount > 0 && (
                      <span
                        className="category-badge active"
                        data-testid={`category-badge-${cat.toLowerCase()}`}
                      >
                        {appliedCount}/{availableCount}
                      </span>
                    )}
                  </button>

                  {isExpanded && (
                    <div className="category-items">
                      {effects.map((eff) => (
                        <button
                          key={eff.id}
                          className="effect-item real-effect"
                          onClick={() => {
                            if (eff.id === 'image_layer' && onAddImageLayer) {
                              onAddImageLayer();
                            } else {
                              layerStore.addEffectLayer(eff.id);
                            }
                          }}
                          title={eff.description}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            {getCategoryIcon(cat)}
                            <span>{eff.label}</span>
                          </div>
                          <Plus size={12} className="effect-add-icon" />
                        </button>
                      ))}

                      {availableCount === 0 && (
                        <div className="empty-category-hint">No effects available (Phase 4+)</div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* Presets Tab (Built-in Halation Looks + User Presets) */
          <div className="presets-tab-content">
            {/* Section 1: Built-in Halation Looks */}
            <div className="sidebar-presets-section">
              <div className="sidebar-section-title">
                <Wand2 size={12} style={{ color: 'var(--accent)' }} />
                <span>Halation Looks (Built-in)</span>
              </div>
              <div className="preset-list">
                {HALATION_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    className="preset-card-btn"
                    onClick={() => layerStore.applyPreset(preset)}
                    title={preset.description}
                  >
                    <span className="preset-name">{preset.name}</span>
                    <span className="preset-count">{preset.layers.length} layers</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Section 2: User Saved Presets */}
            <div className="sidebar-presets-section user-presets-section">
              <div className="sidebar-section-title between">
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <BookmarkPlus size={12} style={{ color: '#38bdf8' }} />
                  <span>My Saved Presets</span>
                </div>
                {onOpenPresetManager && (
                  <button
                    className="preset-manage-link"
                    onClick={onOpenPresetManager}
                    title="Manage Presets (Rename, Delete, Create)"
                  >
                    <Settings size={11} />
                    <span>Manage</span>
                  </button>
                )}
              </div>

              {userPresets.length === 0 ? (
                <div className="empty-user-presets">
                  <span>No custom presets yet.</span>
                  {onOpenPresetManager && (
                    <button className="create-preset-btn" onClick={onOpenPresetManager}>
                      <Plus size={12} />
                      <span>Save Current Stack</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="preset-list">
                  {userPresets.map((preset) => (
                    <button
                      key={preset.id}
                      className="preset-card-btn user-preset"
                      onClick={() => layerStore.applyPreset(preset)}
                      title={preset.description}
                    >
                      <span className="preset-name">{preset.name}</span>
                      <span className="preset-count">{preset.layers.length} layers</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
