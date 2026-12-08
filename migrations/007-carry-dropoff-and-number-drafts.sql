-- 007 — One-off fills after section 55 of supabase-setup.sql.
-- Safe to run more than once.

-- Open tickets pick up their order's drop-off and dispatch notes.
update public.work_orders
set dropoff_address = coalesce(dropoff_address, src_drop),
    dispatch_notes  = coalesce(dispatch_notes, src_notes)
from (select id as oid, dropoff_address as src_drop, driver_notes as src_notes from public.job_orders) jo
where order_id = oid
  and status in ('draft', 'submitted', 'rejected');

-- Tickets still with the driver get their form number now (a save does it
-- anyway; this does it for all of them at once).
update public.work_orders set status = status
where form_no is null and status in ('draft', 'rejected');
