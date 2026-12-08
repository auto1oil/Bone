'use client';
import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase-browser';
import { forgetMaterialList } from '@/components/MaterialPicker';

// The materials drivers pick from. Office and admin add, hide and bring back;
// nothing is deleted, so an old ticket's material still reads.
type Mat = { id: string; name: string; active: boolean };

export default function MaterialTypesManager() {
  const supabase = createClient();
  const [rows, setRows] = useState<Mat[] | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    const { data, error: err } = await supabase.from('material_types').select('id, name, active').order('name');
    if (err) { setRows(null); setError('The material list isn’t set up yet. Run the latest SQL.'); return; }
    setRows((data as Mat[]) || []);
    forgetMaterialList();
  }, [supabase]);
  useEffect(() => { refresh(); }, [refresh]);

  async function add() {
    const n = name.trim();
    if (!n) return;
    setError('');
    const { error: err } = await supabase.from('material_types').insert({ name: n });
    if (err) { setError(/duplicate|unique/i.test(err.message) ? 'That one is already on the list.' : err.message); return; }
    setName('');
    refresh();
  }
  async function toggle(m: Mat) {
    await supabase.from('material_types').update({ active: !m.active }).eq('id', m.id);
    refresh();
  }

  const input = 'px-2.5 py-1.5 border border-gray-300 rounded-md text-sm';
  return (
    <div className="bg-white border border-gray-200 rounded-lg p-4 mb-5">
      <h2 className="font-semibold mb-1">Materials</h2>
      <p className="text-xs text-gray-500 mb-3">
        The list drivers pick from on the ticket and on each load. They can still type one that isn&apos;t here.
      </p>
      <div className="flex gap-2 flex-wrap mb-3">
        <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }}
          placeholder="Add a material" className={`${input} w-56`} />
        <button onClick={add} className="px-3 py-1.5 text-sm bg-brand-700 text-white rounded-md hover:bg-brand-900">Add</button>
      </div>
      {error && <p className="text-xs text-red-600 mb-2">{error}</p>}
      {rows && (
        <div className="flex gap-1.5 flex-wrap">
          {rows.map((m) => (
            <button key={m.id} onClick={() => toggle(m)} title={m.active ? 'Tap to hide from the list' : 'Tap to put back on the list'}
              className={`text-xs px-2.5 py-1 rounded-full border ${m.active ? 'border-gray-300 text-gray-800' : 'border-dashed border-gray-300 text-gray-400 line-through'}`}>
              {m.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
