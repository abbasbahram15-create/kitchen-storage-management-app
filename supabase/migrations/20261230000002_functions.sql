-- Every function here is the whole of what a client can do. Errors are keys the app translates;
-- "detail" carries JSON values for the message.

create function app.fail(p_key text, p_vars jsonb default '{}') returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'P0001', message = 'err.' || p_key, detail = p_vars::text;
end $$;

-- Who is calling --------------------------------------------------------------
create type app.actor as (
  id uuid, kind text, name text, company_id uuid,
  p_received int, p_used int, p_available int, p_customers int, p_reports int, sees_prices boolean
);

-- Refuses every version older than the published one, so skipping the update screen gains nothing.
create function app.check_build() returns void
language plpgsql stable set search_path = '' as $$
declare v text := coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-app-build', '');
begin
  if (select build from app.config) > (case when v ~ '^[0-9]{1,9}$' then v::int else 0 end) then
    perform app.fail('update');
  end if;
end $$;

-- The signed-in person, but only while their session still exists. A sign-in token stays valid
-- for up to an hour by itself; this makes sign-out and password resets count at once.
create function app.uid() returns uuid
language sql stable set search_path = '' as $$
  select s.user_id from auth.sessions s
  where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid and s.user_id = auth.uid()
$$;

-- An owner account that has set up an authenticator must have used it in this session.
create function app.is_admin() returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from app.platform_admins a where a.id = (select app.uid()))
     and (coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
          or not exists (select 1 from auth.mfa_factors f
                         where f.user_id = (select app.uid()) and f.status = 'verified'))
$$;

create function app.require_admin() returns void
language plpgsql stable set search_path = '' as $$
begin
  perform app.check_build();
  if not app.is_admin() then perform app.fail('forbidden'); end if;
end $$;

-- The one gate in front of company data. p_tab: received | used | available | customers |
-- reports | items | manager | any
create function app.guard(p_company uuid, p_tab text, p_level int default 1) returns app.actor
language plpgsql stable set search_path = '' as $$
declare
  a app.actor;
  m app.members;
  c app.companies;
  ok boolean;
begin
  perform app.check_build();
  if app.uid() is null then perform app.fail('signin'); end if;

  if app.is_admin() then
    if not exists (select 1 from app.companies where id = p_company) then perform app.fail('missing'); end if;
    select id, 'support', name, p_company, 2, 2, 1, 2, 1, true into a
      from app.platform_admins where id = app.uid();
    return a;
  end if;

  select * into m from app.members where id = app.uid() and active;
  if m.id is null then perform app.fail('signin'); end if;
  if p_company is distinct from m.company_id then perform app.fail('forbidden'); end if;

  select * into c from app.companies where id = m.company_id;
  if c.locked then perform app.fail('locked'); end if;
  if c.expires_at <= now() then perform app.fail('expired'); end if;

  if m.role = 'manager' then
    a := row(m.id, 'manager', m.full_name, m.company_id, 2, 2, 1, 2, 1, true)::app.actor;
    return a;
  end if;

  a := row(m.id, m.role, m.full_name, m.company_id,
           m.p_received, m.p_used, m.p_available, m.p_customers, m.p_reports, m.sees_prices)::app.actor;
  ok := case p_tab
    when 'any' then true
    when 'received' then a.p_received >= p_level
    when 'used' then a.p_used >= p_level
    when 'available' then a.p_available >= p_level
    when 'customers' then a.p_customers >= p_level
    when 'reports' then a.p_reports >= p_level
    when 'items' then a.p_available >= 1 or a.p_used >= 1 or a.p_received >= 1
    else false -- 'manager'
  end;
  if not ok then perform app.fail('forbidden'); end if;
  return a;
end $$;

create function app.record(a app.actor, p_action text, p_before jsonb, p_after jsonb) returns void
language sql set search_path = '' as $$
  insert into app.history (company_id, by_name, by_support, action, before, after)
  values (a.company_id, a.name, a.kind = 'support', p_action, p_before, p_after)
$$;

create function app.check_date(d date) returns void
language plpgsql stable set search_path = '' as $$
begin
  -- One day of slack for clocks and time zones ahead of the server.
  if d is null then perform app.fail('date_empty'); end if;
  if d < date '2000-01-01' then perform app.fail('year'); end if;
  if d > current_date + 1 then perform app.fail('date'); end if;
end $$;

create function app.check_range(p_from date, p_to date) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_from > p_to then perform app.fail('range_order'); end if;
  if p_from is null or p_to is null or p_to - p_from > 400 then perform app.fail('range'); end if;
end $$;

create function app.text_or_fail(t text, p_max int, p_key text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := btrim(regexp_replace(coalesce(t, ''), '\s+', ' ', 'g'));
begin
  if v = '' or char_length(v) > p_max then perform app.fail(p_key); end if;
  return v;
end $$;

-- Stock -----------------------------------------------------------------------
-- Every change to a company's stock waits its turn, so no two of them work from the same old figures.
create function app.take_turn(p_company uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_company::text, 0));
end $$;

-- Says whether this very save was already done, and notes it if not. A save with the same number but
-- other contents is refused, because the first one is in the books. No number means nothing to check.
-- Call app.take_turn first, before locking any row, or two savers can end up waiting for each other.
create function app.sent_before(p_company uuid, p_send uuid, p_body jsonb) returns boolean
language plpgsql set search_path = '' as $$
begin
  if p_send is null then return false; end if;
  delete from app.sent where company_id = p_company and at < now() - interval '3 days';
  insert into app.sent (company_id, id, body) values (p_company, p_send, p_body) on conflict do nothing;
  if found then return false; end if;
  if (select body from app.sent where company_id = p_company and id = p_send) is distinct from p_body then
    perform app.fail('sent_before');
  end if;
  return true;
end $$;

-- Refuses a change that leaves less than nothing in stock, then costs the item's whole story again in
-- date order. Moving average: each delivery blends into the average, each use takes the average at that
-- moment, and corrections fix later costs too. Food dated before the delivery it came from is paid for
-- by that delivery. What was used plus what is left always equals what was bought.
create function app.settle(p_item uuid) returns void
language plpgsql set search_path = '' as $$
declare
  i app.items;
  e record;
  got numeric;
  used numeric;
  q numeric := 0;     -- in stock
  v numeric := 0;     -- what that stock cost
  avg_c numeric := 0;
  top numeric := 0;
  part numeric;
  rest numeric;
  money numeric;
  c numeric;
  owed_id uuid[] := '{}';
  owed_qty numeric[] := '{}';
  owed_cost numeric[] := '{}';
  n int := 1;         -- first use still waiting for its delivery
