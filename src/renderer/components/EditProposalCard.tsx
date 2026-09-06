import type { ConstraintReport, MusicalDiff } from '../../music-ops/types';
import { Button } from '@/components/ui/button';

interface EditProposalCardProps {
  explanation: string;
  diff: MusicalDiff;
  verification: ConstraintReport[];
  invalid: boolean;
  busy: boolean;
  onAccept: () => void;
  onReject: () => void;
}

export function EditProposalCard({
  explanation,
  diff,
  verification,
  invalid,
  busy,
  onAccept,
  onReject
}: EditProposalCardProps) {
  const changed = diff.entries.filter((entry) => entry.polarity !== 'unchanged');
  const preserved = diff.entries.filter((entry) => entry.polarity === 'unchanged');
  const failed = verification.filter((row) => row.status === 'FAILED');
  const passed = verification.filter((row) => row.status === 'PASSED');

  return (
    <div className="mt-2 rounded-lg border border-[#4d9bff]/30 bg-[#4d9bff]/[0.07] px-2.5 py-2">
      <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#4d9bff]/85">
        AI edit
      </div>
      <p className="mt-1 text-[12px] text-white/80">{explanation}</p>
      {changed.length > 0 ? (
        <ul className="mt-2 space-y-0.5 text-[12px] text-white/72">
          {changed.map((entry, index) => (
            <li key={`c-${index}`}>{entry.summary}</li>
          ))}
        </ul>
      ) : null}
      {preserved.length > 0 ? (
        <ul className="mt-2 space-y-0.5 text-[12px] text-emerald-200/80">
          {preserved.map((entry, index) => (
            <li key={`p-${index}`}>✓ {entry.summary.replace(/^UNCHANGED\s+/i, '')}</li>
          ))}
        </ul>
      ) : null}
      {passed.length > 0 ? (
        <ul className="mt-1 space-y-0.5 text-[11px] text-white/55">
          {passed.map((row, index) => (
            <li key={`ok-${index}`}>✓ {row.summary}</li>
          ))}
        </ul>
      ) : null}
      {failed.length > 0 ? (
        <ul className="mt-1 space-y-0.5 text-[11px] text-amber-200/90">
          {failed.map((row, index) => (
            <li key={`fail-${index}`}>✗ {row.summary}</li>
          ))}
        </ul>
      ) : null}
      {!busy ? (
        <div className="mt-2 flex gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 rounded-none text-[11px] text-white/60 hover:text-white/85"
            onClick={onReject}
          >
            Reject
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={invalid}
            className="h-8 rounded-none border border-white/[0.12] bg-white/[0.08] text-[11px] text-white/90 hover:bg-white/[0.12] disabled:opacity-40"
            onClick={onAccept}
          >
            Accept changes
          </Button>
        </div>
      ) : null}
    </div>
  );
}
