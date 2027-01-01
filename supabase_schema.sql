-- ============================================================================
-- منظومة ورشة الألمنيوم والمطابخ — Supabase Auth + RBAC + Realtime Presence
-- انسخ هذا الكود بالكامل والصقه في Supabase SQL Editor ثم اضغط Run
-- ============================================================================
-- يحدّث/ينشئ الجداول بأمان دون حذف البيانات الموجودة:
--   1) public.workshop_configs     (إعدادات الورشة لكل مستخدم)
--   2) public.workshop_projects    (المشاريع وطلبات البلور لكل مستخدم)
--   3) public.user_access_control  (الصلاحيات، الحالة is_active، أونلاين، last_seen، token_version)
-- كما يعيّن البريد الوحيد shadi999.986@gmail.com كمدير رئيسي عبر دالة public.is_admin()
-- ويفعّل Supabase Realtime على جدول public.user_access_control للطرد الفوري.
-- ============================================================================

-- 1. جدول إعدادات الورشة لكل مستخدم
create table if not exists public.workshop_configs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. جدول المشاريع لكل مستخدم (يشمل القطع، البلور، المطبخ، الأكورديون، الدفعات)
create table if not exists public.workshop_projects (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  customer_name text default '',
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  primary key (user_id, id)
);

create index if not exists idx_workshop_projects_user_updated
  on public.workshop_projects (user_id, updated_at desc);

-- 3. جدول التحكم بالوصول والمراقبة الحية (user_access_control)
create table if not exists public.user_access_control (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role text not null default 'user' check (role in ('admin', 'user')),
  is_active boolean not null default true,
  is_online boolean not null default false,
  last_seen timestamptz,
  token_version integer not null default 1,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ترقية آمنة في حال كان جدول user_access_control موجوداً مسبقاً بنسخة أقدم
alter table public.user_access_control add column if not exists full_name text not null default '';
alter table public.user_access_control add column if not exists role text not null default 'user';
alter table public.user_access_control add column if not exists is_active boolean not null default true;
alter table public.user_access_control add column if not exists is_online boolean not null default false;
alter table public.user_access_control add column if not exists last_seen timestamptz;
alter table public.user_access_control add column if not exists token_version integer not null default 1;
alter table public.user_access_control add column if not exists last_sign_in_at timestamptz;
alter table public.user_access_control add column if not exists created_at timestamptz not null default now();
alter table public.user_access_control add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_uac_role_active on public.user_access_control (role, is_active);
create index if not exists idx_uac_last_seen on public.user_access_control (last_seen desc);

-- 4. دالة المدير الرئيسي الوحيد: public.is_admin()
-- تعتمد حصراً على البريد shadi999.986@gmail.com كمرجع ثابت غير قابل للتجاوز
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (
    auth.uid() is not null
    and lower(coalesce(auth.jwt()->>'email', '')) = 'shadi999.986@gmail.com'
    and coalesce(
      (select u.is_active from public.user_access_control u where u.user_id = auth.uid()),
      true
    )
  );
$$;

-- إبقاء اسم is_active_admin متوافقاً كغلاف لـ public.is_admin()
create or replace function public.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin();
$$;

-- 5. دالة التحقق من أن المستخدم الحالي نشط (غير موقوف/مطرود)
create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select u.is_active from public.user_access_control u where u.user_id = auth.uid()),
    true
  );
$$;

-- 6. حماية حساب المدير الوحيد shadi999.986@gmail.com من الحذف أو الإيقاف أو تنزيل الرتبة
create or replace function public.protect_primary_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if lower(old.email) = 'shadi999.986@gmail.com' then
      raise exception 'Cannot delete primary admin account';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if lower(old.email) = 'shadi999.986@gmail.com' then
      if new.role <> 'admin' then
        raise exception 'Cannot demote primary admin account';
      end if;
      if new.is_active = false then
        raise exception 'Cannot suspend primary admin account';
      end if;
    end if;
    new.updated_at := now();
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_primary_admin on public.user_access_control;
create trigger trg_protect_primary_admin
  before update or delete on public.user_access_control
  for each row execute function public.protect_primary_admin();

