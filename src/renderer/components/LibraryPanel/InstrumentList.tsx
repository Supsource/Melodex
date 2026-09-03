import {
  catalogEntryToTrackType,
  type LibraryCatalogEntry
} from '../../../audio/instruments/instrumentBrowser';
import type { AddTrackRequest } from '@common/types';
import type { InstrumentId } from '../../../audio/instruments/instrumentRegistry';
import { InstrumentBrowserList } from './InstrumentBrowserList';

interface InstrumentListProps {
  onSelect: (request: AddTrackRequest) => void;
}

export function InstrumentList({ onSelect }: InstrumentListProps) {
  const handleCatalogSelect = (entry: LibraryCatalogEntry) => {
    onSelect({
      type: catalogEntryToTrackType(entry),
      instrumentId: entry.definition.id as InstrumentId,
      name: entry.label ?? entry.definition.name
    });
  };

  return <InstrumentBrowserList onSelect={handleCatalogSelect} />;
}
