import React, { useState } from 'react';
import { ChevronRight, Sparkles, Bug } from 'lucide-react';

export const EFFECT_CATEGORIES = [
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
] as const;

export type EffectCategory = (typeof EFFECT_CATEGORIES)[number];

interface SidebarProps {
  onAddTestEffect: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ onAddTestEffect }) => {
  // All categories collapsed by default per specification
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    DEBUG: true, // Keep DEBUG open or allow expanding to easily click Test Effect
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
        <span>Effects Library</span>
        <Sparkles size={14} style={{ color: 'var(--accent)' }} />
      </div>

      <div className="sidebar-content">
        {/* DEBUG Category with placeholder Test Effect */}
        <div className="category-group">
          <button
            className={`category-header debug ${expandedCategories['DEBUG'] ? 'expanded' : ''}`}
            onClick={() => toggleCategory('DEBUG')}
            aria-expanded={expandedCategories['DEBUG']}
          >
            <div className="category-title-wrap">
              <ChevronRight
                size={14}
                className={`category-icon-chevron ${
                  expandedCategories['DEBUG'] ? 'expanded' : ''
                }`}
              />
              <Bug size={13} style={{ color: 'var(--accent)' }} />
              <span>DEBUG</span>
            </div>
            <span className="category-badge">1 effect</span>
          </button>

          {expandedCategories['DEBUG'] && (
            <div className="category-items">
              <button
                className="effect-item debug-effect"
                onClick={onAddTestEffect}
                title="Click to add a test layer to the Layers Panel"
              >
                <span>⚡ Test Effect</span>
                <span style={{ fontSize: '10px', opacity: 0.8 }}>+ Add</span>
              </button>
            </div>
          )}
        </div>

        {/* 10 Standard Taxonomy Categories */}
        {EFFECT_CATEGORIES.map((cat) => {
          const isExpanded = !!expandedCategories[cat];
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
                <span className="category-badge">0</span>
              </button>

              {isExpanded && (
                <div className="category-items">
                  <div className="empty-category-hint">
                    No effects available (Phase 2)
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
};
