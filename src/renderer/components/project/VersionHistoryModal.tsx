import { VersionHistoryPanel } from '@/components/project/VersionHistoryPanel';

interface VersionHistoryModalProps {
  open: boolean;
  onClose: () => void;
}

export function VersionHistoryModal({ open, onClose }: VersionHistoryModalProps) {
  if (!open) {
    return null;
  }

  return <VersionHistoryPanel onClose={onClose} />;
}