begin
  select coalesce(sum(qty), 0) into got from app.receipts where item_id = p_item;
  select coalesce(sum(qty), 0) into used from app.usages where item_id = p_item;
  -- Checked before any price is touched, so a refusal can never hint at one.
  if used > got then
    select * into i from app.items where id = p_item;
    perform app.fail('stock', jsonb_build_object('item', i.name, 'unit', i.unit, 'short', used - got));
  end if;

  for e in
    select 0 as k, id, qty, total_cost as cost, received_on as d, created_at from app.receipts where item_id = p_item
    union all
    select 1, id, qty, cost, used_on, created_at from app.usages where item_id = p_item
    order by d, k, created_at, id
  loop
    if e.k = 0 then
      rest := e.qty;
      money := e.cost;
      while rest > 0 and n <= cardinality(owed_id) loop
        part := least(rest, owed_qty[n]);
        c := case when part = rest then money else round(money * part / rest, 4) end; -- a share of what is still unpaid, so it never runs below nothing
        rest := rest - part;
        money := money - c;
        owed_qty[n] := owed_qty[n] - part;
        owed_cost[n] := owed_cost[n] + c;
        exit when owed_qty[n] > 0;
        update app.usages set cost = owed_cost[n] where id = owed_id[n] and cost <> owed_cost[n];
        n := n + 1;
      end loop;
      q := q + rest;
      v := v + money;
      avg_c := case when q > 0 then v / q else e.cost / e.qty end;
      top := q;
    else
      part := least(q, e.qty);
      c := case when part = q then v else round(v * part / q, 4) end;
      q := q - part;
      v := v - c;
      if q > 0 then avg_c := v / q; end if;
      if part < e.qty then
        owed_id := owed_id || e.id;
        owed_qty := owed_qty || (e.qty - part);
        owed_cost := owed_cost || c;
      elsif c <> e.cost then
        update app.usages set cost = c where id = e.id;
      end if;
    end if;
  end loop;

  update app.items set received_qty = got, used_qty = used, avg_cost = avg_c, full_qty = top where id = p_item;
end $$;

create function app.item_json(i app.items, a app.actor) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', i.id, 'name', i.name, 'unit', i.unit)
    || case when a.p_available >= 1 or a.p_used >= 2 then jsonb_build_object(
         'low_level', i.low_level, 'received', i.received_qty, 'used', i.used_qty,
         'left', i.received_qty - i.used_qty, 'full', i.full_qty) else '{}' end
    || case when a.sees_prices and a.p_available >= 1 then jsonb_build_object(
         'avg_cost', round(i.avg_cost, 4),
         'value', round((i.received_qty - i.used_qty) * i.avg_cost, 3)) else '{}' end
$$;

