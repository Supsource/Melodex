import { useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';

import {
  catalogEntryLabel,
  getLibraryCatalogByCategory,
  searchLibraryCatalog,
  type LibraryCatalogEntry
} from '../../../audio/instruments/instrumentBrowser';

interface InstrumentBrowserListProps {
  onSelect: (entry: LibraryCatalogEntry) => void;
  /** When true, matching categories start expanded. Empty query keeps them collapsed. */
  collapseWhenIdle?: boolean;
  /** Expand every category when the list first mounts. */
  defaultExpandAll?: boolean;
}

export function InstrumentBrowserList({
  onSelect,
  collapseWhenIdle = true,
  defaultExpandAll = false
}: InstrumentBrowserListProps) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const groups = useMemo(() => getLibraryCatalogByCategory(searchLibraryCatalog(query)), [query]);
  const searching = query.trim().length > 0;

  const isExpanded = (category: string) => {
    if (searching) {
      return true;
    }
    if (defaultExpandAll && expanded.size === 0) {
      return true;
    }
    if (!collapseWhenIdle) {
      return expanded.has(category);
    }
    return expanded.has(category);
  };

  const toggleCategory = (category: string) => {
    setExpanded((current) => {
      const next =
        defaultExpandAll && current.size === 0
          ? new Set(groups.map((group) => group.category))
          : new Set(current);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="relative mb-1">
        <Search className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-white/35" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search instruments"
          className="w-full rounded-sm border border-white/[0.08] bg-white/[0.03] py-1 pl-7 pr-2 text-[11px] text-foreground outline-none placeholder:text-white/30 focus:border-white/[0.16]"
        />
      </div>

      {groups.map((group) => {
        const open = isExpanded(group.category);

        return (
          <div key={group.category}>
            <button
              type="button"
              className="flex w-full items-center justify-between px-2 py-1 text-[9px] font-medium uppercase tracking-wider text-muted-foreground/50"
              onClick={() => toggleCategory(group.category)}
            >
              <span>
                {group.category}
                <span className="ml-1 text-white/25">{group.items.length}</span>
              </span>
              <ChevronDown className={`size-3 text-white/30 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>

            {open
              ? group.items.map((entry) => (
                  <button
                    key={entry.definition.id}
                    type="button"
                    className="flex w-full items-center rounded-sm px-2 py-0.5 text-left transition-colors hover:bg-white/[0.04]"
                    onClick={() => onSelect(entry)}
                  >
                    <span className="truncate text-[11px] text-foreground/90">{catalogEntryLabel(entry)}</span>
                  </button>
                ))
              : null}
          </div>
        );
      })}

      {groups.length === 0 ? (
        <p className="px-2 py-3 text-[11px] text-white/40">No instruments match that search.</p>
      ) : null}
    </div>
  );
}
