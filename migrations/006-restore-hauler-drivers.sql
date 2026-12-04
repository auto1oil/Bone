-- 006 — Put a hauling company's drivers back under their company.
--
-- Until the Users screen was fixed, saving a hauling company's driver there
-- cleared the company on their login. That made them one of Bone's own
-- drivers, with Bone's Fleet, Customers, Deliveries and Hours. This finds
-- every driver login with no company that a hauling company has put on one
-- of its loads, and gives it that company back. Safe to run more than once.
--
-- The Users screen lists the same logins in a red box with a Move button;
-- this does all of them at once.

update public.profiles
set hauler_id = hid
from (
  select distinct on (driver_id) driver_id as did, hauler_id as hid
  from public.hauler_loads
  where driver_id is not null
  order by driver_id, created_at desc
) latest
where id = did
  and hauler_id is null
  and role = 'driver';