create function public.list_items(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a app.actor := app.guard(p_company, 'items');
begin
  return (select coalesce(jsonb_agg(app.item_json(i, a) order by i.name), '[]')
          from app.items i where i.company_id = p_company);
end $$;

create function public.update_item(p_company uuid, p_id uuid, p_name text, p_unit text, p_low numeric,
  p_relabel boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a app.actor := app.guard(p_company, 'manager');
  i app.items;
  n app.items;
begin
  perform app.take_turn(p_company);
  select * into i from app.items where id = p_id and company_id = p_company for update;
  if i.id is null then perform app.fail('missing'); end if;
  if p_unit is null or p_unit not in ('kg', 'piece') then perform app.fail('unit'); end if;
  -- The numbers already entered stay as they are and only their unit changes, so that has to be asked for.
  if p_unit <> i.unit and not coalesce(p_relabel, false) and (exists (select 1 from app.receipts where item_id = p_id)
     or exists (select 1 from app.usages where item_id = p_id)) then perform app.fail('unit_used'); end if;
  if p_low < 0 or p_low > 999999999 then perform app.fail('amount'); end if;
  begin
    update app.items set name = app.text_or_fail(p_name, 80, 'item_name'), unit = p_unit, low_level = p_low
      where id = p_id returning * into n;
  exception
    when unique_violation then perform app.fail('item_exists');
    when check_violation then perform app.fail('item_name');
  end;
  perform app.record(a, 'item.edit',
    jsonb_build_object('item', i.name, 'unit', i.unit, 'low_level', i.low_level),
    jsonb_build_object('item', n.name, 'unit', n.unit, 'low_level', n.low_level));
end $$;

-- Removes an item typed by mistake. Refused once anything uses it.
create function public.delete_item(p_company uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a app.actor := app.guard(p_company, 'manager'); i app.items;
begin
  perform app.take_turn(p_company);
  select * into i from app.items where id = p_id and company_id = p_company for update;
  if i.id is null then perform app.fail('missing'); end if;
  if exists (select 1 from app.receipts where item_id = p_id)
     or exists (select 1 from app.usages where item_id = p_id) then perform app.fail('item_in_use'); end if;
  delete from app.items where id = p_id;
  perform app.record(a, 'item.delete', jsonb_build_object('item', i.name, 'unit', i.unit), null);
end $$;

-- Received --------------------------------------------------------------------
create function app.check_receipt(p_qty numeric, p_total numeric, p_on date, p_note text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_qty is null or round(p_qty, 3) <= 0 or p_qty > 999999999 or p_qty = 'NaN' then perform app.fail('amount'); end if;
  if p_total is null or p_total < 0 or p_total > 999999999999 or p_total = 'NaN' then perform app.fail('cost'); end if;
  if char_length(coalesce(p_note, '')) > 200 then perform app.fail('note'); end if;
  perform app.check_date(p_on);
end $$;

create function app.receipt_json(r app.receipts) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('item', i.name, 'unit', i.unit, 'qty', r.qty, 'total', r.total_cost,
    'date', r.received_on, 'note', r.note) from app.items i where i.id = r.item_id
$$;

create function public.add_receipt(p_company uuid, p_item text, p_unit text, p_qty numeric,
  p_total numeric, p_on date, p_note text default '', p_send uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  a app.actor := app.guard(p_company, 'received', 2);
  v_name text := app.text_or_fail(p_item, 80, 'item_name');
  i app.items;
  v_id uuid;
begin
  if app.name_key(v_name) = '' then perform app.fail('item_name'); end if;
  if p_unit is null or p_unit not in ('kg', 'piece') then perform app.fail('unit'); end if;
  perform app.check_receipt(p_qty, p_total, p_on, p_note);
  perform app.take_turn(p_company);
  if app.sent_before(p_company, p_send, jsonb_build_array('receipt', p_item, p_unit, p_qty, p_total, p_on, p_note)) then
    return (select result from app.sent where company_id = p_company and id = p_send);
  end if;

  insert into app.items (company_id, name, unit) values (p_company, v_name, p_unit)
    on conflict (company_id, name_key) do nothing;
  select * into i from app.items
    where company_id = p_company and name_key = app.name_key(v_name);
  if i.unit <> p_unit then
    perform app.fail('item_unit', jsonb_build_object('item', i.name, 'unit', i.unit));
  end if;

  insert into app.receipts (company_id, item_id, qty, total_cost, received_on, note, by_id, by_name)
    values (p_company, i.id, round(p_qty, 3), round(p_total, 3), p_on, btrim(coalesce(p_note, '')), a.id, a.name)
    returning id into v_id;
  perform app.settle(i.id);
  update app.sent set result = v_id where company_id = p_company and id = p_send;
  return v_id;
end $$;

create function public.update_receipt(p_company uuid, p_id uuid, p_item uuid, p_qty numeric,
  p_total numeric, p_on date, p_note text, p_rev int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a app.actor := app.guard(p_company, 'manager');
  r app.receipts;
  n app.receipts;
  i uuid;
begin
  perform app.check_receipt(p_qty, p_total, p_on, p_note);
  perform app.take_turn(p_company);
  select * into r from app.receipts where id = p_id and company_id = p_company;
  if r.id is null or not exists (select 1 from app.items where id = p_item and company_id = p_company) then
    perform app.fail('missing');
  end if;
  -- Someone else corrected it while this form was open: saving would undo their work.
  if p_rev <> r.rev then perform app.fail('changed'); end if;
  update app.receipts set rev = rev + 1, item_id = p_item, qty = round(p_qty, 3), total_cost = round(p_total, 3),
    received_on = p_on, note = btrim(coalesce(p_note, '')) where id = p_id returning * into n;
  for i in select distinct x from unnest(array[r.item_id, n.item_id]) x loop perform app.settle(i); end loop;
  perform app.record(a, 'receipt.edit', app.receipt_json(r), app.receipt_json(n));
end $$;

create function public.delete_receipt(p_company uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a app.actor := app.guard(p_company, 'manager'); r app.receipts;
begin
  perform app.take_turn(p_company);
  select * into r from app.receipts where id = p_id and company_id = p_company;
  if r.id is null then perform app.fail('missing'); end if;
  delete from app.receipts where id = p_id;
  perform app.settle(r.item_id);
  perform app.record(a, 'receipt.delete', app.receipt_json(r), null);
end $$;

create function public.list_receipts(p_company uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a app.actor := app.guard(p_company, 'received');
begin
  perform app.check_range(p_from, p_to);
  return (select coalesce(jsonb_agg(x.j order by x.received_on desc, x.created_at desc), '[]') from (
    select r.received_on, r.created_at,
      jsonb_build_object('id', r.id, 'item_id', r.item_id, 'item', i.name, 'unit', i.unit, 'qty', r.qty,
        'date', r.received_on, 'note', r.note, 'by', r.by_name, 'at', r.created_at, 'rev', r.rev)
      || case when a.sees_prices then jsonb_build_object('total', r.total_cost,
           'unit_cost', round(r.total_cost / r.qty, 4)) else '{}' end as j
    from app.receipts r join app.items i on i.id = r.item_id
    where r.company_id = p_company and r.received_on between p_from and p_to) x);
end $$;

-- Used ------------------------------------------------------------------------
create function app.usage_json(u app.usages) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('item', i.name, 'unit', i.unit, 'qty', u.qty, 'dish', u.dish,
    'meal', u.meal, 'date', u.used_on) from app.items i where i.id = u.item_id
$$;

create function app.check_meal(m text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if m is null or m not in ('breakfast', 'lunch', 'dinner') then perform app.fail('meal'); end if;
end $$;

-- p_lines: [{"item": uuid, "qty": number}, ...]
create function public.add_usage(p_company uuid, p_dish text, p_meal text, p_on date, p_lines jsonb,
  p_send uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  a app.actor := app.guard(p_company, 'used', 2);
  v_dish text := app.text_or_fail(p_dish, 120, 'dish');
  v_group uuid := gen_random_uuid();
  ids uuid[];
  l record;
  i uuid;
begin
  perform app.check_meal(p_meal);
  perform app.check_date(p_on);
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then
    perform app.fail('lines');
  end if;
  perform app.take_turn(p_company);
  if app.sent_before(p_company, p_send, jsonb_build_array('usage', p_dish, p_meal, p_on, p_lines)) then
    return (select result from app.sent where company_id = p_company and id = p_send);
  end if;
  select array_agg(distinct x.item) into ids from jsonb_to_recordset(p_lines) x(item uuid, qty numeric);
  if (select count(*) from app.items where id = any (ids) and company_id = p_company)
     <> cardinality(ids) or array_position(ids, null) is not null then perform app.fail('missing'); end if;

  for l in select * from jsonb_to_recordset(p_lines) x(item uuid, qty numeric) loop
    if l.qty is null or round(l.qty, 3) <= 0 or l.qty > 999999999 or l.qty = 'NaN' then perform app.fail('amount'); end if;
    insert into app.usages (company_id, item_id, dish_id, dish, meal, qty, used_on, by_id, by_name)
      values (p_company, l.item, v_group, v_dish, p_meal, round(l.qty, 3), p_on, a.id, a.name);
  end loop;
  foreach i in array ids loop perform app.settle(i); end loop;
  update app.sent set result = v_group where company_id = p_company and id = p_send;
  return v_group;
end $$;

-- The dish name, meal and date belong to the whole dish, so correcting them on one item corrects the
-- others that were saved with it.
create function public.update_usage(p_company uuid, p_id uuid, p_item uuid, p_dish text, p_meal text,
  p_qty numeric, p_on date, p_rev int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a app.actor := app.guard(p_company, 'manager');
  v_dish text := app.text_or_fail(p_dish, 120, 'dish');
  u app.usages;
  n app.usages;
  o app.usages;
  i uuid;
  v_items uuid[];
begin
  perform app.check_meal(p_meal);
  perform app.check_date(p_on);
  if p_qty is null or round(p_qty, 3) <= 0 or p_qty > 999999999 or p_qty = 'NaN' then perform app.fail('amount'); end if;
  perform app.take_turn(p_company);
  select * into u from app.usages where id = p_id and company_id = p_company;
  if u.id is null or not exists (select 1 from app.items where id = p_item and company_id = p_company) then
    perform app.fail('missing');
  end if;
  if p_rev <> u.rev then perform app.fail('changed'); end if;
  update app.usages set rev = rev + 1, item_id = p_item, dish = v_dish, meal = p_meal, qty = round(p_qty, 3), used_on = p_on
    where id = p_id returning * into n;
  v_items := array[u.item_id, n.item_id];
  perform app.record(a, 'usage.edit', app.usage_json(u), app.usage_json(n));
  for o in select * from app.usages x where x.company_id = p_company and x.dish_id = u.dish_id and x.id <> p_id
      and (x.dish, x.meal, x.used_on) is distinct from (v_dish, p_meal, p_on) loop
    update app.usages set rev = rev + 1, dish = v_dish, meal = p_meal, used_on = p_on where id = o.id returning * into n;
    v_items := v_items || n.item_id;
    perform app.record(a, 'usage.edit', app.usage_json(o), app.usage_json(n));
  end loop;
  for i in select distinct x from unnest(v_items) x loop perform app.settle(i); end loop;
end $$;

create function public.delete_usage(p_company uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a app.actor := app.guard(p_company, 'manager'); u app.usages;
begin
  perform app.take_turn(p_company);
  select * into u from app.usages where id = p_id and company_id = p_company;
  if u.id is null then perform app.fail('missing'); end if;
  delete from app.usages where id = p_id;
  perform app.settle(u.item_id);
  perform app.record(a, 'usage.delete', app.usage_json(u), null);
end $$;

create function public.list_usages(p_company uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a app.actor := app.guard(p_company, 'used');
begin
  perform app.check_range(p_from, p_to);
  return (select coalesce(jsonb_agg(x.j order by x.used_on desc, x.created_at desc, x.name), '[]') from (
    select u.used_on, u.created_at, i.name,
      jsonb_build_object('id', u.id, 'dish_id', u.dish_id, 'item_id', u.item_id, 'item', i.name, 'unit', i.unit,
        'qty', u.qty, 'dish', u.dish, 'meal', u.meal, 'date', u.used_on, 'by', u.by_name, 'at', u.created_at, 'rev', u.rev)
      || case when a.sees_prices then jsonb_build_object('cost', u.cost) else '{}' end as j
    from app.usages u join app.items i on i.id = u.item_id
    where u.company_id = p_company and u.used_on between p_from and p_to) x);
end $$;

-- People fed ------------------------------------------------------------------
create function app.headcount_json(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', h.id, 'date', h.served_on, 'meal', h.meal, 'customers', h.customers,
    'employees', h.employees, 'by', h.by_name, 'at', h.created_at, 'rev', h.rev,
    'contractors', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'workers', k.workers) order by c.name)
      from app.contractor_counts k join app.contractors c on c.id = k.contractor_id
      where k.headcount_id = h.id), '[]'))
  from app.headcounts h where h.id = p_id
$$;

-- p_contractors: [{"name": text, "workers": int}, ...]
-- A manager's correction also corrects how the name is written: "al noor" becomes "Al Noor" everywhere.
create function app.set_contractors(p_company uuid, p_head uuid, p_contractors jsonb, p_respell boolean) returns void
language plpgsql set search_path = '' as $$
declare l record; v_name text; v_id uuid;
begin
  if jsonb_typeof(p_contractors) is distinct from 'array' or jsonb_array_length(p_contractors) > 100 then
    perform app.fail('contractor');
  end if;
  delete from app.contractor_counts where headcount_id = p_head;
  for l in select x.name, x.workers from jsonb_to_recordset(p_contractors) x(name text, workers numeric)
           order by app.name_key(x.name) loop
    v_name := app.text_or_fail(l.name, 80, 'contractor');
    if app.name_key(v_name) = '' then perform app.fail('contractor'); end if;
    if l.workers is null or l.workers <> trunc(l.workers) or l.workers not between 1 and 1000000 then
      perform app.fail('people');
    end if;
    insert into app.contractors (company_id, name) values (p_company, v_name) on conflict (company_id, name_key) do nothing;
    if p_respell then
      update app.contractors set name = v_name
        where company_id = p_company and name_key = app.name_key(v_name) and name <> v_name returning id into v_id;
      -- The name changed in every entry that has it, so a form opened before this must not put the old one back.
      if found then
        update app.headcounts h set rev = h.rev + 1 from app.contractor_counts k
          where k.company_id = p_company and k.contractor_id = v_id and h.company_id = p_company and h.id = k.headcount_id;
      end if;
    end if;
    select id into v_id from app.contractors where company_id = p_company and name_key = app.name_key(v_name);
    begin
      insert into app.contractor_counts values (p_company, p_head, v_id, l.workers::int);
    exception when unique_violation then
      perform app.fail('contractor_twice', jsonb_build_object('name', v_name));
    end;
  end loop;
end $$;

create function app.check_people(p_customers int, p_employees int, p_contractors jsonb) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_customers is null or p_employees is null or p_customers not between 0 and 1000000
     or p_employees not between 0 and 1000000 then perform app.fail('people'); end if;
  if p_customers + p_employees = 0 and coalesce(p_contractors, '[]') = '[]' then perform app.fail('people_none'); end if;
end $$;

create function public.add_headcount(p_company uuid, p_on date, p_meal text, p_customers int,
  p_employees int, p_contractors jsonb default '[]', p_send uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a app.actor := app.guard(p_company, 'customers', 2); v_id uuid;
begin
  perform app.check_date(p_on);
  perform app.check_meal(p_meal);
  perform app.check_people(p_customers, p_employees, p_contractors);
  perform app.take_turn(p_company);
  if app.sent_before(p_company, p_send, jsonb_build_array('people', p_on, p_meal, p_customers, p_employees, p_contractors)) then
    return (select result from app.sent where company_id = p_company and id = p_send);
  end if;
  insert into app.headcounts (company_id, served_on, meal, customers, employees, by_id, by_name)
    values (p_company, p_on, p_meal, p_customers, p_employees, a.id, a.name)
    on conflict (company_id, served_on, meal) do nothing returning id into v_id;
  if v_id is null then perform app.fail('meal_exists'); end if;
  perform app.set_contractors(p_company, v_id, p_contractors, false);
  update app.sent set result = v_id where company_id = p_company and id = p_send;
  return v_id;
end $$;

create function public.update_headcount(p_company uuid, p_id uuid, p_on date, p_meal text, p_customers int,
  p_employees int, p_contractors jsonb, p_rev int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a app.actor := app.guard(p_company, 'manager'); v_before jsonb;
begin
  perform app.check_date(p_on);
  perform app.check_meal(p_meal);
  perform app.check_people(p_customers, p_employees, p_contractors);
  perform app.take_turn(p_company);
  perform 1 from app.headcounts where id = p_id and company_id = p_company;
  if not found then perform app.fail('missing'); end if;
  v_before := app.headcount_json(p_id);
  if p_rev <> (v_before ->> 'rev')::int then perform app.fail('changed'); end if;
  begin
    update app.headcounts set rev = rev + 1, served_on = p_on, meal = p_meal, customers = p_customers, employees = p_employees
      where id = p_id;
  exception when unique_violation then perform app.fail('meal_exists');
  end;
  perform app.set_contractors(p_company, p_id, p_contractors, true);
  perform app.record(a, 'people.edit', v_before - 'rev', app.headcount_json(p_id) - 'rev');
end $$;

create function public.delete_headcount(p_company uuid, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a app.actor := app.guard(p_company, 'manager'); v_before jsonb;
begin
  perform app.take_turn(p_company);
  perform 1 from app.headcounts where id = p_id and company_id = p_company;
  if not found then perform app.fail('missing'); end if;
  v_before := app.headcount_json(p_id);
  delete from app.headcounts where id = p_id;
  perform app.record(a, 'people.delete', v_before - 'rev', null);
end $$;

create function public.list_headcounts(p_company uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.guard(p_company, 'customers');
  perform app.check_range(p_from, p_to);
  return (select coalesce(jsonb_agg(app.headcount_json(h.id)
            order by h.served_on desc, array_position(array['dinner', 'lunch', 'breakfast'], h.meal)), '[]')
          from app.headcounts h where h.company_id = p_company and h.served_on between p_from and p_to);
end $$;

create function public.list_contractors(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.guard(p_company, 'customers');
  -- Only names some entry still uses, so a corrected typo stops being offered.
  return (select coalesce(jsonb_agg(c.name order by c.name), '[]') from app.contractors c
    where c.company_id = p_company and exists (select 1 from app.contractor_counts h where h.contractor_id = c.id));
end $$;

-- Overview --------------------------------------------------------------------
create function public.report(p_company uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.guard(p_company, 'reports');
  perform app.check_range(p_from, p_to);
  return (
    with heads as (
      select h.served_on as d, h.meal, h.customers, h.employees,
        coalesce((select sum(k.workers) from app.contractor_counts k where k.headcount_id = h.id), 0)::int as workers
      from app.headcounts h where h.company_id = p_company and h.served_on between p_from and p_to
    ),
    r as (select received_on as d, sum(total_cost) as v from app.receipts
          where company_id = p_company and received_on between p_from and p_to group by 1),
    u as (select used_on as d, sum(cost) as v from app.usages
          where company_id = p_company and used_on between p_from and p_to group by 1),
    p as (select d, sum(customers + employees + workers) as total,
            sum(customers + employees + workers) filter (where meal = 'breakfast') as breakfast,
            sum(customers + employees + workers) filter (where meal = 'lunch') as lunch,
            sum(customers + employees + workers) filter (where meal = 'dinner') as dinner
          from heads group by 1),
    days as (select g::date as d from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g)
    select jsonb_build_object(
      'received', (select coalesce(sum(v), 0) from r),
      'used', (select coalesce(sum(v), 0) from u),
      'customers', (select coalesce(sum(customers), 0) from heads),
      'employees', (select coalesce(sum(employees), 0) from heads),
      'workers', (select coalesce(sum(workers), 0) from heads),
      'stock_value', (select coalesce(round(sum((received_qty - used_qty) * avg_cost), 3), 0)
                      from app.items where company_id = p_company),
      'days', (select jsonb_agg(jsonb_build_object('d', days.d, 'received', coalesce(r.v, 0), 'used', coalesce(u.v, 0),
                 'breakfast', coalesce(p.breakfast, 0), 'lunch', coalesce(p.lunch, 0), 'dinner', coalesce(p.dinner, 0))
                 order by days.d)
               from days left join r using (d) left join u using (d) left join p using (d)),
      'meals', (select coalesce(jsonb_object_agg(m.meal, jsonb_build_object('people', m.people, 'cost', m.cost)), '{}')
                from (select x.meal,
                        coalesce((select sum(customers + employees + workers) from heads where meal = x.meal), 0) as people,
                        coalesce((select sum(cost) from app.usages where company_id = p_company and meal = x.meal
                                  and used_on between p_from and p_to), 0) as cost
                      from unnest(array['breakfast', 'lunch', 'dinner']) x(meal)) m),
      'top_items', (select coalesce(jsonb_agg(to_jsonb(t) order by t.cost desc, t.item), '[]') from (
                 select i.name as item, i.unit, sum(us.qty) as qty, sum(us.cost) as cost
                 from app.usages us join app.items i on i.id = us.item_id
                 where us.company_id = p_company and us.used_on between p_from and p_to
                 group by i.id, i.name, i.unit order by sum(us.cost) desc, i.name limit 8) t),
      'contractors', (select coalesce(jsonb_agg(to_jsonb(t) order by t.workers desc, t.name), '[]') from (
                 select c.name, sum(k.workers) as workers
                 from app.contractor_counts k join app.headcounts h on h.id = k.headcount_id
                 join app.contractors c on c.id = k.contractor_id
                 where h.company_id = p_company and h.served_on between p_from and p_to
                 group by c.id, c.name) t)
    ));
end $$;

create function public.list_history(p_company uuid, p_before uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_before bigint;
begin
  perform app.guard(p_company, 'manager');
  select seq into v_before from app.history where id = p_before and company_id = p_company;
  return (select coalesce(jsonb_agg(to_jsonb(x) - 'company_id' - 'seq' order by x.seq desc), '[]') from (
    select * from app.history where company_id = p_company and (p_before is null or seq < v_before)
    order by seq desc limit 50) x);
end $$;

-- People who use the app --------------------------------------------------------
create function app.member_json(m app.members) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'username', m.username, 'full_name', m.full_name, 'role', m.role,
    'active', m.active, 'last_seen_at', m.last_seen_at, 'perms', jsonb_build_object(
      'received', m.p_received, 'used', m.p_used, 'available', m.p_available, 'customers', m.p_customers,
      'reports', m.p_reports, 'prices', m.sees_prices))
$$;

-- Named roles have fixed permissions; only "custom" reads p_perms.
create function app.role_perms(p_role text, p_perms jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb;
begin
  if p_role = 'chef' then
    return '{"received":0,"used":2,"available":1,"customers":2,"reports":0,"prices":false}';
  elsif p_role = 'storage' then
    return '{"received":2,"used":0,"available":1,"customers":0,"reports":0,"prices":true}';
  elsif p_role is distinct from 'custom' or jsonb_typeof(p_perms) is distinct from 'object' then
    perform app.fail('role');
  end if;
  v := '{"received":0,"used":0,"available":0,"customers":0,"reports":0,"prices":false}'::jsonb || p_perms;
  foreach k in array array['received', 'used', 'available', 'customers', 'reports'] loop
    if v ->> k is null or v ->> k !~ '^[012]$' then perform app.fail('role'); end if;
  end loop;
  if v ->> 'prices' is null or v ->> 'prices' not in ('true', 'false') then perform app.fail('role'); end if;
  -- "Can add" only means something for the three tabs people type into.
  v := v || jsonb_build_object('available', least((v ->> 'available')::int, 1), 'reports', least((v ->> 'reports')::int, 1));
  if (v ->> 'received')::int + (v ->> 'used')::int + (v ->> 'available')::int + (v ->> 'customers')::int
     + (v ->> 'reports')::int = 0 then perform app.fail('role_empty'); end if;
  -- The overview is made of prices, and a person entering costs has to see them.
  if (v ->> 'reports')::int = 1 or (v ->> 'received')::int = 2 then v := v || '{"prices":true}'; end if;
  return v;
end $$;

create function app.check_seats(p_company uuid) returns void
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from app.members where company_id = p_company and active and role <> 'manager') > 10 then
    perform app.fail('seats');
  end if;
end $$;

create function public.list_members(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.guard(p_company, 'manager');
  return (select coalesce(jsonb_agg(app.member_json(m) order by m.role <> 'manager', not m.active, m.created_at), '[]')
          from app.members m where m.company_id = p_company);
end $$;

create function public.update_member(p_company uuid, p_id uuid, p_full_name text, p_role text, p_perms jsonb,
  p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  a app.actor := app.guard(p_company, 'manager');
  v_name text := app.text_or_fail(p_full_name, 60, 'full_name');
  m app.members;
  n app.members;
  v jsonb;
begin
  perform 1 from app.companies where id = p_company for update;
  select * into m from app.members where id = p_id and company_id = p_company for update;
  if m.id is null then perform app.fail('missing'); end if;
  if m.role = 'manager' then
    -- The manager's own access cannot be reduced, only the name changed.
    update app.members set full_name = v_name where id = p_id returning * into n;
  else
    v := app.role_perms(p_role, p_perms);
    update app.members set full_name = v_name, role = p_role, active = coalesce(p_active, true),
      p_received = (v ->> 'received')::int, p_used = (v ->> 'used')::int, p_available = (v ->> 'available')::int,
      p_customers = (v ->> 'customers')::int, p_reports = (v ->> 'reports')::int, sees_prices = (v ->> 'prices')::boolean
      where id = p_id returning * into n;
    perform app.check_seats(p_company);
    -- Access taken away ends every session, so giving it back later means signing in again.
    if not n.active then delete from auth.sessions where user_id = p_id; end if;
  end if;
  perform app.record(a, 'member.edit', app.member_json(m) - 'last_seen_at' - 'id', app.member_json(n) - 'last_seen_at' - 'id');
end $$;

create function public.update_company(p_company uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare a app.actor := app.guard(p_company, 'manager'); c app.companies;
begin
  select * into c from app.companies where id = p_company for update;
  update app.companies set name = app.text_or_fail(p_name, 80, 'company_name') where id = p_company;
  perform app.record(a, 'company.edit', jsonb_build_object('name', c.name), jsonb_build_object('name', p_name));
end $$;

-- Checks run as the caller before the account function touches the sign-in service.
create function public.can_add_member(p_company uuid, p_username text, p_full_name text, p_role text, p_perms jsonb)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.guard(p_company, 'manager');
  perform app.text_or_fail(p_full_name, 60, 'full_name');
  perform app.role_perms(p_role, p_perms);
  if p_username is null or p_username !~ '^[a-z0-9][a-z0-9._-]{2,29}$' then perform app.fail('username'); end if;
  if exists (select 1 from app.members where company_id = p_company and username = p_username) then
    perform app.fail('username_taken');
  end if;
  if (select count(*) from app.members where company_id = p_company and active and role <> 'manager') >= 10 then
    perform app.fail('seats');
  end if;
end $$;

create function public.can_set_password(p_company uuid, p_member uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.guard(p_company, 'manager');
  if not exists (select 1 from app.members where id = p_member and company_id = p_company) then perform app.fail('missing'); end if;
end $$;

-- The signed-in person ----------------------------------------------------------
create function app.config_json() returns jsonb
language sql stable set search_path = '' as $$
  select to_jsonb(c) - 'id' from app.config c
$$;

create function public.public_config() returns jsonb
language sql stable security definer set search_path = '' as $$ select app.config_json() $$;

create function public.me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m app.members; c app.companies;
begin
  if app.uid() is null then perform app.fail('signin'); end if;
  if exists (select 1 from app.platform_admins where id = app.uid()) then
    return jsonb_build_object('kind', 'admin', 'verified', app.is_admin(), 'config', app.config_json(),
      'unread', case when app.is_admin() then
        (select count(*) from app.help_messages where not from_support and read_at is null) else 0 end);
  end if;
  update app.members set last_seen_at = now() where id = app.uid() and active returning * into m;
  if m.id is null then return jsonb_build_object('kind', 'none'); end if;
  select * into c from app.companies where id = m.company_id;
  return jsonb_build_object('kind', 'member', 'member', app.member_json(m), 'config', app.config_json(),
    'company', jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name,
      'expires_at', c.expires_at,
      'status', case when c.locked then 'locked' when c.expires_at <= now() then 'expired' else 'active' end),
    'unread', (select count(*) from app.help_messages where member_id = m.id and from_support and read_at is null));
end $$;

-- Help messages keep working for an expired or locked company, so people can ask to renew.
create function public.help_list() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m app.members;
begin
  select * into m from app.members where id = app.uid() and active;
  if m.id is null then perform app.fail('signin'); end if;
  update app.help_messages set read_at = now() where member_id = m.id and from_support and read_at is null;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'from_support', x.from_support, 'body', x.body,
            'at', x.created_at) order by x.seq), '[]')
          from (select * from app.help_messages where member_id = m.id order by seq desc limit 200) x);
end $$;

create function public.help_send(p_body text, p_send uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members; v text := btrim(coalesce(p_body, ''));
begin
  select * into m from app.members where id = app.uid() and active;
  if m.id is null then perform app.fail('signin'); end if;
  if v = '' or char_length(v) > 2000 then perform app.fail('message'); end if;
  perform app.take_turn(m.company_id);
  if app.sent_before(m.company_id, p_send, jsonb_build_array('help', m.id, v)) then return; end if;
  if (select count(*) from app.help_messages where member_id = m.id and not from_support
      and created_at > now() - interval '10 minutes') >= 20 then perform app.fail('slow_down'); end if;
  insert into app.help_messages (company_id, member_id, from_support, body) values (m.company_id, m.id, false, v);
end $$;

-- Codes -------------------------------------------------------------------------
create function app.clean_code(t text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(upper(translate(coalesce(t, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789')), '[^A-Z0-9]', '', 'g')
$$;

-- Returns the code row locked, or fails saying why it cannot be used.
create function app.usable_code(p_code text) returns app.license_codes
language plpgsql set search_path = '' as $$
declare k app.license_codes;
begin
  select * into k from app.license_codes where code = app.clean_code(p_code) for update;
  if k.id is null or k.revoked_at is not null then perform app.fail('code'); end if;
  if k.redeemed_at is not null then perform app.fail('code_used'); end if;
  if k.redeem_by <= now() then perform app.fail('code_expired'); end if;
  return k;
end $$;

create function public.renew_with_code(p_code text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare m app.members; c app.companies; k app.license_codes;
begin
  perform app.check_build();
  select * into m from app.members where id = app.uid() and active and role = 'manager';
  if m.id is null then perform app.fail('forbidden'); end if;
  select * into c from app.companies where id = m.company_id for update;
  if c.locked then perform app.fail('locked'); end if;
  -- The reply to the first try was lost and the same company sends the code again: it is done already.
  if exists (select 1 from app.license_codes where code = app.clean_code(p_code) and company_id = c.id
      and redeemed_at > now() - interval '1 hour') then return c.expires_at; end if;
  k := app.usable_code(p_code);
  update app.companies set expires_at = greatest(expires_at, now()) + make_interval(days => k.days)
    where id = c.id returning * into c;
  update app.license_codes set redeemed_at = now(), company_id = c.id where id = k.id;
  insert into app.history (company_id, by_name, by_support, action, after)
    values (c.id, m.full_name, false, 'licence.renew', jsonb_build_object('days', k.days, 'expires_at', c.expires_at));
  return c.expires_at;
end $$;

-- Only the account function (service role) can call the svc_ functions ------------
create function public.svc_check_code(p_code text) returns integer
language plpgsql security definer set search_path = '' as $$
declare k app.license_codes;
begin
  perform app.check_build();
  k := app.usable_code(p_code);
  return k.days;
end $$;

create function public.svc_check_company(p_slug text, p_name text, p_username text, p_full_name text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.text_or_fail(p_name, 80, 'company_name');
  perform app.text_or_fail(p_full_name, 60, 'full_name');
  if p_slug is null or p_slug !~ '^[a-z0-9][a-z0-9-]{2,29}$' then perform app.fail('slug'); end if;
  if p_username is null or p_username !~ '^[a-z0-9][a-z0-9._-]{2,29}$' then perform app.fail('username'); end if;
  if exists (select 1 from app.companies where slug = p_slug) then perform app.fail('slug_taken'); end if;
end $$;

create function public.svc_redeem(p_code text, p_user uuid, p_slug text, p_name text, p_username text,
  p_full_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare k app.license_codes; c app.companies;
begin
  perform public.svc_check_company(p_slug, p_name, p_username, p_full_name);
  k := app.usable_code(p_code);
  begin
    insert into app.companies (slug, name, expires_at)
      values (p_slug, app.text_or_fail(p_name, 80, 'company_name'), now() + make_interval(days => k.days))
      returning * into c;
  exception when unique_violation then perform app.fail('slug_taken');
  end;
  insert into app.members (id, company_id, username, full_name, role)
    values (p_user, c.id, p_username, app.text_or_fail(p_full_name, 60, 'full_name'), 'manager');
  update app.license_codes set redeemed_at = now(), company_id = c.id where id = k.id;
  insert into app.history (company_id, by_name, by_support, action, after)
    values (c.id, p_full_name, false, 'licence.start', jsonb_build_object('days', k.days, 'expires_at', c.expires_at));
  return c.id;
end $$;

create function public.svc_add_member(p_actor uuid, p_company uuid, p_user uuid, p_username text, p_full_name text,
  p_role text, p_perms jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v jsonb := app.role_perms(p_role, p_perms); n app.members; a app.actor;
begin
  perform 1 from app.companies where id = p_company for update;
  begin
    insert into app.members (id, company_id, username, full_name, role, p_received, p_used, p_available, p_customers, p_reports, sees_prices)
      values (p_user, p_company, p_username, app.text_or_fail(p_full_name, 60, 'full_name'), p_role,
        (v ->> 'received')::int, (v ->> 'used')::int, (v ->> 'available')::int, (v ->> 'customers')::int,
        (v ->> 'reports')::int, (v ->> 'prices')::boolean)
      returning * into n;
  exception when unique_violation then perform app.fail('username_taken');
  end;
  perform app.check_seats(p_company);
  a.company_id := p_company;
  select coalesce((select full_name from app.members where id = p_actor),
                  (select name from app.platform_admins where id = p_actor)),
         case when exists (select 1 from app.platform_admins where id = p_actor) then 'support' else 'manager' end
    into a.name, a.kind;
  perform app.record(a, 'member.add', null, app.member_json(n) - 'last_seen_at' - 'id');
end $$;

create function public.svc_slug(p_company uuid) returns text
language sql stable security definer set search_path = '' as $$
  select slug from app.companies where id = p_company
$$;

-- Notes the reset and signs the person out everywhere.
create function public.svc_password_changed(p_actor uuid, p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m app.members; a app.actor;
begin
  select * into m from app.members where id = p_member;
  delete from auth.sessions where user_id = p_member;
  a.company_id := m.company_id;
  select coalesce((select full_name from app.members where id = p_actor),
                  (select name from app.platform_admins where id = p_actor)),
         case when exists (select 1 from app.platform_admins where id = p_actor) then 'support' else 'manager' end
    into a.name, a.kind;
  perform app.record(a, 'member.password', null, jsonb_build_object('username', m.username, 'full_name', m.full_name));
end $$;

-- Owner's panel -------------------------------------------------------------------
create function public.admin_companies() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name,
      'expires_at', c.expires_at, 'locked', c.locked, 'note', c.admin_note, 'created_at', c.created_at,
      'status', case when c.locked then 'locked' when c.expires_at <= now() then 'expired' else 'active' end,
      'users', (select count(*) from app.members m where m.company_id = c.id and m.active),
      'manager', (select m.full_name from app.members m where m.company_id = c.id and m.role = 'manager'),
      'last_seen_at', (select max(m.last_seen_at) from app.members m where m.company_id = c.id),
      'unread', (select count(*) from app.help_messages h where h.company_id = c.id and not h.from_support and h.read_at is null))
      order by c.created_at desc), '[]') from app.companies c);
end $$;

create function public.admin_update_company(p_company uuid, p_add_days int, p_locked boolean, p_note text,
  p_send uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c app.companies; n app.companies; v_admin text;
begin
  perform app.require_admin();
  if p_add_days is null or p_add_days not between -3650 and 3650 then perform app.fail('days'); end if;
  select name into v_admin from app.platform_admins where id = app.uid();
  perform app.take_turn(p_company);
  select * into c from app.companies where id = p_company for update;
  if c.id is null then perform app.fail('missing'); end if;
  if app.sent_before(p_company, p_send, jsonb_build_array('company', p_add_days, p_locked, p_note)) then return; end if;
  update app.companies set locked = coalesce(p_locked, locked), admin_note = left(coalesce(p_note, admin_note), 1000),
    expires_at = case when p_add_days > 0 then greatest(expires_at, now()) else expires_at end + make_interval(days => p_add_days)
    where id = p_company returning * into n;
  if p_add_days <> 0 then
    insert into app.history (company_id, by_name, by_support, action, after) values (p_company, v_admin, true,
      case when p_add_days > 0 then 'licence.renew' else 'licence.shorten' end, jsonb_build_object('days', p_add_days, 'expires_at', n.expires_at));
  end if;
  if n.locked <> c.locked then
    insert into app.history (company_id, by_name, by_support, action) values (p_company, v_admin, true,
      case when n.locked then 'licence.lock' else 'licence.unlock' end);
  end if;
end $$;

create function app.code_json(k app.license_codes) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', k.id, 'code', regexp_replace(k.code, '(.{4})(?=.)', '\1-', 'g'), 'days', k.days,
    'redeem_by', k.redeem_by, 'note', k.note, 'created_at', k.created_at, 'redeemed_at', k.redeemed_at,
    'company', (select name from app.companies where id = k.company_id),
    'status', case when k.redeemed_at is not null then 'used' when k.revoked_at is not null then 'cancelled'
      when k.redeem_by <= now() then 'expired' else 'ready' end)
$$;

create function public.admin_codes() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(app.code_json(k) order by k.created_at desc, k.id), '[]') from app.license_codes k);
end $$;

create function public.admin_create_codes(p_count int, p_days int, p_redeem_by timestamptz, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  chars constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; -- 32 letters, no 0/O or 1/I
  b bytea;
  v text;
  k app.license_codes;
  made jsonb := '[]';
begin
  perform app.require_admin();
  if p_count is null or p_count not between 1 and 100 then perform app.fail('count'); end if;
  if p_days is null or p_days not between 1 and 3650 then perform app.fail('days'); end if;
  if p_redeem_by is null or p_redeem_by <= now() or p_redeem_by > now() + interval '10 years' then perform app.fail('redeem_by'); end if;
  if char_length(coalesce(p_note, '')) > 200 then perform app.fail('note'); end if;
  for n in 1..p_count loop
    b := extensions.gen_random_bytes(16);
    select string_agg(substr(chars, get_byte(b, i) % 32 + 1, 1), '' order by i) into v from generate_series(0, 15) i;
    insert into app.license_codes (code, days, redeem_by, note) values (v, p_days, p_redeem_by, btrim(coalesce(p_note, '')))
      returning * into k;
    made := made || app.code_json(k);
  end loop;
  return made;
end $$;

create function public.admin_cancel_code(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  update app.license_codes set revoked_at = now() where id = p_id and redeemed_at is null and revoked_at is null;
  if not found then perform app.fail('missing'); end if;
end $$;

create function public.admin_threads() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return (select coalesce(jsonb_agg(to_jsonb(t) order by t.unread > 0 desc, t.last_at desc), '[]') from (
    select m.id as member_id, m.full_name, m.role, c.id as company_id, c.name as company,
      max(h.created_at) as last_at, count(*) filter (where not h.from_support and h.read_at is null) as unread,
      (array_agg(h.body order by h.seq desc))[1] as last_body
    from app.help_messages h join app.members m on m.id = h.member_id join app.companies c on c.id = m.company_id
    group by m.id, c.id) t);
end $$;

create function public.admin_thread(p_member uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  update app.help_messages set read_at = now() where member_id = p_member and not from_support and read_at is null;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'from_support', x.from_support, 'body', x.body,
            'at', x.created_at) order by x.seq), '[]')
          from (select * from app.help_messages where member_id = p_member order by seq desc limit 200) x);
end $$;

create function public.admin_reply(p_member uuid, p_body text, p_send uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := btrim(coalesce(p_body, '')); v_company uuid;
begin
  perform app.require_admin();
  if v = '' or char_length(v) > 2000 then perform app.fail('message'); end if;
  select company_id into v_company from app.members where id = p_member;
  if v_company is null then perform app.fail('missing'); end if;
  perform app.take_turn(v_company);
  if app.sent_before(v_company, p_send, jsonb_build_array('reply', p_member, v)) then return; end if;
  insert into app.help_messages (company_id, member_id, from_support, body) values (v_company, p_member, true, v);
end $$;

create function public.admin_save_config(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  if coalesce(p ->> 'whatsapp', '') !~ '^[0-9]{0,15}$' or coalesce(p ->> 'phone', '') !~ '^[0-9+ ()-]{0,25}$' then perform app.fail('phone'); end if;
  if coalesce(p ->> 'email', '') !~ '^([^@\s]+@[^@\s]+\.[^@\s]+)?$' or char_length(p ->> 'email') > 120 then perform app.fail('email'); end if;
  if char_length(coalesce(p ->> 'notice', '')) > 300 then perform app.fail('note'); end if;
  if coalesce(p ->> 'site', '') !~ '^(https://[^\s/]+\.[^\s]{2,200})?$' then perform app.fail('site'); end if;
  if coalesce(p ->> 'price_month', '') !~ '^[0-9]{1,6}(\.[0-9]{1,2})?$' or coalesce(p ->> 'price_year', '') !~ '^[0-9]{1,6}(\.[0-9]{1,2})?$' then perform app.fail('cost'); end if;
  update app.config set whatsapp = coalesce(p ->> 'whatsapp', ''), phone = coalesce(p ->> 'phone', ''),
    email = coalesce(p ->> 'email', ''), notice = btrim(coalesce(p ->> 'notice', '')), site = coalesce(p ->> 'site', ''),
    price_month = (p ->> 'price_month')::numeric, price_year = (p ->> 'price_year')::numeric
    where id; -- the data API refuses updates without a condition
end $$;

-- Who may call what ---------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('app', 'public') and p.prokind = 'f'
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.nspname = 'public' then
      if f.proname like 'svc\_%' then execute format('grant execute on function %s to service_role', f.sig);
      elsif f.proname = 'public_config' then execute format('grant execute on function %s to anon, authenticated, service_role', f.sig);
      else execute format('grant execute on function %s to authenticated', f.sig);
      end if;
    end if;
  end loop;
end $$;
-- Functions added later start with no access until granted. PostgreSQL lets everyone run a new function
-- by default, and only the first line, which names no schema, can take that away.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated, service_role;
