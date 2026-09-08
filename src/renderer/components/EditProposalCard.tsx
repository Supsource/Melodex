import type { ConstraintReport } from '../../music-ops/types';
import type { ProposalCardSummary } from '../../music-ops/proposalSummary';
import { Button } from '@/components/ui/button';

interface EditProposalCardProps {
  summary: ProposalCardSummary;
  verification: ConstraintReport[];
  status: 'preview' | 'invalid' | 'stale' | 'clarification';
  busy: boolean;
  previewing: boolean;
  clarification?: string;
  commitFailure?: string | undefined;
  onAccept: () => void;
  onReject: () => void;
  onPreview: () => void;
  onRegenerate?: () => void;
}

export function EditProposalCard({
  summary,
  verification,
  status,
  busy,
  previewing,
  clarification,
  commitFailure,
  onAccept,
  onReject,
  onPreview,
  onRegenerate
}: EditProposalCardProps) {
  const failed = verification.filter((row) => row.status === 'FAILED');
  const keepDisabled = status !== 'preview';
  const scopeLine = summary.scope.join(' · ');

  if (status === 'clarification') {
    return (
      <div className="mt-2 rounded-md border border-white/[0.08] bg-white/[0.04] px-2.5 py-2">
        <p className="text-[12px] text-white/80">
          {clarification || 'What would you like me to change?'}
        </p>
        {!busy ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-2 h-8 rounded-none text-[11px] text-white/60 hover:text-white/85"
            onClick={onReject}
          >
            Dismiss
          </Button>
        ) : null}
      </div>
    );
  }

  if (status === 'invalid') {
    return (
      <div className="mt-2 rounded-md border border-amber-400/20 bg-amber-400/[0.06] px-2.5 py-2">
        <p className="text-[12px] text-white/80">
          {commitFailure || 'This edit could not be applied.'}
        </p>
        {failed.length > 0 ? (
          <ul className="mt-2 space-y-0.5 text-[11px] text-amber-200/90">
            {failed.map((row, index) => (
              <li key={`fail-${index}`}>{row.summary}</li>
            ))}
          </ul>
        ) : null}
        {!busy ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {onRegenerate ? (
              <Button
                type="button"
                size="sm"
                className="h-8 rounded-none border border-white/[0.12] bg-white/[0.08] text-[11px] text-white/90 hover:bg-white/[0.12]"
                onClick={onRegenerate}
              >
                Try again
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 rounded-none text-[11px] text-white/60 hover:text-white/85"
              onClick={onReject}
            >
              Dismiss
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-2 rounded-md border border-white/[0.08] bg-white/[0.04] px-2.5 py-2">
      <p className="text-[13px] font-medium text-white/90">{summary.title}</p>
      {summary.explanation ? (
        <p className="mt-1 text-[12px] text-white/70">{summary.explanation}</p>
      ) : null}
      {status === 'stale' || commitFailure ? (
        <p className="mt-1 text-[11px] text-amber-200/90">
          {commitFailure || 'The project changed.'}
        </p>
      ) : null}
      {summary.changing.length > 0 ? (
        <div className="mt-2">
          <div className="text-[10px] uppercase tracking-[0.12em] text-white/40">Changed</div>
          <ul className="mt-1 space-y-0.5 text-[12px] text-white/75">
            {summary.changing.map((item) => (
              <li key={item.trackId}>• {item.trackName} — {item.description.toLowerCase()}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {scopeLine ? (
        <div className="mt-2 text-[12px] text-white/70">{scopeLine}</div>
      ) : null}
      {summary.keeping.length > 0 ? (
        <div className="mt-2">
          <div className="text-[10px] uppercase tracking-[0.12em] text-white/40">Kept</div>
          <ul className="mt-1 space-y-0.5 text-[12px] text-white/60">
            {summary.keeping.map((label) => (
              <li key={label}>• {label}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {!busy ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {status === 'preview' || previewing ? (
            <Button
              type="button"
              size="sm"
              className="h-8 rounded-none border border-white/[0.12] bg-white/[0.08] text-[11px] text-white/90 hover:bg-white/[0.12]"
              onClick={onPreview}
            >
              {previewing ? 'Stop' : 'Hear changes'}
            </Button>
          ) : null}
          {onRegenerate ? (
            <Button
              type="button"
              size="sm"
              className="h-8 rounded-none border border-white/[0.12] bg-white/[0.08] text-[11px] text-white/90 hover:bg-white/[0.12]"
              onClick={onRegenerate}
            >
              Try again
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            disabled={keepDisabled}
            className="h-8 rounded-none border border-white/[0.12] bg-white/[0.08] text-[11px] text-white/90 hover:bg-white/[0.12] disabled:opacity-40"
            onClick={onAccept}
          >
            Keep
          </Button>
        </div>
      ) : null}
    </div>
  );
}
