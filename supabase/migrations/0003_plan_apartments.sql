-- Apartments from the architect's plans and official unit list:
--  * studios (garsonjerë) have 0 bedrooms, so rooms may be 0
--  * official net areas have two decimals
--  * terrace area (from the floor plans) is stored separately; it is not admin-editable
-- Re-runnable.

alter table public.apartments alter column area type numeric(7,2);
alter table public.apartments add column if not exists terrace numeric(7,2) check (terrace is null or terrace >= 0);

alter table public.apartments drop constraint if exists apartments_rooms_check;
alter table public.apartments drop constraint if exists apartments_rooms_supported;
alter table public.apartments add constraint apartments_rooms_supported check (rooms between 0 and 4);

alter table public.inquiries drop constraint if exists inquiries_rooms_check;
alter table public.inquiries add constraint inquiries_rooms_check check (rooms is null or rooms between 0 and 4);
