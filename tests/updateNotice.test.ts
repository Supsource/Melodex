import { describe, expect, it } from 'vitest';

import { shouldShowUpdateNotice, updateNoticeVersion, type UpdateStatus } from '../src/common/updateNotice';
import { useUpdateStore } from '../src/renderer/hooks/useUpdateStore';

const available = (version: string): UpdateStatus => ({ status: 'available', version });

describe('update notice visibility', () => {
  it('hides idle, checking, and error states', () => {
    expect(shouldShowUpdateNotice({ status: 'idle' }, null)).toBe(false);
    expect(shouldShowUpdateNotice({ status: 'checking' }, null)).toBe(false);
    expect(shouldShowUpdateNotice({ status: 'error', message: 'offline' }, null)).toBe(false);
  });

  it('shows an available, downloading, or downloaded version', () => {
    expect(shouldShowUpdateNotice(available('1.0.7'), null)).toBe(true);
    expect(shouldShowUpdateNotice({ status: 'downloading', version: '1.0.7', percent: 64 }, null)).toBe(true);
    expect(shouldShowUpdateNotice({ status: 'downloaded', version: '1.0.7' }, null)).toBe(true);
  });

  it('hides a dismissed version for the rest of the session', () => {
    expect(shouldShowUpdateNotice(available('1.0.7'), '1.0.7')).toBe(false);
    expect(updateNoticeVersion(available('1.0.7'))).toBe('1.0.7');
  });

  it('shows a newer version after an older version was dismissed', () => {
    expect(shouldShowUpdateNotice(available('1.0.8'), '1.0.7')).toBe(true);
  });
});

describe('update store dismiss', () => {
  it('remembers the dismissed version without touching later versions', () => {
    useUpdateStore.setState({
      status: available('1.0.7'),
      dismissedVersion: null
    });
    useUpdateStore.getState().dismiss();
    expect(useUpdateStore.getState().dismissedVersion).toBe('1.0.7');
    expect(shouldShowUpdateNotice(useUpdateStore.getState().status, useUpdateStore.getState().dismissedVersion)).toBe(false);
    useUpdateStore.setState({ status: available('1.0.8') });
    expect(shouldShowUpdateNotice(useUpdateStore.getState().status, useUpdateStore.getState().dismissedVersion)).toBe(true);
  });
});
