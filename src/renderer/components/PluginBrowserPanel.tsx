import { useEffect, useState, useMemo } from 'react';
import { Search, Plug, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getDesktopApi } from '@/lib/ipc';
import type { ScannedPlugin, PluginSlot } from '@common/types';

interface PluginBrowserPanelProps {
  onClose: () => void;
  onInsertPlugin: (trackId: string, plugin: ScannedPlugin) => void;
  targetTrackId: string | null;
}

export function PluginBrowserPanel({ onClose, onInsertPlugin, targetTrackId }: PluginBrowserPanelProps) {
  const [plugins, setPlugins] = useState<ScannedPlugin[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);

  const categories = useMemo(() => {
    const cats = new Set(plugins.map((p) => p.category));
    return ['All', ...Array.from(cats).sort()];
  }, [plugins]);

  const filtered = useMemo(() => {
    let list = plugins;
    if (categoryFilter && categoryFilter !== 'All') {
      list = list.filter((p) => p.category === categoryFilter);
    }
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter(
        (p) => p.name.toLowerCase().includes(q) || p.vendor.toLowerCase().includes(q)
      );
    }
    return list;
  }, [plugins, query, categoryFilter]);

  useEffect(() => {
    void handleScan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleScan = async () => {
    setScanning(true);
    try {
      const result = await getDesktopApi().plugins.scan();
      if (!result.success) {
        setScanError(result.message ?? result.error ?? 'Plugin scan failed.');
        setPlugins([]);
        return;
      }
      setScanError(null);
      setPlugins(result.data ?? []);
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="flex h-full w-[320px] shrink-0 flex-col border-l border-white/6 bg-[#14161b]">
      <div className="flex items-center justify-between border-b border-white/6 px-3 py-2">
        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-white/60">
          <Plug className="size-3.5" />
          Plugins
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleScan}
            disabled={scanning}
            className="size-7 p-0 text-white/50 hover:text-white"
            title="Scan for plugins"
          >
            <RefreshCw className={`size-3 ${scanning ? 'animate-spin' : ''}`} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="size-7 p-0 text-white/50 hover:text-white"
          >
            <X className="size-3" />
          </Button>
        </div>
      </div>

      <div className="px-3 py-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-3 -translate-y-1/2 text-white/30" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search plugins..."
            className="h-8 w-full rounded-md border border-white/8 bg-black/20 pl-8 pr-3 text-xs text-white placeholder:text-white/25 focus:border-white/20 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto px-3 pb-2">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategoryFilter(cat === 'All' ? null : cat)}
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] transition-colors ${
              (cat === 'All' && !categoryFilter) || cat === categoryFilter
                ? 'bg-white/12 text-white'
                : 'bg-white/4 text-white/40 hover:bg-white/8'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-1">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-8 text-center">
            <Plug className="size-8 text-white/15" />
            <p className="text-xs text-white/30">
              {scanError
                ? scanError
                : plugins.length === 0
                  ? 'No plugins scanned yet. Click the refresh icon to scan your system.'
                  : 'No plugins match your search.'}
            </p>
            <p className="text-[10px] text-white/20">
              VST3 and Audio Unit plugins on macOS are supported.
            </p>
          </div>
        ) : (
          filtered.map((plugin) => (
            <button
              key={plugin.id}
              className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors hover:bg-white/5"
              onClick={() => {
                if (targetTrackId) {
                  onInsertPlugin(targetTrackId, plugin);
                }
              }}
              disabled={!targetTrackId}
              title={targetTrackId ? `Insert on track` : 'Select a track first'}
            >
              <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-white/5">
                <Plug className="size-3.5 text-white/40" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-white/80">{plugin.name}</p>
                <p className="truncate text-[10px] text-white/30">
                  {plugin.vendor} · {plugin.format.toUpperCase()} · {plugin.isInstrument ? 'Instrument' : 'Effect'}
                </p>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
