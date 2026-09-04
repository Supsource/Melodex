import { LogOut } from 'lucide-react';

import type { EntitlementSnapshot } from '@common/types';
import { Button } from '@/components/ui/button';
import { SettingsRow, SettingsSection } from '../SettingsSection';

interface AccountSettingsPageProps {
  userEmail?: string | null | undefined;
  isAuthenticated?: boolean | undefined;
  entitlement?: EntitlementSnapshot | null | undefined;
  onSignOut?: () => void;
  onManageBilling?: () => void;
}

export function AccountSettingsPage({
  userEmail,
  isAuthenticated,
  entitlement,
  onSignOut,
  onManageBilling
}: AccountSettingsPageProps) {
  return (
    <>
      <SettingsSection overline="Account" title="Identity">
        <SettingsRow label="Signed in as">
          <span className="truncate text-[12px] text-white/80">
            {userEmail && userEmail.trim().length > 0 ? userEmail : 'No email available'}
          </span>
        </SettingsRow>
        <SettingsRow label="Status">
          <span className="text-[12px] text-white/70">{isAuthenticated ? 'Authenticated' : 'Signed out'}</span>
        </SettingsRow>
        {typeof onSignOut === 'function' ? (
          <SettingsRow label="Session" hint="Applies immediately">
            <Button type="button" variant="secondary" className="h-7 w-full px-2 text-[11px]" onClick={onSignOut}>
              <LogOut className="size-3.5" />
              Sign out
            </Button>
          </SettingsRow>
        ) : null}
      </SettingsSection>
      <div className="mt-8">
        <SettingsSection overline="Plan" title="Subscription">
          <SettingsRow label="Plan">
            <span className="text-[12px] capitalize text-white/80">{entitlement?.planId ?? 'free'}</span>
          </SettingsRow>
          <SettingsRow label="Status">
            <span className="text-[12px] text-white/70">{entitlement?.status ?? 'none'}</span>
          </SettingsRow>
          <SettingsRow label="Entitled">
            <span className="text-[12px] text-white/70">{entitlement?.entitled ? 'yes' : 'no'}</span>
          </SettingsRow>
          <SettingsRow label="Credits">
            <span className="text-[12px] text-white/70">
              {typeof entitlement?.creditsAvailable === 'number' ? entitlement.creditsAvailable : '—'}
            </span>
          </SettingsRow>
          <SettingsRow label="Period ends">
            <span className="text-[12px] text-white/70">
              {entitlement?.currentPeriodEnd
                ? new Date(entitlement.currentPeriodEnd).toLocaleDateString()
                : '—'}
            </span>
          </SettingsRow>
          {typeof onManageBilling === 'function' ? (
            <SettingsRow label="Billing">
              <Button
                type="button"
                variant="secondary"
                className="h-7 w-full px-2 text-[11px]"
                onClick={onManageBilling}
              >
                Manage billing
              </Button>
            </SettingsRow>
          ) : null}
        </SettingsSection>
      </div>
    </>
  );
}