-- 7. إنشاء سجل user_access_control تلقائياً عند تسجيل أي مستخدم جديد
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  derived_name text;
  assigned_role text;
begin
  derived_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'workshop_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    split_part(coalesce(new.email, ''), '@', 1)
  );

  if lower(coalesce(new.email, '')) = 'shadi999.986@gmail.com' then
    assigned_role := 'admin';
  else
    assigned_role := 'user';
  end if;

  insert into public.user_access_control (
    user_id, email, full_name, role, is_active, is_online, last_seen, token_version, last_sign_in_at
  )
  values (
    new.id, lower(coalesce(new.email, '')), derived_name, assigned_role, true, false, null, 1, new.last_sign_in_at
  )
  on conflict (user_id) do update
    set email = excluded.email,
        full_name = case when public.user_access_control.full_name = '' then excluded.full_name else public.user_access_control.full_name end,
        role = case when lower(excluded.email) = 'shadi999.986@gmail.com' then 'admin' else 'user' end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 8. مزامنة المستخدمين الحاليين من auth.users (ومن user_profiles إن وُجد سابقاً)
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'user_profiles'
  ) then
    insert into public.user_access_control (
      user_id, email, full_name, role, is_active, is_online, last_seen, token_version, last_sign_in_at, created_at, updated_at
    )
    select
      p.user_id,
      lower(p.email),
      coalesce(p.full_name, ''),
      case when lower(p.email) = 'shadi999.986@gmail.com' then 'admin' else 'user' end,
      coalesce(p.is_active, true),
      false,
      p.last_sign_in_at,
      coalesce(p.token_version, 1),
      p.last_sign_in_at,
      coalesce(p.created_at, now()),
      coalesce(p.updated_at, now())
    from public.user_profiles p
    on conflict (user_id) do nothing;
  end if;
end $$;

insert into public.user_access_control (
  user_id, email, full_name, role, is_active, is_online, last_seen, token_version, last_sign_in_at
)
select
  u.id,
  lower(coalesce(u.email, '')),
  coalesce(
    nullif(trim(u.raw_user_meta_data->>'workshop_name'), ''),
    nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
    split_part(coalesce(u.email, ''), '@', 1)
  ),
  case when lower(coalesce(u.email, '')) = 'shadi999.986@gmail.com' then 'admin' else 'user' end,
  true,
  false,
  u.last_sign_in_at,
  1,
  u.last_sign_in_at
from auth.users u
on conflict (user_id) do update
  set email = excluded.email,
      role = case when lower(excluded.email) = 'shadi999.986@gmail.com' then 'admin' else 'user' end,
      last_sign_in_at = coalesce(excluded.last_sign_in_at, public.user_access_control.last_sign_in_at);

-- 9. تفعيل الحماية الصارمة (RLS) على جميع الجداول
alter table public.workshop_configs enable row level security;
alter table public.workshop_projects enable row level security;
alter table public.user_access_control enable row level security;

drop policy if exists "Allow anon workspace configs access" on public.workshop_configs;
drop policy if exists "Allow anon workspace projects access" on public.workshop_projects;

-- سياسات الإعدادات (للمستخدم النشط وبياناته حصراً)
drop policy if exists "Users can select own workshop config" on public.workshop_configs;
create policy "Users can select own workshop config"
  on public.workshop_configs for select to authenticated
  using (auth.uid() = user_id and public.is_active_user());

drop policy if exists "Users can insert own workshop config" on public.workshop_configs;
create policy "Users can insert own workshop config"
  on public.workshop_configs for insert to authenticated
  with check (auth.uid() = user_id and public.is_active_user());

