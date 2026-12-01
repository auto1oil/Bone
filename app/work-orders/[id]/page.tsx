'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase-browser';
import { STATUS_LABEL, STATUS_TONE, ticketLabel, formNumber, type WorkOrder, type WorkOrderStatus } from '@/lib/work-orders';
import { ticketFormatInfo } from '@/lib/ticket-formats';
import WorkOrderForm from '@/components/WorkOrderForm';
import PlaceCheckPanel from '@/components/PlaceCheckPanel';
import TicketHistory from '@/components/TicketHistory';
import type { PlaceCheck } from '@/lib/place-check';

// The office's view of one ticket: the same form the crew filled in, fully
// editable, with Approve / Send back at the bottom and the approval trail on
// the side.

type Person = { id: string; full_name: string | null; email: string };

export default function OfficeWorkOrderPage({ params }: { params: { id: string } }) {
  const [wo, setWo] = useState<WorkOrder | null>(null);
  const [people, setPeople] = useState<Record<string, Person>>({});
  const [error, setError] = useState('');
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [invoiceMsg, setInvoiceMsg] = useState('');
  const [factorBusy, setFactorBusy] = useState(false);
  const [factorMsg, setFactorMsg] = useState('');
  // Deleting a ticket and voiding its invoice are the admin's alone; the
  // server holds the same line.
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminBusy, setAdminBusy] = useState('');
  const [adminMsg, setAdminMsg] = useState('');
  // Paper copies that came in carrying this ticket's number.
  const [clashes, setClashes] = useState<{ id: string; label: string; number: string }[]>([]);
  const woId = wo?.id; const woLabel = wo ? ticketLabel(wo) : '';
  useEffect(() => {
    if (!woId) return;
    (async () => {
      const supabase = createClient();
      const { data } = await supabase.from('work_orders')
        .select('id, ticket_no, ticket_number, paper, paper_dup, ticket_format')
        .eq('paper_dup_of', woLabel).gt('paper_dup', 0).limit(10);
      setClashes(((data as WorkOrder[]) || []).map((r) => ({ id: r.id, label: ticketLabel(r), number: formNumber(r) || '' })));
    })();
  }, [woId, woLabel]);

  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single();
      setIsAdmin(me?.role === 'admin' || me?.role === 'master_admin');
    })();
  }, []);

  useEffect(() => {
    (async () => {
      const res = await fetch(`/api/work-orders/${params.id}`, { cache: 'no-store' });
      const json = await res.json();
      if (!json.ok) { setError(json.error || 'Could not load this ticket.'); return; }
      setWo(json.work_order as WorkOrder);
    })();
  }, [params.id]);

  // Resolve the ids on the approval trail to names (every signed-in user may
  // read profiles, so this is a direct query).
  useEffect(() => {
    if (!wo) return;
    const ids = Array.from(new Set(
      [wo.submitted_by, wo.office_approved_by, wo.contractor_approved_by, wo.funder_approved_by]
        .filter((v): v is string => !!v),
    ));
    if (ids.length === 0) return;
    (async () => {
      const supabase = createClient();
      const { data } = await supabase.from('profiles').select('id, full_name, email').in('id', ids);
      setPeople(Object.fromEntries(((data as Person[]) || []).map((p) => [p.id, p])));
    })();
  }, [wo]);

  async function invoiceNow() {
    if (!wo) return;
    setInvoiceBusy(true); setInvoiceMsg('');
    const res = await fetch(`/api/work-orders/${wo.id}/invoice`, { method: 'POST' });
    const json = await res.json();
    setInvoiceBusy(false);
    setInvoiceMsg(json.ok
      ? (json.local
        ? (json.emailed ? `Invoice ${json.invoice_number} emailed to ${json.emailed_to}.` : `Invoice ${json.invoice_number} created, not emailed. ${json.email_error || ''} Send it from the Invoices tab.`)
        : `Invoiced — QuickBooks #${json.invoice_number}.`)
      : (json.error || 'The invoice didn\u2019t go.'));
    if (json.ok) {
      const fresh = await fetch(`/api/work-orders/${wo.id}`, { cache: 'no-store' }).then((r) => r.json());
      if (fresh.ok) setWo(fresh.work_order as WorkOrder);
    }
  }

  // An invoiced ticket is locked. Voiding its invoice puts it back to
  // Approved, where it can be corrected and invoiced again under a new number.
  async function voidToEdit() {
    if (!wo?.invoice_no) return;
    const reason = window.prompt(`Void INV-${wo.invoice_no} so this ticket can be edited?\n\nThe number is never reused; the corrected ticket gets a new invoice.\n\nWhy is it being voided?`)?.trim();
    if (!reason) return;
    setAdminBusy('void'); setAdminMsg('');
    try {
      const supabase = createClient();
      const { data: inv } = await supabase.from('ticket_invoices').select('id')
        .eq('invoice_no', wo.invoice_no).neq('status', 'void').maybeSingle();
      if (!inv) { setAdminMsg('Could not find that invoice. Void it from the Invoices tab.'); return; }
      const res = await fetch(`/api/invoices/${(inv as { id: string }).id}/void`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }),
      });
      const json = await res.json();
      if (!json.ok) { setAdminMsg(json.error || 'Could not void the invoice.'); return; }
      const fresh = await fetch(`/api/work-orders/${wo.id}`, { cache: 'no-store' }).then((r) => r.json());
      if (fresh.ok) setWo(fresh.work_order as WorkOrder);
      setAdminMsg(`INV-${wo.invoice_no} is void. The ticket is back to Approved: make the changes, save, then Send Invoice.`);
    } catch {
      setAdminMsg('Network error — try again.');
    } finally {
      setAdminBusy('');
    }
  }

  async function deleteTicket() {
    if (!wo) return;
    const past = wo.status !== 'draft';
    const what = `${ticketLabel(wo)}${wo.job_name ? ` · ${wo.job_name}` : ''}`;
    let reason = '';
    if (past) {
      reason = window.prompt(
        `Delete ${what}?\n\nThis removes the ticket, its loads and its times for good. It can\u2019t be undone.`
        + (wo.invoice_no ? `\n\nIt is invoiced as INV-${wo.invoice_no}; that invoice will be voided.` : '')
        + '\n\nWhy is it being deleted? (kept in the history)',
      )?.trim() || '';
      if (!reason) return;
    } else if (!window.confirm(`Delete this draft (${what})? It can\u2019t be undone.`)) return;
    setAdminBusy('delete'); setAdminMsg('');
    try {
      const res = await fetch(`/api/work-orders/${wo.id}`, {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }),
      });
      const json = await res.json();
      if (!json.ok) { setAdminMsg(json.error || 'Could not delete the ticket.'); return; }
      router.push('/work-orders');
    } catch {
      setAdminMsg('Network error — try again.');
    } finally {
      setAdminBusy('');
    }
  }

  // Retry the factoring hand-off for a factor-pay ticket that didn't land.
  async function sendToFactoring() {
    if (!wo) return;
    setFactorBusy(true); setFactorMsg('');
    try {
      const res = await fetch(`/api/work-orders/${wo.id}/factor`, { method: 'POST' });
      const json = await res.json();
      setFactorMsg(json.ok
        ? (json.already_sent ? 'Already with the factoring app.' : 'Sent — the factoring app has it.')
        : (json.error || 'Could not reach the factoring app.'));
      if (json.ok) {
        const fresh = await fetch(`/api/work-orders/${wo.id}`, { cache: 'no-store' }).then((r) => r.json());
        if (fresh.ok) setWo(fresh.work_order as WorkOrder);
      }
    } catch {
      setFactorMsg('Network error — try again.');
    } finally {
      setFactorBusy(false);
    }
  }

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!wo) return <p className="text-sm text-gray-500">Loading…</p>;

  const name = (id: string | null) => (id ? (people[id]?.full_name || people[id]?.email || 'Staff') : null);
  const trail = [
    { label: 'Arrived at job', who: null, at: wo.arrived_at ?? null },
    { label: 'Submitted', who: name(wo.submitted_by), at: wo.submitted_at },
    { label: 'Office', who: name(wo.office_approved_by), at: wo.office_approved_at },
    { label: 'Contractor', who: name(wo.contractor_approved_by), at: wo.contractor_approved_at },
    { label: 'Funds', who: name(wo.funder_approved_by), at: wo.funder_approved_at },
  ].filter((t) => t.at);

  return (
    <div>
      <Link href="/work-orders/approve" className="text-sm text-brand-700 hover:underline">← Review queue</Link>
      <div className="flex items-baseline justify-between gap-2 flex-wrap mt-2 mb-3">
        <h1 className="text-2xl font-semibold">
          {wo.job_number ? `Job ${wo.job_number}` : 'Field ticket'}
          {wo.day_number ? ` · Day ${wo.day_number}` : ''}
          <span className="block text-sm font-normal text-gray-600 tabular-nums">
            {formNumber(wo) ? `${ticketFormatInfo(wo.ticket_format).label} #${formNumber(wo)} · ` : ''}{ticketLabel(wo)}
          </span>
        </h1>
        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${STATUS_TONE[wo.status as WorkOrderStatus]}`}>
          {STATUS_LABEL[wo.status as WorkOrderStatus]}
        </span>
      </div>

      {trail.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-lg px-4 py-2 mb-3 text-xs text-gray-600 flex flex-wrap gap-x-5 gap-y-1">
          {trail.map((t) => (
            <span key={t.label}>
              <span className="font-medium text-gray-700">{t.label}:</span>{' '}
              {t.who ? `${t.who} · ` : ''}{new Date(t.at as string).toLocaleString()}
            </span>
          ))}
        </div>
      )}

      {/* One number, two tickets: said on both of them. */}
      {wo.paper && Number(wo.paper_dup || 0) > 0 && (
        <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 mb-3">
          This paper copy&apos;s sheet number, {(wo.ticket_number || '').trim()}, was already on another ticket
          {wo.paper_dup_of ? ` (${wo.paper_dup_of})` : ''}. That ticket keeps the number; this copy is saved as{' '}
          <strong>{formNumber(wo)}</strong>. If the number was mistyped, correct it below and save.
        </p>
      )}
      {clashes.length > 0 && (
        <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-3 py-2 mb-3">
          A paper copy was uploaded with this ticket&apos;s number. This ticket keeps it; the paper copy is saved as{' '}
          {clashes.map((c, i) => (
            <span key={c.id}>{i > 0 ? ', ' : ''}<Link href={`/work-orders/${c.id}`} className="underline font-semibold">{c.number}</Link> ({c.label})</span>
          ))}.
        </p>
      )}

      <TicketHistory workOrderId={wo.id} stamp={`${wo.status}|${wo.updated_at ?? ''}|${wo.invoice_no ?? ''}`} />

      <div className="mb-3">
        <PlaceCheckPanel
          workOrderId={wo.id}
          check={wo.place_check as PlaceCheck | null}
          canRecheck
          onChange={(c) => setWo({ ...wo, place_check: c, place_check_at: c.checked_at })}
        />
      </div>

      {(wo.status === 'office_approved' || wo.status === 'funds_approved') && !wo.qb_invoice_id && (
        <div className="bg-amber-50 border border-amber-200 rounded-md px-3 py-2 mb-3 flex items-center justify-between gap-3 flex-wrap">
          <span className="text-sm text-amber-900">Approved but not invoiced yet. It can still be edited below; what changes is kept in the history.</span>
          <button
            onClick={invoiceNow}
            disabled={invoiceBusy}
            className="px-3 py-1.5 text-sm bg-brand-700 text-white rounded-md hover:bg-brand-900 disabled:opacity-50 font-medium"
          >
            {invoiceBusy ? 'Sending…' : 'Send Invoice'}
          </button>
        </div>
      )}
      {wo.qb_invoice_number && (
        <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2 mb-3">
          Invoiced in QuickBooks as #{wo.qb_invoice_number}.
        </p>
      )}
      {wo.invoice_no && (
        <div className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2 mb-3 flex items-center justify-between gap-3 flex-wrap">
          <span>
            Invoiced as INV-{wo.invoice_no}. It&apos;s on the <a href="/work-orders/invoices" className="underline">Invoices</a> tab.
            {' '}An invoiced ticket is locked{isAdmin ? '.' : '; an admin voids the invoice to change it.'}
          </span>
          {isAdmin && wo.status === 'invoiced' && (
            <button onClick={voidToEdit} disabled={!!adminBusy}
              className="px-3 py-1.5 text-sm border border-red-300 text-red-700 bg-white rounded-md hover:bg-red-50 disabled:opacity-50 font-medium">
              {adminBusy === 'void' ? 'Voiding…' : 'Void invoice to edit'}
            </button>
          )}
        </div>
      )}
      {invoiceMsg && <p className="text-sm text-gray-700 mb-3">{invoiceMsg}</p>}

      {/* Factor-pay tickets: where the hand-off stands, and the retry when it
          didn't land. Standard-pay tickets show none of this. */}
      {wo.payment_method === 'factor' && (
        wo.factor_sent_at ? (
          <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2 mb-3">
            Factor Payment — sent to the factoring app {new Date(wo.factor_sent_at).toLocaleString()}.
          </p>
        ) : wo.office_approved_at ? (
          <div className="bg-amber-50 border border-amber-200 rounded-md px-3 py-2 mb-3 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-sm text-amber-900">
              Factor Payment — not with the factoring app yet
              {wo.factor_error ? `: ${wo.factor_error}` : ''}.
            </span>
            <button
              onClick={sendToFactoring}
              disabled={factorBusy}
              className="px-3 py-1.5 text-sm bg-brand-700 text-white rounded-md hover:bg-brand-900 disabled:opacity-50 font-medium"
            >
              {factorBusy ? 'Sending…' : 'Resend to factoring'}
            </button>
          </div>
        ) : (
          <p className="text-sm text-gray-600 bg-gray-50 border border-gray-200 rounded-md px-3 py-2 mb-3">
            Factor Payment — goes to the factoring app automatically once the office approves.
          </p>
        )
      )}
      {factorMsg && <p className="text-sm text-gray-700 mb-3">{factorMsg}</p>}

      {adminMsg && <p className="text-sm text-gray-800 bg-gray-50 border border-gray-200 rounded-md px-3 py-2 mb-3">{adminMsg}</p>}

      <WorkOrderForm workOrder={wo} canApprove onSaved={setWo} />

      {isAdmin && (
        <div className="border border-red-200 rounded-lg px-4 py-3 mb-8 flex items-center justify-between gap-3 flex-wrap">
          <div className="text-sm">
            <div className="font-semibold text-red-800">Delete this ticket</div>
            <div className="text-xs text-gray-600">
              Admin only. Removes the ticket, its loads and times for good. A line stays in the history with who deleted it and why.
              {wo.invoice_no ? ` Its invoice INV-${wo.invoice_no} is voided with it.` : ''}
            </div>
          </div>
          <button onClick={deleteTicket} disabled={!!adminBusy}
            className="px-4 py-2 text-sm border border-red-300 text-red-700 rounded-md hover:bg-red-50 disabled:opacity-50 font-medium">
            {adminBusy === 'delete' ? 'Deleting…' : 'Delete ticket'}
          </button>
        </div>
      )}
    </div>
  );
}
