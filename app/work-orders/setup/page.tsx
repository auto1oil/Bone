'use client';
import { useEffect, useState } from 'react';
import { PLACE_RADIUS_FT } from '@/lib/place-radius';
import { TICKET_FORMATS, formNumberText, parseFormNumber } from '@/lib/ticket-formats';
import { fromFeet, toFeet } from '@/lib/distance';
import AdminSubNav from '@/components/AdminSubNav';
import MaterialTypesManager from '@/components/MaterialTypesManager';
import { createClient } from '@/lib/supabase-browser';

// Work-order setup: which QuickBooks item every ticket bills against, and the
// agreed rate per job/phase that the ticket form offers the crew.

type QBItem = { id: string; name: string };
type Rate = {
  id: string;
  job_number: string;
  phase_code: string | null;
  description: string | null;
  rate: number;
  rate_unit: string;
  active: boolean;
};

const RATE_UNITS = ['hour', 'ton', 'load', 'day'];

export default function WorkOrderSetupPage() {
  const supabase = createClient();
  const [items, setItems] = useState<QBItem[]>([]);
  const [itemId, setItemId] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemsError, setItemsError] = useState('');
  const [savedItem, setSavedItem] = useState(false);

  const [rates, setRates] = useState<Rate[]>([]);
  const [newRate, setNewRate] = useState({ job_number: '', phase_code: '', description: '', rate: '', rate_unit: 'hour' });
  const [rateError, setRateError] = useState('');

  // The factoring hand-off: where approved factor-pay tickets get POSTed.
  // Master admin only — it's a credential, and RLS enforces the same line.
  const [isMaster, setIsMaster] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  // How close a load stamp has to be to the pit or the site, in feet.
  const [placeFeet, setPlaceFeet] = useState(String(PLACE_RADIUS_FT));
  const [savedPlace, setSavedPlace] = useState('');
  // The last number handed out on each ticket form; the next ticket gets
  // the one after. null until loaded (or when the SQL hasn't been run).
  const [counters, setCounters] = useState<Record<string, number> | null>(null);
  const [nextDraft, setNextDraft] = useState<Record<string, string>>({});
  const [counterMsg, setCounterMsg] = useState<{ key: string; ok: boolean; text: string } | null>(null);
  const [factorUrl, setFactorUrl] = useState('');
  const [factorKey, setFactorKey] = useState('');
  const [savedFactor, setSavedFactor] = useState(false);
  // The connection test always checks the SAVED values, so the button waits
  // until an endpoint is on file.
  const [factorUrlSaved, setFactorUrlSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('app_settings')
        .select('key, value')
        .in('key', ['work_order_qb_item_id', 'work_order_qb_item_name', 'factoring_webhook_url', 'factoring_api_key', 'place_check_radius_m']);
      const m = new Map(((data as { key: string; value: string }[]) || []).map((r) => [r.key, r.value]));
      setItemId(m.get('work_order_qb_item_id') || '');
      setItemName(m.get('work_order_qb_item_name') || '');
      setFactorUrl(m.get('factoring_webhook_url') || '');
      const savedRadius = Number(m.get('place_check_radius_m'));
      if (Number.isFinite(savedRadius) && savedRadius > 0) setPlaceFeet(String(Math.round(toFeet(savedRadius))));
      setFactorKey(m.get('factoring_api_key') || '');
      setFactorUrlSaved(!!(m.get('factoring_webhook_url') || '').trim());
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single();
        setIsMaster(me?.role === 'master_admin');
        setIsAdmin(me?.role === 'master_admin' || me?.role === 'admin');
      }
      await loadRates();
      await loadCounters();
      // The QuickBooks catalog is only reachable through the server route.
      try {
        const res = await fetch('/api/quickbooks/items', { cache: 'no-store' });
        const json = await res.json();
        if (json.ok) setItems((json.items as QBItem[]) || []);
        else setItemsError(json.error || 'Could not read the QuickBooks catalog.');
      } catch {
        setItemsError('Could not reach QuickBooks.');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadRates() {
    const { data } = await supabase
      .from('job_rates')
      .select('id, job_number, phase_code, description, rate, rate_unit, active')
      .order('job_number');
    setRates((data as Rate[]) || []);
  }

  async function saveItem(id: string) {
    const picked = items.find((i) => i.id === id);
    setItemId(id);
    setItemName(picked?.name || '');
    setSavedItem(false);
    await supabase.from('app_settings').upsert([
      { key: 'work_order_qb_item_id', value: id },
      { key: 'work_order_qb_item_name', value: picked?.name || '' },
    ], { onConflict: 'key' });
    setSavedItem(true);
    setTimeout(() => setSavedItem(false), 1500);
  }

  async function loadCounters() {
    const { data, error } = await supabase.from('ticket_form_counters').select('format, last_no');
    if (error) { setCounters(null); return; }
    setCounters(Object.fromEntries(((data as { format: string; last_no: number }[]) || []).map((r) => [r.format, Number(r.last_no)])));
  }

  // Move a form's numbering: skip the next number (a paper sheet used it),
  // or jump to a number typed in. The database never hands out a number a
  // ticket on that form already has, whatever is set here.
  async function setNextNumber(key: string, next: number, note: string) {
    setCounterMsg(null);
    if (!Number.isFinite(next) || next < 1) { setCounterMsg({ key, ok: false, text: 'Type the next number to use.' }); return; }
    const { error } = await supabase.from('ticket_form_counters')
      .upsert([{ format: key, last_no: Math.trunc(next) - 1 }], { onConflict: 'format' });
    if (error) { setCounterMsg({ key, ok: false, text: 'Could not save that.' }); return; }
    setNextDraft((d) => { const n = { ...d }; delete n[key]; return n; });
    await loadCounters();
    setCounterMsg({ key, ok: true, text: note });
  }

  // Stored in metres, typed in feet. Admin only — RLS says the same.
  async function savePlaceRadius() {
    const ft = Number(placeFeet);
    if (!Number.isFinite(ft) || ft < 100 || ft > 26400) { setSavedPlace('Enter a distance between 100 and 26,400 feet (5 miles).'); return; }
    const { error } = await supabase.from('app_settings')
      .upsert([{ key: 'place_check_radius_m', value: String(Math.round(fromFeet(ft) * 10) / 10) }], { onConflict: 'key' });
    setSavedPlace(error ? 'Could not save that.' : 'Saved ✓ New stamps and re-checks use it.');
    if (!error) setTimeout(() => setSavedPlace(''), 4000);
  }

  async function saveFactoring() {
    setSavedFactor(false);
    await supabase.from('app_settings').upsert([
      { key: 'factoring_webhook_url', value: factorUrl.trim() },
      { key: 'factoring_api_key', value: factorKey.trim() },
    ], { onConflict: 'key' });
    setFactorUrlSaved(!!factorUrl.trim());
    setTestResult(null);
    setSavedFactor(true);
    setTimeout(() => setSavedFactor(false), 1500);
  }

  async function testFactoring() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/factoring/test', { method: 'POST', cache: 'no-store' });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      setTestResult({ ok: !!json.ok, message: json.message || (json.ok ? 'Connected.' : 'The test did not answer.') });
    } catch (err) {
      setTestResult({ ok: false, message: `Couldn’t run the test: ${err instanceof Error ? err.message : 'network error'}` });
    } finally {
      setTesting(false);
    }
  }

  async function addRate() {
    setRateError('');
    const job = newRate.job_number.trim();
    const amount = Number(newRate.rate);
    if (!job) { setRateError('Enter the job number.'); return; }
    if (!Number.isFinite(amount) || amount <= 0) { setRateError('Enter the rate.'); return; }
    const { error } = await supabase.from('job_rates').insert({
      job_number: job,
      phase_code: newRate.phase_code.trim() || null,
      description: newRate.description.trim() || null,
      rate: amount,
      rate_unit: newRate.rate_unit,
    });
    if (error) { setRateError(error.message); return; }
    setNewRate({ job_number: '', phase_code: '', description: '', rate: '', rate_unit: 'hour' });
    await loadRates();
  }

  async function removeRate(id: string) {
    await supabase.from('job_rates').delete().eq('id', id);
    await loadRates();
  }

  const input = 'px-2.5 py-1.5 border border-gray-300 rounded-md text-sm';

  return (
    <div>
      <AdminSubNav
        tabs={[
          { href: '/work-orders', label: 'All tickets' },
          { href: '/work-orders/approve', label: 'Approve' },
          { href: '/work-orders/history', label: 'History' },
          { href: '/work-orders/setup', label: 'Setup' },
        ]}
        roles={['office', 'admin', 'master_admin']}
      />
      <h1 className="text-2xl font-semibold mb-4">Work order setup</h1>

      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-5">
        <h2 className="font-semibold mb-1">QuickBooks item</h2>
        <p className="text-xs text-gray-500 mb-3">
          Every approved ticket bills one line against this item — hours (or tonnage) × the ticket&apos;s rate.
        </p>
        {itemsError ? (
          <p className="text-sm text-red-600">{itemsError}</p>
        ) : (
          <select value={itemId} onChange={(e) => saveItem(e.target.value)} className={`${input} w-full max-w-md`}>
            <option value="">— Pick an item —</option>
            {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        )}
        {itemId && <p className="text-xs text-gray-500 mt-2">Billing as <strong>{itemName || itemId}</strong>.</p>}
        {savedItem && <p className="text-xs text-emerald-700 mt-1">Saved ✓</p>}
      </div>

      <MaterialTypesManager />

      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-5">
        <h2 className="font-semibold mb-1">Ticket numbers</h2>
        <p className="text-xs text-gray-500 mb-3">
          Each ticket form has its own run of numbers, carried on from its paper pad. A ticket takes the next number of its
          form when the driver finishes it.
          <br /><strong>Keeping some paper sheets?</strong> Type the number after the last sheet you&apos;re holding back
          and tap <strong>Start here</strong>: digital tickets begin there and the paper sheets below it stay yours to use.
          <strong> Skip</strong> passes over one number. A paper copy uploaded with its sheet number is skipped
          automatically, and if a paper sheet comes in with a number a digital ticket already has, the digital ticket
          keeps it and the paper copy is saved with -P on the end.
        </p>
        {counters === null ? (
          <p className="text-sm text-amber-800">Ticket numbers aren&apos;t set up yet. Run the latest SQL from supabase-setup.sql.</p>
        ) : (
          <div className="divide-y divide-gray-100 border border-gray-200 rounded-md">
            {TICKET_FORMATS.map((f) => {
              const next = (counters[f.key] ?? 0) + 1;
              const typed = nextDraft[f.key];
              return (
                <div key={f.key} className="px-3 py-2">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <div className="text-sm font-medium">{f.label}</div>
                      <div className="text-xs text-gray-600">Next ticket: <strong className="tabular-nums">{formNumberText(f.key, next)}</strong></div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        onClick={() => { if (window.confirm(`Skip ${formNumberText(f.key, next)} on ${f.label}? The next ticket will be ${formNumberText(f.key, next + 1)}.`)) setNextNumber(f.key, next + 1, `Skipped ${formNumberText(f.key, next)}.`); }}
                        className="px-2.5 py-1 text-xs border border-gray-300 rounded-md hover:bg-gray-50">
                        Skip {formNumberText(f.key, next)}
                      </button>
                      <input value={typed ?? ''} onChange={(e) => setNextDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                        placeholder="Start at #" inputMode="numeric" aria-label={`Start ${f.label} digital tickets at`} className={`${input} w-28`} />
                      <button
                        disabled={!typed?.trim()}
                        onClick={() => { const n = parseFormNumber(typed || ''); if (n == null) { setCounterMsg({ key: f.key, ok: false, text: 'Type the next number to use.' }); return; } setNextNumber(f.key, n, `Digital tickets start at ${formNumberText(f.key, n)}.${n > next ? ` ${formNumberText(f.key, next)}${n - next > 1 ? ` to ${formNumberText(f.key, n - 1)}` : ''} ${n - next > 1 ? 'are' : 'is'} left for paper.` : ''}`); }}
                        className="px-2.5 py-1 text-xs bg-brand-700 text-white rounded-md hover:bg-brand-900 disabled:opacity-40">
                        Start here
                      </button>
                    </div>
                  </div>
                  {counterMsg?.key === f.key && (
                    <p className={`text-xs mt-1 ${counterMsg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{counterMsg.text}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {isAdmin && (
        <div className="bg-white border border-gray-200 rounded-lg p-4 mb-5">
          <h2 className="font-semibold mb-1">Place check distance</h2>
          <p className="text-xs text-gray-500 mb-3">
            How close a load stamp has to be to the job&apos;s load or unload location to count as there. A stamp farther
            away flags the ticket in the audit. Smaller catches more; larger flags less. The phone&apos;s own GPS error is
            always allowed on top.
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <input type="number" inputMode="numeric" min={100} step={50} value={placeFeet}
              onChange={(e) => setPlaceFeet(e.target.value)} className={`${input} w-28`} />
            <span className="text-sm text-gray-600">feet</span>
            <button onClick={savePlaceRadius} className="px-3 py-1.5 text-sm bg-brand-700 text-white rounded-md hover:bg-brand-900">Save</button>
          </div>
          {savedPlace && <p className={`text-xs mt-2 ${savedPlace.startsWith('Saved') ? 'text-emerald-700' : 'text-red-600'}`}>{savedPlace}</p>}
        </div>
      )}

      {isMaster && (
      <div className="bg-white border border-gray-200 rounded-lg p-4 mb-5">
        <h2 className="font-semibold mb-1">Factoring app</h2>
        <p className="text-xs text-gray-500 mb-3">
          When a hauler completes a ticket as <strong>Factor Payment</strong> and the office
          approves it, the ticket is sent here as approved and ready to fund. Paste the
          endpoint the factoring app gave you; leave it blank and factor tickets simply
          wait until it&apos;s connected.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
          <label className="text-xs text-gray-600 sm:col-span-2">Endpoint URL
            <input value={factorUrl} onChange={(e) => setFactorUrl(e.target.value)}
              placeholder="https://…" className={`${input} w-full block mt-1`} />
          </label>
          <label className="text-xs text-gray-600 sm:col-span-2">API key (if they gave you one)
            <input value={factorKey} onChange={(e) => setFactorKey(e.target.value)}
              type="password" autoComplete="off" className={`${input} w-full block mt-1`} />
          </label>
        </div>
        <div className="mt-3 flex items-center gap-2 flex-wrap">
          <button onClick={saveFactoring} className="px-3 py-1.5 text-sm bg-brand-700 text-white rounded-md hover:bg-brand-900 font-medium">
            Save
          </button>
          <button
            onClick={testFactoring}
            disabled={!factorUrlSaved || testing}
            title={factorUrlSaved ? 'Checks the saved endpoint and key against Auto 1 Funding' : 'Save an endpoint first'}
            className="px-3 py-1.5 text-sm border border-gray-300 rounded-md hover:bg-gray-50 font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {testing ? 'Testing…' : 'Test connection'}
          </button>
          {savedFactor && <span className="text-xs text-emerald-700">Saved ✓</span>}
        </div>
        <p className="text-[11px] text-gray-500 mt-1">The test checks what&apos;s saved — Save first, then test.</p>
        {testResult && (
          <p className={`text-sm mt-2 ${testResult.ok ? 'text-emerald-700' : 'text-red-600'}`}>
            {testResult.ok ? '✓' : '✗'} {testResult.message}
          </p>
        )}
      </div>
      )}

      <div className="bg-white border border-gray-200 rounded-lg p-4">
        <h2 className="font-semibold mb-1">Job rates</h2>
        <p className="text-xs text-gray-500 mb-3">
          What each job pays. The ticket form offers the matching rate so the crew doesn&apos;t have to
          remember it, and contractors see this list on their Rates tab.
        </p>

        <div className="flex flex-wrap gap-2 items-end mb-3">
          <label className="text-xs text-gray-600">Job #
            <input value={newRate.job_number} onChange={(e) => setNewRate({ ...newRate, job_number: e.target.value })} className={`${input} w-28 block mt-1`} />
          </label>
          <label className="text-xs text-gray-600">Phase
            <input value={newRate.phase_code} onChange={(e) => setNewRate({ ...newRate, phase_code: e.target.value })} className={`${input} w-24 block mt-1`} />
          </label>
          <label className="text-xs text-gray-600">Description
            <input value={newRate.description} onChange={(e) => setNewRate({ ...newRate, description: e.target.value })} className={`${input} w-48 block mt-1`} />
          </label>
          <label className="text-xs text-gray-600">Rate
            <input type="number" step="0.01" min="0" value={newRate.rate} onChange={(e) => setNewRate({ ...newRate, rate: e.target.value })} className={`${input} w-24 block mt-1 text-right`} />
          </label>
          <label className="text-xs text-gray-600">Per
            <select value={newRate.rate_unit} onChange={(e) => setNewRate({ ...newRate, rate_unit: e.target.value })} className={`${input} block mt-1`}>
              {RATE_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
          <button onClick={addRate} className="px-3 py-1.5 text-sm bg-brand-700 text-white rounded-md hover:bg-brand-900 font-medium">
            Add
          </button>
        </div>
        {rateError && <p className="text-xs text-red-600 mb-2">{rateError}</p>}

        {rates.length === 0 ? (
          <p className="text-sm text-gray-500">No rates set yet.</p>
        ) : (
          <div className="border border-gray-200 rounded-md divide-y divide-gray-100">
            {rates.map((r) => (
              <div key={r.id} className="px-3 py-2 flex justify-between items-center gap-3 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">Job {r.job_number}</span>
                  {r.phase_code ? <span className="text-gray-500"> · phase {r.phase_code}</span> : null}
                  {r.description ? <span className="block text-xs text-gray-500 truncate">{r.description}</span> : null}
                </span>
                <span className="shrink-0 tabular-nums">${Number(r.rate).toFixed(2)}/{r.rate_unit}</span>
                <button onClick={() => removeRate(r.id)} className="shrink-0 text-xs text-red-600 hover:underline">Remove</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
