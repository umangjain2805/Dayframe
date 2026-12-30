import { Globe, ShieldAlert } from 'lucide-react';
import { toast } from '../../storage/ui';
import { ALL_SITES, INSTAGRAM, requestOrigins, revokeOrigins, useSiteAccess } from '../../hooks/usePermissions';

/** Shown on pages whose features work better (or only) with site access. */
export function SiteAccessBanner({ reason }: { reason: string }) {
  const access = useSiteAccess();
  if (!access.supported || access.allSites !== false) return null;
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-med/40 bg-med/10 px-4 py-3 text-sm animate-rise" role="note">
      <ShieldAlert size={18} className="shrink-0 text-med" />
      <span className="min-w-[240px] flex-1">
        Optional site access lets Dayframe {reason}. Without it, blocked sites show the browser’s generic “blocked” page instead. Nothing is sent anywhere; data stays on this device.
      </span>
      <button
        type="button"
        className="btn-primary h-9 text-sm"
        onClick={() => void requestOrigins(ALL_SITES).then((ok) => toast(ok ? 'Site access granted.' : 'Site access was not granted.'))}
      >
        <Globe size={15} /> Allow site access
      </button>
    </div>
  );
}

/** Settings → Permissions. */
export function PermissionsSection() {
  const access = useSiteAccess();
  if (!access.supported) return <p className="text-xs text-faint">Available once Dayframe is installed as a browser extension.</p>;
  const row = (label: string, description: string, granted: boolean | null, origins: string[]) => (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <span>
        <span className="block text-sm text-ink">{label}</span>
        <span className="block text-xs text-faint">{description}</span>
      </span>
      {granted ? (
        <button type="button" className="btn-ghost h-8 shrink-0 text-xs" onClick={() => void revokeOrigins(origins)}>
          Revoke
        </button>
      ) : (
        <button type="button" className="btn-primary h-8 shrink-0 text-xs" onClick={() => void requestOrigins(origins)} disabled={granted === null}>
          Allow
        </button>
      )}
    </div>
  );
  return (
    <>
      <p className="text-xs leading-relaxed text-faint">
        Dayframe only asks for site access when a feature needs it. Everything stays on this device; Dayframe has no server.
      </p>
      <div className="divide-y divide-line rounded-xl border border-line px-4">
        {row('All websites', 'Screen time, the personal blocking page, closing already-open blocked tabs and limit warnings.', access.allSites, ALL_SITES)}
        {row('Instagram', 'Counts Reels you watch and blocks them past your daily limit.', access.instagram || access.allSites, INSTAGRAM)}
      </div>
    </>
  );
}
