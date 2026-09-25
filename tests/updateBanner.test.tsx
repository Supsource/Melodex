/** @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { UpdateBannerView } from '../src/renderer/components/UpdateBanner';

describe('UpdateBannerView', () => {
  it('renders the available state', () => {
    render(
      <UpdateBannerView
        status={{ status: 'available', version: '1.0.7' }}
        onDownload={() => undefined}
        onInstall={() => undefined}
        onDismiss={() => undefined}
      />
    );
    expect(screen.getByText('Melodex 1.0.7 is ready')).toBeTruthy();
    expect(screen.getByText('A new update is available')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Update' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dismiss update' })).toBeTruthy();
  });

  it('renders download progress when the updater reports a percent', () => {
    render(
      <UpdateBannerView
        status={{ status: 'downloading', version: '1.0.7', percent: 64 }}
        onDownload={() => undefined}
        onInstall={() => undefined}
        onDismiss={() => undefined}
      />
    );
    expect(screen.getByText('Downloading Melodex 1.0.7...')).toBeTruthy();
    expect(screen.getByText('64%')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull();
  });

  it('renders the downloaded restart state', () => {
    const onInstall = vi.fn();
    render(
      <UpdateBannerView
        status={{ status: 'downloaded', version: '1.0.7' }}
        onDownload={() => undefined}
        onInstall={onInstall}
        onDismiss={() => undefined}
      />
    );
    expect(screen.getByText('Melodex 1.0.7 is ready')).toBeTruthy();
    expect(screen.getByText('Restart to finish the update')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    expect(onInstall).toHaveBeenCalledTimes(1);
  });
});
