import { Music2, Play } from 'lucide-react';

import { useLibraryStore } from '@/hooks/useLibraryStore';
import type { LibraryTemplate } from '@common/types';

const GENRE_COLORS: Record<string, string> = {
  lofi: '#b785ff',
  hiphop: '#ff7a59',
  cinematic: '#7fe7c4',
  edm: '#58d5ff',
  jazz: '#ffd166',
  ambient: '#62c8a7',
  world: '#ff9b71',
  bollywood: '#ff9ecf'
};

interface TemplateCardProps {
  template: LibraryTemplate;
  onSelect: (template: LibraryTemplate) => void;
}

function TemplateCard({ template, onSelect }: TemplateCardProps) {
  const genreColor = GENRE_COLORS[template.genre] ?? '#9aa3b2';

  return (
    <button
      onClick={() => onSelect(template)}
      className="group flex w-full flex-col gap-2 rounded-[8px] border border-white/[0.06] bg-white/[0.02] p-3 text-left transition-colors hover:border-white/[0.1] hover:bg-white/[0.04]"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className="flex size-7 items-center justify-center rounded-[6px]"
            style={{ backgroundColor: `${genreColor}20` }}
          >
            <Music2 className="size-3.5" style={{ color: genreColor }} />
          </div>
          <div className="flex flex-col">
            <span className="text-xs font-medium text-foreground">{template.name}</span>
            <span
              className="text-[9px] font-medium uppercase"
              style={{ color: genreColor }}
            >
              {template.genre}
            </span>
          </div>
        </div>
        <div className="flex size-6 items-center justify-center rounded-[4px] bg-accent/10 text-accent opacity-0 transition-opacity group-hover:opacity-100">
          <Play className="size-2.5" />
        </div>
      </div>

      <div className="flex items-center gap-2 text-[10px] text-muted-foreground/60">
        <span>{template.bpm} BPM</span>
        <span className="text-white/20">·</span>
        <span>{template.key}</span>
      </div>

      <div className="flex flex-wrap gap-1">
        {template.tracks.slice(0, 4).map((track) => (
          <span
            key={track}
            className="rounded-[3px] bg-white/[0.04] px-1.5 py-0.5 text-[9px] capitalize text-muted-foreground/70"
          >
            {track}
          </span>
        ))}
        {template.tracks.length > 4 && (
          <span className="rounded-[3px] bg-white/[0.04] px-1.5 py-0.5 text-[9px] text-muted-foreground/50">
            +{template.tracks.length - 4}
          </span>
        )}
      </div>
    </button>
  );
}

interface TemplateListProps {
  onSelect: (template: LibraryTemplate) => void;
}

export function TemplateList({ onSelect }: TemplateListProps) {
  const templates = useLibraryStore((s) => s.templates);

  const genres = [...new Set(templates.map((t) => t.genre))];

  return (
    <div className="flex flex-col gap-4">
      {genres.map((genre) => (
        <div key={genre} className="flex flex-col gap-2">
          <h4 className="px-1 text-[9px] font-medium uppercase tracking-wider text-muted-foreground/50">
            {genre}
          </h4>
          <div className="flex flex-col gap-2">
            {templates
              .filter((t) => t.genre === genre)
              .map((template) => (
                <TemplateCard
                  key={template.id}
                  template={template}
                  onSelect={onSelect}
                />
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}
