import { ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import { normalizeText } from '../../lib/hubFilter';
import type { FacetCounts } from '../../lib/hubFilter';
import type { HubFacetGroup, HubFilterState } from '../../types/hub';

export interface FacetOption {
  value: string;
  label: string;
}

export interface FacetDefinition {
  group: HubFacetGroup;
  title: string;
  options: FacetOption[];
  defaultOpen?: boolean;
  searchable?: boolean;
}

interface HubSidebarProps {
  facets: FacetDefinition[];
  state: HubFilterState;
  counts: FacetCounts;
  activeFilterCount: number;
  onToggle: (group: HubFacetGroup, value: string) => void;
}

export function HubSidebar({
  facets,
  state,
  counts,
  activeFilterCount,
  onToggle,
}: HubSidebarProps) {
  const { t } = useLanguage();
  const h = t.hub;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [facetSearch, setFacetSearch] = useState<Record<string, string>>({});

  return (
    <div className="hub-sidebar-col">
      <button
        type="button"
        className="hub-btn hub-filters-toggle"
        aria-controls="hub-filters"
        aria-expanded={mobileOpen}
        onClick={() => setMobileOpen((prev) => !prev)}
      >
        {mobileOpen ? <X size={16} aria-hidden="true" /> : <SlidersHorizontal size={16} aria-hidden="true" />}
        <span>{h.filtersButton}</span>
        {activeFilterCount > 0 && (
          <span className="hub-filters-toggle__badge">{activeFilterCount}</span>
        )}
      </button>

      <aside
        id="hub-filters"
        aria-label={h.filtersAria}
        className={`hub-filters ${mobileOpen ? 'is-open' : ''}`}
      >
        <h2 className="hub-filters__title">{h.filterHeading}</h2>

        {facets.map((facet) => {
          const selected = state[facet.group];
          const groupCounts = counts[facet.group] || {};
          const localQuery = normalizeText(facetSearch[facet.group] || '').trim();

          // Hide options that never occur at all in the dataset, unless selected
          const visibleOptions = facet.options.filter((opt) => {
            if (!localQuery) return true;
            return normalizeText(opt.label).includes(localQuery);
          });

          if (facet.options.length === 0) return null;

          return (
            <details
              key={facet.group}
              className="hub-facet"
              open={facet.defaultOpen ?? true}
            >
              <summary className="hub-facet__summary">
                <span>{facet.title}</span>
                <span className="hub-facet__summary-right">
                  {selected.length > 0 && (
                    <span className="hub-facet__sel">{selected.length}</span>
                  )}
                  <ChevronDown size={15} className="hub-facet__chevron" aria-hidden="true" />
                </span>
              </summary>

              {facet.searchable && facet.options.length > 6 && (
                <input
                  type="search"
                  value={facetSearch[facet.group] || ''}
                  onChange={(e) =>
                    setFacetSearch((prev) => ({ ...prev, [facet.group]: e.target.value }))
                  }
                  placeholder={h.filterListPlaceholder}
                  aria-label={`${h.filterListPlaceholder} ${facet.title}`}
                  className="hub-facet__search"
                />
              )}

              <ul className="hub-facet__list" role="list">
                {visibleOptions.map((opt) => {
                  const isChecked = selected.includes(opt.value);
                  const count = groupCounts[opt.value] || 0;
                  const disabled = count === 0 && !isChecked;

                  return (
                    <li
                      key={opt.value}
                      className={`hub-facet__opt ${isChecked ? 'is-checked' : ''} ${disabled ? 'is-empty' : ''}`}
                    >
                      <label>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={disabled}
                          onChange={() => onToggle(facet.group, opt.value)}
                        />
                        <span className="hub-facet__name">{opt.label}</span>
                        <span className="hub-facet__count">{count}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>

              {visibleOptions.length === 0 && (
                <p className="hub-facet__none">{h.noFacetMatch}</p>
              )}
            </details>
          );
        })}
      </aside>
    </div>
  );
}
