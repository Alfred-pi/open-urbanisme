import { RotateCcw, X } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { ActiveChip } from '../../lib/hubFilter';
import type { HubSortOrder } from '../../types/hub';

interface HubToolbarProps {
  visibleCount: number;
  totalCount: number;
  nounSingular: string;
  nounPlural: string;
  sort: HubSortOrder;
  hasActiveFilters: boolean;
  chips: ActiveChip[];
  onSortChange: (sort: HubSortOrder) => void;
  onReset: () => void;
}

export function HubToolbar({
  visibleCount,
  totalCount,
  nounSingular,
  nounPlural,
  sort,
  hasActiveFilters,
  chips,
  onSortChange,
  onReset,
}: HubToolbarProps) {
  const { t } = useLanguage();
  const h = t.hub;

  const noun = visibleCount <= 1 ? nounSingular : nounPlural;
  const countLabel =
    visibleCount === totalCount
      ? `${totalCount} ${noun}`
      : `${visibleCount} ${h.ofTotal} ${totalCount} ${nounPlural}`;

  return (
    <>
      <div className="hub-toolbar">
        <p className="hub-result-count" aria-live="polite">
          {countLabel}
        </p>

        <div className="hub-toolbar__controls">
          <label className="hub-sort">
            <span>{h.sortLabel}</span>
            <select
              value={sort}
              onChange={(e) => onSortChange(e.target.value as HubSortOrder)}
              className="hub-sort__select"
            >
              <option value="date-desc">{h.sortNewest}</option>
              <option value="date-asc">{h.sortOldest}</option>
              <option value="title-asc">{h.sortTitle}</option>
            </select>
          </label>

          <button
            type="button"
            className="hub-btn"
            disabled={!hasActiveFilters}
            onClick={onReset}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>{h.resetFilters}</span>
          </button>
        </div>
      </div>

      {chips.length > 0 && (
        <div className="hub-active-filters" aria-label={h.activeFiltersAria}>
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className="hub-active-chip"
              onClick={chip.onRemove}
            >
              <span>{chip.label}</span>
              <X size={13} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
