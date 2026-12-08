'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase-browser';

// The material dropdown: the list the office keeps on Tickets > Setup, plus
// "Other" for anything not on it. A value that isn't on the list (typed
// before, or since taken off) still shows as itself.

let cache: string[] | null = null;
let loading: Promise<string[]> | null = null;
function loadList(): Promise<string[]> {
  if (cache) return Promise.resolve(cache);
  if (!loading) {
    loading = (async () => {
      try {
        const { data } = await createClient().from('material_types').select('name').eq('active', true).order('name');
        cache = ((data as { name: string }[]) || []).map((r) => r.name);
      } catch { cache = []; }
      return cache!;
    })();
  }
  return loading;
}
// After the office edits the list.
export function forgetMaterialList() { cache = null; loading = null; }

const OTHER = '__other__';

export default function MaterialPicker({
  value, onChange, disabled = false, className = '', blankLabel = '— Pick the material —',
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
  // What the empty choice says (on a load: "same as the ticket").
  blankLabel?: string;
}) {
  const [list, setList] = useState<string[]>(cache || []);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  useEffect(() => { loadList().then(setList); }, []);

  const offList = !!value && !list.some((m) => m.toLowerCase() === value.toLowerCase());

  if (typing) {
    return (
      <div className="flex gap-1.5 min-w-0">
        <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type the material"
          onKeyDown={(e) => { if (e.key === 'Enter') { onChange(typed.trim()); setTyping(false); } }}
          className={`${className} min-w-0`} />
        <button type="button" onClick={() => { onChange(typed.trim()); setTyping(false); }}
          className="px-2.5 text-sm rounded-md bg-brand-700 text-white shrink-0">OK</button>
      </div>
    );
  }
  return (
    <select value={value} disabled={disabled} className={className}
      onChange={(e) => {
        if (e.target.value === OTHER) { setTyped(''); setTyping(true); return; }
        onChange(e.target.value);
      }}>
      <option value="">{blankLabel}</option>
      {offList && <option value={value}>{value}</option>}
      {list.map((m) => <option key={m} value={m}>{m}</option>)}
      <option value={OTHER}>Other (type it)…</option>
    </select>
  );
}
