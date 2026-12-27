-- ============================================================================
-- منظومة ورشة الألمنيوم والمطابخ — Supabase Cloud Sync Schema
-- انسخ هذا الكود بالكامل والصقه في Supabase SQL Editor ثم اضغط Run
-- ============================================================================

-- 1. جدول إعدادات الورشة (معادلات الخصم، الإكسسوارات، الأوزان، بيانات الفاتورة)
create table if not exists public.workshop_configs (
  workspace_key text primary key,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. جدول المشاريع (يشمل القطع، المطبخ، الأكورديون، الدفعات، والتخصيصات)
create table if not exists public.workshop_projects (
  id text primary key,
  workspace_key text not null default 'Abo_bassam',
  name text not null,
  customer_name text default '',
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false
);

-- فهرس لتسريع جلب مشاريع الورشة مرتبة حسب آخر تعديل
create index if not exists idx_workshop_projects_workspace_updated
  on public.workshop_projects (workspace_key, updated_at desc);

-- 3. تفعيل الحماية على مستوى الصفوف (Row Level Security)
alter table public.workshop_configs enable row level security;
alter table public.workshop_projects enable row level security;

-- سياسات الوصول عبر مفتاح الورشة (تتيح للتطبيق القراءة والكتابة بمفتاح Anon Key)
-- ملاحظة أمنية: اختر رمز ورشة (Workspace Key) سرياً خاصاً بورشتك من الإعدادات.
drop policy if exists "Allow anon workspace configs access" on public.workshop_configs;
create policy "Allow anon workspace configs access"
  on public.workshop_configs
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Allow anon workspace projects access" on public.workshop_projects;
create policy "Allow anon workspace projects access"
  on public.workshop_projects
  for all
  to anon, authenticated
  using (true)
  with check (true);
