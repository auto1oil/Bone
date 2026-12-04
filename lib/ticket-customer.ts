// The customer's name on a ticket, for a login that can't read the customer
// directory. A hauling company's login is kept out of Bone's customer list,
// but the customer on its own ticket is no secret: it is the contractor name
// printed on the paper. So the name alone is looked up here, with the service
// role, and only for a ticket the caller was already allowed to read.
//
// customer_name is not a column and is never written back: the editable
// allowlist doesn't carry it.

import { createAdminClient } from '@/lib/supabase-admin';

export async function withCustomerName<T extends { business_id?: string | null }>(
  row: T,
): Promise<T & { customer_name: string | null }> {
  let name: string | null = null;
  if (row.business_id) {
    try {
      const { data } = await createAdminClient().from('businesses').select('name').eq('id', row.business_id).maybeSingle();
      name = (data as { name: string } | null)?.name ?? null;
    } catch { /* the ticket still opens without it */ }
  }
  return { ...row, customer_name: name };
}
