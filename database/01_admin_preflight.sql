-- Optional READ-ONLY inspection. Does not change accounts, tables, or policies.
-- Run in your own Supabase SQL Editor to inspect the existing contract.
-- This is not a database backup and does not export patient records.
begin read only;

select wanted.name as table_name,
       relation.oid is not null as table_exists,
       relation.relrowsecurity as rls_enabled
from (values
  ('profiles'), ('patient_profiles'), ('doctor_profiles'),
  ('pharmacies'), ('pharmacy_staff'), ('medical_specialties'),
  ('consultations'), ('appointments'), ('nutrition_requests'),
  ('labs'), ('pharmacy_orders')
) as wanted(name)
left join pg_namespace namespace on namespace.nspname = 'public'
left join pg_class relation
  on relation.relnamespace = namespace.oid and relation.relname = wanted.name
order by wanted.name;

select attribute.attname as column_name,
       format_type(attribute.atttypid, attribute.atttypmod) as column_type,
       attribute.attnotnull as required,
       pg_get_expr(default_value.adbin, default_value.adrelid) as default_value
from pg_attribute attribute
left join pg_attrdef default_value
  on default_value.adrelid = attribute.attrelid and default_value.adnum = attribute.attnum
where attribute.attrelid = to_regclass('public.profiles')
  and attribute.attnum > 0 and not attribute.attisdropped
order by attribute.attnum;

select constraint_record.conname as constraint_name,
       pg_get_constraintdef(constraint_record.oid) as definition
from pg_constraint constraint_record
where constraint_record.conrelid = to_regclass('public.profiles')
  and constraint_record.contype = 'c';

select attribute.attname as column_name, value.enumlabel as allowed_value
from pg_attribute attribute
join pg_enum value on value.enumtypid = attribute.atttypid
where attribute.attrelid = to_regclass('public.profiles')
  and attribute.attname in ('role', 'account_status')
order by attribute.attname, value.enumsortorder;

select schemaname, tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('profiles', 'doctor_profiles', 'pharmacies',
    'consultations', 'appointments', 'nutrition_requests', 'labs', 'pharmacy_orders')
order by tablename, policyname;

select namespace.nspname as schema_name, relation.relname as table_name,
       trigger_record.tgname as trigger_name,
       procedure.proname as function_name
from pg_trigger trigger_record
join pg_class relation on relation.oid = trigger_record.tgrelid
join pg_namespace namespace on namespace.oid = relation.relnamespace
join pg_proc procedure on procedure.oid = trigger_record.tgfoid
where not trigger_record.tgisinternal
  and trigger_record.tgrelid in (to_regclass('auth.users'), to_regclass('public.profiles'))
order by schema_name, table_name, trigger_name;

commit;