drop policy if exists "Users can update own workshop config" on public.workshop_configs;
create policy "Users can update own workshop config"
  on public.workshop_configs for update to authenticated
  using (auth.uid() = user_id and public.is_active_user())
  with check (auth.uid() = user_id and public.is_active_user());

drop policy if exists "Users can delete own workshop config" on public.workshop_configs;
create policy "Users can delete own workshop config"
  on public.workshop_configs for delete to authenticated
  using (auth.uid() = user_id and public.is_active_user());

-- سياسات المشاريع (للمستخدم النشط ومشاريعه حصراً)
drop policy if exists "Users can select own workshop projects" on public.workshop_projects;
create policy "Users can select own workshop projects"
  on public.workshop_projects for select to authenticated
  using (auth.uid() = user_id and public.is_active_user());

drop policy if exists "Users can insert own workshop projects" on public.workshop_projects;
create policy "Users can insert own workshop projects"
  on public.workshop_projects for insert to authenticated
  with check (auth.uid() = user_id and public.is_active_user());

drop policy if exists "Users can update own workshop projects" on public.workshop_projects;
create policy "Users can update own workshop projects"
  on public.workshop_projects for update to authenticated
  using (auth.uid() = user_id and public.is_active_user())
  with check (auth.uid() = user_id and public.is_active_user());

drop policy if exists "Users can delete own workshop projects" on public.workshop_projects;
create policy "Users can delete own workshop projects"
  on public.workshop_projects for delete to authenticated
  using (auth.uid() = user_id and public.is_active_user());

-- سياسات user_access_control:
-- لا يستطيع أي مستخدم عادي رؤية قائمة المستخدمين أو تعديل is_active أو role أبداً
drop policy if exists "Users read own access control row" on public.user_access_control;
create policy "Users read own access control row"
  on public.user_access_control for select to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Only admin updates access control directly" on public.user_access_control;
create policy "Only admin updates access control directly"
  on public.user_access_control for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 10. دوال RPC المحمية
