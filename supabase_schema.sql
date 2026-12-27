-- ============================================================================
-- منظومة ورشة الألمنيوم والمطابخ — Supabase Auth + Strict RLS Schema
-- انسخ هذا الكود بالكامل والصقه في Supabase SQL Editor ثم اضغط Run
-- ============================================================================
-- ملاحظة للترقية من نسخة قديمة (تستخدم workspace_key):
-- إذا كنت أنشأت الجداول سابقاً بدون عمود user_id، احذف الجدولين القديمين أولاً
-- (drop table if exists public.workshop_projects; drop table if exists public.workshop_configs;)
-- ثم شغّل هذا السكربت بالكامل.

-- 1. جدول إعدادات الورشة لكل مستخدم (معادلات الخصم، الإكسسوارات، الأوزان، بيانات الفاتورة)
create table if not exists public.workshop_configs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. جدول المشاريع لكل مستخدم (يشمل القطع، المطبخ، الأكورديون، الدفعات، والتخصيصات)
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

-- فهرس لتسريع جلب مشاريع المستخدم مرتبة حسب آخر تعديل
create index if not exists idx_workshop_projects_user_updated
  on public.workshop_projects (user_id, updated_at desc);

-- 3. تفعيل الحماية الصارمة على مستوى الصفوف (Row Level Security)
alter table public.workshop_configs enable row level security;
alter table public.workshop_projects enable row level security;

-- إزالة أي سياسات قديمة مفتوحة للعامة (anon) لضمان عدم وصول أي مستخدم غير مسجل
drop policy if exists "Allow anon workspace configs access" on public.workshop_configs;
drop policy if exists "Allow anon workspace projects access" on public.workshop_projects;

-- 4. سياسات الخصوصية الصارمة لجدول الإعدادات (فقط للمستخدم المسجّل ولبياناته حصراً)
drop policy if exists "Users can select own workshop config" on public.workshop_configs;
create policy "Users can select own workshop config"
  on public.workshop_configs
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own workshop config" on public.workshop_configs;
create policy "Users can insert own workshop config"
  on public.workshop_configs
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own workshop config" on public.workshop_configs;
create policy "Users can update own workshop config"
  on public.workshop_configs
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own workshop config" on public.workshop_configs;
create policy "Users can delete own workshop config"
  on public.workshop_configs
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 5. سياسات الخصوصية الصارمة لجدول المشاريع (فقط للمستخدم المسجّل ولمشاريعه حصراً)
drop policy if exists "Users can select own workshop projects" on public.workshop_projects;
create policy "Users can select own workshop projects"
  on public.workshop_projects
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own workshop projects" on public.workshop_projects;
create policy "Users can insert own workshop projects"
  on public.workshop_projects
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own workshop projects" on public.workshop_projects;
create policy "Users can update own workshop projects"
  on public.workshop_projects
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own workshop projects" on public.workshop_projects;
create policy "Users can delete own workshop projects"
  on public.workshop_projects
  for delete
  to authenticated
  using (auth.uid() = user_id);
