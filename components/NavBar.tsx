'use client';
import Link from 'next/link';
import { useEffect, useState, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { createClient } from '@/lib/supabase-browser';
import NotificationBell from './NotificationBell';
import MessageBubble from './MessageBubble';
import { signOutHere } from '@/lib/sign-out';
import { navGroupForRole, featureKey, type Role } from '@/lib/feature-catalog';

const supabase = createClient();

export default function NavBar({ role, email }: { role: Role; email: string }) {
  const pathname = usePathname();
  const [userId, setUserId] = useState<string | null>(null);
  const [firstName, setFirstName] = useState('');
  // A driver who belongs to a hauling company gets a much shorter nav than
  // one of Bone's own crew — they are here for haul tickets only. Until the
  // profile has answered (undefined) a driver is shown that short nav: the
  // company's driver must never be offered Bone's tabs, even for a moment.
  const [haulerId, setHaulerId] = useState<string | null | undefined>(undefined);
  const [approvals, setApprovals] = useState(0);
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  // Tabs a master admin has switched off for this role (feature_flags).
  useEffect(() => {
    supabase.from('feature_flags').select('key, enabled').eq('enabled', false).then(({ data }) => {
      setHidden(new Set(((data as { key: string }[]) || []).map((r) => r.key)));
    });
  }, []);

  // Who is signed in, asked of the server (the same cookie that guards the
  // page), not of the browser's Supabase client, which on a stalled phone
  // answers nothing. No answer leaves it unknown, and unknown stays on the
  // short nav. A flat "not signed in" goes back to the sign-in screen.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await fetch('/api/me', { cache: 'no-store' });
        if (res.status === 401) { window.location.assign('/login'); return; }
        const json = await res.json();
        if (!live || !json.ok) return;
        setUserId(json.me.id);
        setHaulerId(json.me.hauler_id ?? null);
        const fn = (json.me.full_name || '').trim().split(/\s+/)[0];
        setFirstName(fn || (email ? email.split('@')[0] : ''));
      } catch { /* offline: stays unknown */ }
    })();
    return () => { live = false; };
  }, [email]);

  // The browser's own Supabase client does the reading and saving on every
  // screen. If it has stalled, nothing loads and nothing saves, and the
  // person has no way to know why. Asked once, with a time limit; a stall
  // shows a bar with the way out.
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => { if (live) setStalled(true); }, 8000);
    supabase.auth.getSession().then(() => { clearTimeout(timer); }).catch(() => { clearTimeout(timer); });
    return () => { live = false; clearTimeout(timer); };
  }, []);

  // Red badge on the tab that owns this role's pending approvals: submitted
  // tickets for office/admin, office-approved ones awaiting funds for the
  // funder, submitted ones for the contractor's own crews.
  useEffect(() => {
    const waitingFor: Partial<Record<Role, string>> = {
      admin: 'submitted',
      master_admin: 'submitted',
      office: 'submitted',
      contractor: 'submitted',
      funder: 'office_approved',
    };
    const status = waitingFor[role];
    if (!status) return;
    supabase
      .from('work_orders')
      .select('id', { count: 'exact', head: true })
      .eq('status', status)
      .then(({ count }) => setApprovals(count || 0));
  }, [role, pathname]);

  async function logout() {
    await signOutHere(supabase);
  }

  const adminLinks = [
    { href: '/work-orders/orders',    label: 'Orders' },
    { href: '/work-orders',           label: 'Tickets' },
    { href: '/work-orders/invoices',  label: 'Invoices' },
    { href: '/haulers',               label: 'Haulers' },
    { href: '/admin',                 label: 'Deliveries' },
    { href: '/admin/delivery-log',    label: 'Delivery Log' },
    { href: '/admin/customers',       label: 'Customers' },
    { href: '/admin/dashboard',       label: 'Dashboard' },
    { href: '/admin/po',              label: 'PO #' },
    { href: '/admin/hours',           label: 'Time Clock' },
    { href: '/fleet',                 label: 'Fleet' },
    { href: '/admin/users',           label: 'Users' },
  ];
  // Office reviews + invoices tickets; it doesn't run the rest of the shop.
  const officeLinks = [
    { href: '/work-orders/orders',  label: 'Orders' },
    { href: '/work-orders',         label: 'Tickets' },
    { href: '/work-orders/invoices', label: 'Invoices' },
    { href: '/haulers',             label: 'Haulers' },
    { href: '/driver/customers',    label: 'Customers' },
    { href: '/driver/hours',        label: 'Hours' },
    { href: '/tasks',               label: 'Tasks' },
    { href: '/reminders',           label: 'Reminders' },
  ];
  // Field crew: fill out tickets, plus the delivery side of the business.
  const driverLinks = [
    { href: '/tickets',               label: 'My Tickets' },
    { href: '/tickets/new',           label: 'New Ticket' },
    { href: '/driver',                label: 'Deliveries' },
    { href: '/driver/delivery-log',   label: 'Delivery Log' },
    { href: '/driver/customers',      label: 'Customers' },
    { href: '/driver/hours',          label: 'Hours' },
    { href: '/fleet',                 label: 'Fleet' },
    { href: '/tasks',                 label: 'Tasks' },
    { href: '/reminders',             label: 'Reminders' },
  ];
  const contractorLinks = [
    { href: '/contractor',           label: 'Work Orders' },
    { href: '/contractor/approvals', label: 'Approvals' },
    { href: '/contractor/rates',     label: 'Rates' },
    { href: '/messages',             label: 'Messages' },
  ];
  // Haulers see only their own company's side of the app.
  // A hauling company's driver: haul tickets, nothing else.
  const haulerDriverLinks = [
    { href: '/tickets',     label: 'My Tickets' },
    { href: '/tickets/new', label: 'New Ticket' },
  ];
  const haulerLinks = [
    { href: '/hauler',              label: 'Loads' },
    { href: '/tickets',             label: 'Tickets' },
    { href: '/hauler/pay',          label: 'Pay' },
    { href: '/hauler/drivers',      label: 'Drivers' },
    { href: '/hauler/equipment',    label: 'Trucks & Equipment' },
    { href: '/hauler/availability', label: 'Availability' },
    { href: '/hauler/time-clock',   label: 'Time Clock' },
    { href: '/hauler/company',      label: 'Company' },
    { href: '/messages',            label: 'Messages' },
  ];
  const funderLinks = [
    { href: '/funder',         label: 'Orders' },
    { href: '/funder/approve', label: 'Approve Funds' },
  ];
  // Mechanic / labor are hourly staff: clock in + tasks/reminders.
  const hourlyLinks = [
    { href: '/driver/hours', label: 'Hours' },
    { href: '/tasks',        label: 'Tasks' },
    { href: '/reminders',    label: 'Reminders' },
  ];
  const baseLinks =
    role === 'admin' || role === 'master_admin'
      ? adminLinks
      : role === 'office'
      ? officeLinks
      : role === 'contractor'
      ? contractorLinks
      : role === 'funder'
      ? funderLinks
      : role === 'hauler'
      ? haulerLinks
      : role === 'driver' && haulerId !== null
      ? haulerDriverLinks
      : role === 'driver' || role === 'mechanic'
      ? driverLinks
      : hourlyLinks;
  // Hide tabs a master admin switched off for this role. (Reminders &
  // Permissions live on the Dashboard, not the top nav.)
  // Which tab wears the pending-approval badge for this role.
  const approvalsHref =
    role === 'contractor' ? '/contractor/approvals'
    : role === 'funder' ? '/funder/approve'
    : '/work-orders';
  const group = navGroupForRole(role);
  const links = group ? baseLinks.filter((l) => !hidden.has(featureKey(group, l.href))) : baseLinks;

  function isActive(href: string): boolean {
    if (!pathname) return false;
    if (['/admin', '/driver', '/tickets', '/work-orders', '/contractor', '/funder', '/haulers', '/hauler'].includes(href)) {
      return pathname === href;
    }
    return pathname === href || pathname.startsWith(href + '/');
  }

  // The user guide section for this role.
  const helpHref = '/help#' + (
    role === 'admin' || role === 'master_admin' ? 'admin-running-the-company-side'
    : role === 'office' ? 'admin-and-office-orders-sending-loads-approving-tickets'
    : role === 'hauler' ? 'lessors-hauling-companies'
    : role === 'driver' && haulerId ? 'lessors-drivers'
    : role === 'driver' || role === 'mechanic' ? 'drivers-bones-own-crews'
    : role === 'labor' ? 'hourly-employees-mechanics-and-labor'
    : 'getting-in');

  // Bring the active tab into view when the row scrolls.
  const activeTabRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [pathname]);

  return (
    <header className="bg-white border-b border-gray-200 shadow-sm sticky top-0 z-40">
      {/* yellow accent stripe at the top — Bone brand touch */}
      <div className="h-1 bg-accent-400" />
      {stalled && (
        <div className="bg-red-700 text-white text-sm px-4 py-2 flex items-center justify-between gap-3 flex-wrap">
          <span>This phone&apos;s sign-in has stalled, so nothing will load or save. Sign in again to fix it.</span>
          <button onClick={logout} className="px-3 py-1 rounded-md bg-white text-red-800 font-semibold">Sign in again</button>
        </div>
      )}

      <div className="max-w-5xl mx-auto px-4">
        {/* Row 1 — logo on the left, bell + email + sign out on the right. */}
        {/* The logo gives way before the buttons do: on a narrow phone, or
            with big text on, Sign out must never be pushed off the screen. */}
        <div className="flex items-center justify-between py-3 gap-2 sm:gap-3">
          <Link href="/" className="min-w-0 shrink inline-flex items-center" aria-label="Bone — Home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/bone-logo.png"
              alt="Bone"
              className="h-7 sm:h-9 w-auto max-w-full object-contain object-left"
            />
          </Link>
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {userId && <MessageBubble userId={userId} href="/messages" />}
            {userId && <NotificationBell userId={userId} />}
            <Link
              href={helpHref}
              aria-label="Help"
              title="How to use this screen"
              className="text-gray-500 hover:text-brand-700 text-sm font-semibold w-5 h-5 inline-flex items-center justify-center rounded-full border border-current"
            >
              ?
            </Link>
            <Link
              href="/settings"
              aria-label="Settings"
              title="Settings"
              className="text-gray-500 hover:text-brand-700"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </Link>
            <Link
              href="/account"
              title={email}
              className="text-sm text-gray-600 hover:text-gray-900 hidden sm:inline"
            >
              {firstName || email}
            </Link>
            <button
              onClick={logout}
              className="text-sm text-gray-600 hover:text-brand-700 whitespace-nowrap"
            >
              Sign out
            </button>
          </div>
        </div>

        {/* Row 2 — one row of tabs that scrolls sideways on a phone, instead
            of stacking into three rows above every screen. The active tab is
            scrolled into view on arrival. */}
        <nav className="flex gap-1 pb-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0">
          {links.map((l) => {
            const active = isActive(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                ref={active ? activeTabRef : undefined}
                className={[
                  'px-3 py-1.5 text-sm rounded-md whitespace-nowrap transition-colors',
                  active
                    ? 'bg-brand-50 text-brand-700 font-semibold'
                    : 'text-gray-700 hover:bg-accent-50 hover:text-brand-700',
                ].join(' ')}
              >
                {l.label}
                {l.href === approvalsHref && approvals > 0 && (
                  <span className="ml-1.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 text-[10px] font-bold bg-red-500 text-white rounded-full align-middle">
                    {approvals > 9 ? '9+' : approvals}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