-- (أ) قراءة/تحديث ملف المستخدم الحالي وتحديث last_seen
create or replace function public.get_my_profile()
returns table (
  user_id uuid,
  email text,
  full_name text,
  role text,
  is_active boolean,
  is_online boolean,
  last_seen timestamptz,
  token_version integer,
  last_sign_in_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  auth_email text;
  auth_name text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select lower(coalesce(u.email, '')),
         coalesce(
           nullif(trim(u.raw_user_meta_data->>'workshop_name'), ''),
           nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
           split_part(coalesce(u.email, ''), '@', 1)
         )
    into auth_email, auth_name
  from auth.users u
  where u.id = auth.uid();

  insert into public.user_access_control (
    user_id, email, full_name, role, is_active, is_online, last_seen, token_version, last_sign_in_at
  )
  values (
    auth.uid(),
    coalesce(auth_email, ''),
    coalesce(auth_name, ''),
    case when auth_email = 'shadi999.986@gmail.com' then 'admin' else 'user' end,
    true,
    true,
    now(),
    1,
    now()
  )
  on conflict (user_id) do update
    set role = case when lower(public.user_access_control.email) = 'shadi999.986@gmail.com' then 'admin' else 'user' end,
        is_online = case when public.user_access_control.is_active then true else false end,
        last_seen = now(),
        last_sign_in_at = now();

  return query
  select u.user_id, u.email, u.full_name, u.role, u.is_active, u.is_online, u.last_seen,
         u.token_version, u.last_sign_in_at, u.created_at, u.updated_at
  from public.user_access_control u
  where u.user_id = auth.uid();
end;
$$;

-- (ب) نبض الحضور كل 30 ثانية: يسمح للمستخدم بتحديث last_seen و is_online فقط (لا يمكنه لمس is_active)
create or replace function public.heartbeat_user_presence(
  p_is_online boolean default true
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  active_state boolean;
begin
  if auth.uid() is null then
    return false;
  end if;

  update public.user_access_control
     set is_online = case when is_active then coalesce(p_is_online, false) else false end,
         last_seen = now(),
         updated_at = now()
   where user_id = auth.uid()
   returning is_active into active_state;

  return coalesce(active_state, true);
end;
$$;

-- (ج) جلب جميع المستخدمين (للمدير shadi999.986@gmail.com فقط)
create or replace function public.admin_list_users()
returns table (
  user_id uuid,
  email text,
  full_name text,
  role text,
  is_active boolean,
  is_online boolean,
  last_seen timestamptz,
  token_version integer,
  last_sign_in_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  return query
  select u.user_id, u.email, u.full_name, u.role, u.is_active, u.is_online, u.last_seen,
         u.token_version, u.last_sign_in_at, u.created_at, u.updated_at
  from public.user_access_control u
  order by (lower(u.email) = 'shadi999.986@gmail.com') desc,
           u.is_online desc,
           u.last_seen desc nulls last,
           u.created_at asc;
end;
$$;

-- (د) تعديل اسم المستخدم (وليس منحه صلاحية مدير رئيسي بدلاً من shadi999.986@gmail.com)
create or replace function public.admin_update_user_profile(
  p_target_user_id uuid,
  p_full_name text,
  p_role text default 'user'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_email text;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  select lower(email) into target_email
  from public.user_access_control
  where user_id = p_target_user_id;

  if target_email is null then
    raise exception 'User profile not found';
  end if;

  update public.user_access_control
     set full_name = trim(coalesce(p_full_name, '')),
         role = case when target_email = 'shadi999.986@gmail.com' then 'admin' else 'user' end,
         updated_at = now()
   where user_id = p_target_user_id;
end;
$$;

-- (هـ) إيقاف وطرد المستخدم أو إعادة تفعيله (Kick / Ban)
create or replace function public.admin_set_user_active(
  p_target_user_id uuid,
  p_is_active boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;
  if p_target_user_id = auth.uid() and p_is_active = false then
    raise exception 'Cannot suspend your own active admin account';
  end if;

  update public.user_access_control
     set is_active = p_is_active,
         is_online = case when p_is_active = false then false else is_online end,
         token_version = case when p_is_active = false then token_version + 1 else token_version end,
         updated_at = now()
   where user_id = p_target_user_id;

  if not found then
    raise exception 'User profile not found';
  end if;
end;
$$;

-- (و) تسجيل خروج إجباري ورفع token_version
create or replace function public.admin_revoke_user_sessions(
  p_target_user_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  next_ver integer;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  update public.user_access_control
     set token_version = token_version + 1,
         is_online = false,
         updated_at = now()
   where user_id = p_target_user_id
   returning token_version into next_ver;

  if next_ver is null then
    raise exception 'User profile not found';
  end if;

  return next_ver;
end;
$$;

-- (ز) مزامنة ملف مستخدم جديد أضافه المدير
create or replace function public.admin_sync_new_user_profile(
  p_target_user_id uuid,
  p_email text,
  p_full_name text,
  p_role text default 'user'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  safe_email text;
  safe_role text;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  safe_email := lower(trim(coalesce(p_email, '')));
  safe_role := case when safe_email = 'shadi999.986@gmail.com' then 'admin' else 'user' end;

  insert into public.user_access_control (
    user_id, email, full_name, role, is_active, is_online, token_version
  )
  values (
    p_target_user_id, safe_email, trim(coalesce(p_full_name, '')), safe_role, true, false, 1
  )
  on conflict (user_id) do update
    set full_name = excluded.full_name,
        role = case when lower(public.user_access_control.email) = 'shadi999.986@gmail.com' then 'admin' else 'user' end,
        updated_at = now();
end;
$$;

-- 11. صلاحيات التنفيذ (Authenticated فقط مع فحص is_admin داخل الدوال الإدارية)
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

revoke all on function public.is_active_admin() from public;
grant execute on function public.is_active_admin() to authenticated;

revoke all on function public.get_my_profile() from public;
grant execute on function public.get_my_profile() to authenticated;

revoke all on function public.heartbeat_user_presence(boolean) from public;
grant execute on function public.heartbeat_user_presence(boolean) to authenticated;

revoke all on function public.admin_list_users() from public;
grant execute on function public.admin_list_users() to authenticated;

revoke all on function public.admin_update_user_profile(uuid, text, text) from public;
grant execute on function public.admin_update_user_profile(uuid, text, text) to authenticated;

revoke all on function public.admin_set_user_active(uuid, boolean) from public;
grant execute on function public.admin_set_user_active(uuid, boolean) to authenticated;

revoke all on function public.admin_revoke_user_sessions(uuid) from public;
grant execute on function public.admin_revoke_user_sessions(uuid) to authenticated;

revoke all on function public.admin_sync_new_user_profile(uuid, text, text, text) from public;
grant execute on function public.admin_sync_new_user_profile(uuid, text, text, text) to authenticated;

-- 12. تفعيل Supabase Realtime على جدول user_access_control للبث الفوري والطرد اللحظي
alter table public.user_access_control replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.user_access_control;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- 13. جدول مخزون فضلات الألمنيوم (aluminum_offcuts) مع عزل البيانات RLS والصلاحيات
create table if not exists public.aluminum_offcuts (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  profile_key text not null,
  aluminum_type text not null default '',
  color_id text not null default '',
  color_name text not null default '',
  length_cm numeric(10, 2) not null check (length_cm > 0),
  qty integer not null default 1 check (qty >= 1),
  note text not null default '',
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  primary key (user_id, id)
);

-- ترقية غير هدامة للجداول المنشأة مسبقاً
alter table public.aluminum_offcuts
  add column if not exists aluminum_type text not null default '';

alter table public.aluminum_offcuts
  add column if not exists color_name text not null default '';

create index if not exists idx_aluminum_offcuts_user_profile_len
  on public.aluminum_offcuts (user_id, profile_key, length_cm asc);

create index if not exists idx_aluminum_offcuts_user_type_color_profile_len
  on public.aluminum_offcuts (user_id, aluminum_type, color_id, profile_key, length_cm asc);

create index if not exists idx_aluminum_offcuts_user_updated
  on public.aluminum_offcuts (user_id, updated_at desc);

alter table public.aluminum_offcuts enable row level security;

drop policy if exists "Users select own aluminum offcuts" on public.aluminum_offcuts;
create policy "Users select own aluminum offcuts"
  on public.aluminum_offcuts for select to authenticated
  using ((auth.uid() = user_id and public.is_active_user()) or public.is_admin());

drop policy if exists "Users insert own aluminum offcuts" on public.aluminum_offcuts;
create policy "Users insert own aluminum offcuts"
  on public.aluminum_offcuts for insert to authenticated
  with check ((auth.uid() = user_id and public.is_active_user()) or public.is_admin());

drop policy if exists "Users update own aluminum offcuts" on public.aluminum_offcuts;
create policy "Users update own aluminum offcuts"
  on public.aluminum_offcuts for update to authenticated
  using ((auth.uid() = user_id and public.is_active_user()) or public.is_admin())
  with check ((auth.uid() = user_id and public.is_active_user()) or public.is_admin());

drop policy if exists "Users delete own aluminum offcuts" on public.aluminum_offcuts;
create policy "Users delete own aluminum offcuts"
  on public.aluminum_offcuts for delete to authenticated
  using ((auth.uid() = user_id and public.is_active_user()) or public.is_admin());

revoke all on table public.aluminum_offcuts from public;
revoke all on table public.aluminum_offcuts from anon;
grant select, insert, update, delete on table public.aluminum_offcuts to authenticated;

