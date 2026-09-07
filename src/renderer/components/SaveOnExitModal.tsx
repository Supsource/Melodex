import { Button } from '@/components/ui/button';

interface SaveOnExitModalProps {
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}

export function SaveOnExitModal({ saving, onSave, onDiscard, onCancel }: SaveOnExitModalProps) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-sm rounded-lg border border-white/[0.08] bg-[#161618] p-4 shadow-xl">
        <h2 className="text-[15px] font-medium text-white/90">Save the project before exiting?</h2>
        <p className="mt-2 text-[13px] text-white/50">
          You have unsaved changes. Save writes the current project to its file.
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" size="sm" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="secondary" size="sm" disabled={saving} onClick={onDiscard}>
            Do not save
          </Button>
          <Button size="sm" disabled={saving} onClick={onSave}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>
    </div>
  );
}
