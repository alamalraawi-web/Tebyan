-- ============================================================
-- TIBYAN: account-scoped personal preferences
-- Safe, additive migration for Supabase PostgreSQL.
--
-- What this migration does:
--   1) Creates one personal-preferences row per auth.users account.
--   2) Enforces owner-only RLS for personal and legacy per-user settings.
--   3) Restricts legacy pharmacy_settings to SELECT by active pharmacy staff.
--   4) Adds an authenticated, SECURITY INVOKER RPC for atomic preference updates.
--   5) Copies compatible legacy preferences without deleting source rows.
--
-- What this migration deliberately does NOT do:
--   - Does not delete/alter patient, doctor, pharmacy, appointment, order,
--     prescription, inventory, chat, or profile records.
--   - Keeps pharmacy operational settings shared at pharmacy level; personal
--     notification controls are copied to staff preferences and the legacy
--     pharmacy_settings row becomes read-only to authenticated clients.
--   - Does not change RLS or data on clinical/business tables outside the
--     settings tables listed in this migration.
--   - Does not migrate old browser-wide localStorage preferences, because their
--     owner cannot be proven on a shared device.
--
-- Run this once in Supabase SQL Editor or as a Supabase migration.
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.tibyan_user_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  language text NOT NULL DEFAULT 'ar',
  theme text NOT NULL DEFAULT 'system',
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tibyan_user_preferences_language_check
    CHECK (language IN ('ar', 'en', 'fr', 'es', 'de', 'tr', 'zh')),
  CONSTRAINT tibyan_user_preferences_theme_check
    CHECK (theme IN ('light', 'dark', 'system')),
  CONSTRAINT tibyan_user_preferences_preferences_object_check
    CHECK (jsonb_typeof(preferences) = 'object')
);

-- Keep the migration safe if the table was created manually before this script.
ALTER TABLE public.tibyan_user_preferences
  ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'ar';

ALTER TABLE public.tibyan_user_preferences
  ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'system';

ALTER TABLE public.tibyan_user_preferences
  ADD COLUMN IF NOT EXISTS preferences jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.tibyan_user_preferences
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.tibyan_user_preferences
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tibyan_user_preferences_language_check'
      AND conrelid = 'public.tibyan_user_preferences'::regclass
  ) THEN
    ALTER TABLE public.tibyan_user_preferences
      ADD CONSTRAINT tibyan_user_preferences_language_check
      CHECK (language IN ('ar', 'en', 'fr', 'es', 'de', 'tr', 'zh'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tibyan_user_preferences_theme_check'
      AND conrelid = 'public.tibyan_user_preferences'::regclass
  ) THEN
    ALTER TABLE public.tibyan_user_preferences
      ADD CONSTRAINT tibyan_user_preferences_theme_check
      CHECK (theme IN ('light', 'dark', 'system'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tibyan_user_preferences_preferences_object_check'
      AND conrelid = 'public.tibyan_user_preferences'::regclass
  ) THEN
    ALTER TABLE public.tibyan_user_preferences
      ADD CONSTRAINT tibyan_user_preferences_preferences_object_check
      CHECK (jsonb_typeof(preferences) = 'object');
  END IF;
END
$constraints$;

-- updated_at is maintained by the database, not by the browser.
CREATE OR REPLACE FUNCTION public.tibyan_touch_user_preferences_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $function$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS tibyan_user_preferences_touch_updated_at
  ON public.tibyan_user_preferences;

CREATE TRIGGER tibyan_user_preferences_touch_updated_at
BEFORE UPDATE ON public.tibyan_user_preferences
FOR EACH ROW
EXECUTE FUNCTION public.tibyan_touch_user_preferences_updated_at();

-- Only authenticated users receive table privileges. RLS still restricts
-- each authenticated account to its own user_id.
REVOKE ALL ON TABLE public.tibyan_user_preferences FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.tibyan_user_preferences TO authenticated;

ALTER TABLE public.tibyan_user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tibyan_user_preferences FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tibyan_user_preferences_owner_access
  ON public.tibyan_user_preferences;

CREATE POLICY tibyan_user_preferences_owner_access
ON public.tibyan_user_preferences
AS PERMISSIVE
FOR ALL
TO authenticated
USING ((SELECT auth.uid()) = user_id)
WITH CHECK ((SELECT auth.uid()) = user_id);

-- Restrictive guard ensures a future permissive policy cannot accidentally
-- expose another account's preferences.
DROP POLICY IF EXISTS tibyan_user_preferences_owner_guard
  ON public.tibyan_user_preferences;

CREATE POLICY tibyan_user_preferences_owner_guard
ON public.tibyan_user_preferences
AS RESTRICTIVE
FOR ALL
TO authenticated
USING ((SELECT auth.uid()) = user_id)
WITH CHECK ((SELECT auth.uid()) = user_id);

-- Atomic, owner-scoped preference patch. SECURITY INVOKER means the caller's
-- RLS policies remain in force; this function does not bypass row security.
CREATE OR REPLACE FUNCTION public.tibyan_update_my_preferences(
  p_language text DEFAULT NULL,
  p_theme text DEFAULT NULL,
  p_patch jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_row public.tibyan_user_preferences;
  v_patch jsonb := COALESCE(p_patch, '{}'::jsonb);
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  IF p_language IS NOT NULL
     AND p_language NOT IN ('ar', 'en', 'fr', 'es', 'de', 'tr', 'zh') THEN
    RAISE EXCEPTION 'Unsupported language'
      USING ERRCODE = '22023';
  END IF;

  IF p_theme IS NOT NULL
     AND p_theme NOT IN ('light', 'dark', 'system') THEN
    RAISE EXCEPTION 'Unsupported theme'
      USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(v_patch) <> 'object' THEN
    RAISE EXCEPTION 'Preferences patch must be a JSON object'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.tibyan_user_preferences AS existing (
    user_id, language, theme, preferences
  )
  VALUES (
    v_user_id,
    COALESCE(p_language, 'ar'),
    COALESCE(p_theme, 'system'),
    v_patch
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    language = COALESCE(p_language, existing.language),
    theme = COALESCE(p_theme, existing.theme),
    preferences = existing.preferences || v_patch,
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$function$;

REVOKE ALL ON FUNCTION public.tibyan_update_my_preferences(text, text, jsonb)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.tibyan_update_my_preferences(text, text, jsonb)
  TO authenticated;

REVOKE ALL ON FUNCTION public.tibyan_touch_user_preferences_updated_at()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tibyan_touch_user_preferences_updated_at()
  TO authenticated;

-- ------------------------------------------------------------
-- Legacy migration (copy only; never delete or alter source rows).
-- app_settings is preferred when it already contains a user's row.
-- doctor_settings supplies a fallback for doctors without app_settings.
-- The complete old doctor row is preserved under preferences.legacy_doctor_settings.
-- ------------------------------------------------------------

DO $legacy_migration$
BEGIN
  IF to_regclass('public.app_settings') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'app_settings'
         AND column_name = 'user_id'
     ) THEN
    EXECUTE $copy_app_settings$
      INSERT INTO public.tibyan_user_preferences (
        user_id, language, theme, preferences
      )
      SELECT
        CASE
          WHEN (to_jsonb(s)->>'user_id') ~*
            '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (to_jsonb(s)->>'user_id')::uuid
          ELSE NULL
        END,
        CASE
          WHEN to_jsonb(s)->>'language' IN ('ar', 'en', 'fr', 'es', 'de', 'tr', 'zh')
            THEN to_jsonb(s)->>'language'
          ELSE 'ar'
        END,
        CASE
          WHEN to_jsonb(s)->>'theme' IN ('light', 'dark', 'system')
            THEN to_jsonb(s)->>'theme'
          ELSE 'system'
        END,
        COALESCE(
          jsonb_strip_nulls(
            to_jsonb(s) - ARRAY['user_id', 'language', 'theme', 'created_at', 'updated_at']::text[]
          ),
          '{}'::jsonb
        )
      FROM public.app_settings AS s
      WHERE (to_jsonb(s)->>'user_id') ~*
        '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      ON CONFLICT (user_id) DO NOTHING;
    $copy_app_settings$;
  END IF;

  IF to_regclass('public.doctor_settings') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'doctor_settings'
         AND column_name = 'doctor_user_id'
     ) THEN
    EXECUTE $copy_doctor_settings$
      INSERT INTO public.tibyan_user_preferences (
        user_id, language, theme, preferences
      )
      SELECT
        CASE
          WHEN (to_jsonb(d)->>'doctor_user_id') ~*
            '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (to_jsonb(d)->>'doctor_user_id')::uuid
          ELSE NULL
        END,
        CASE
          WHEN to_jsonb(d)->>'language' IN ('ar', 'en', 'fr', 'es', 'de', 'tr', 'zh')
            THEN to_jsonb(d)->>'language'
          ELSE 'ar'
        END,
        CASE
          WHEN to_jsonb(d)->>'theme' IN ('light', 'dark', 'system')
            THEN to_jsonb(d)->>'theme'
          ELSE 'system'
        END,
        jsonb_build_object('legacy_doctor_settings', to_jsonb(d))
      FROM public.doctor_settings AS d
      WHERE (to_jsonb(d)->>'doctor_user_id') ~*
        '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      ON CONFLICT (user_id) DO NOTHING;
    $copy_doctor_settings$;

    -- Preserve the complete old doctor settings object even when app_settings
    -- was selected as the source of language/theme.
    EXECUTE $preserve_doctor_settings$
      UPDATE public.tibyan_user_preferences AS p
      SET
        preferences = COALESCE(p.preferences, '{}'::jsonb)
          || jsonb_build_object('legacy_doctor_settings', to_jsonb(d)),
        language = CASE
          WHEN p.language = 'ar'
            AND to_jsonb(d)->>'language' IN ('en', 'fr', 'es', 'de', 'tr', 'zh')
            THEN to_jsonb(d)->>'language'
          ELSE p.language
        END,
        theme = CASE
          WHEN p.theme = 'system'
            AND to_jsonb(d)->>'theme' IN ('dark')
            THEN to_jsonb(d)->>'theme'
          ELSE p.theme
        END
      FROM public.doctor_settings AS d
      WHERE (to_jsonb(d)->>'doctor_user_id') ~*
        '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND p.user_id = CASE
          WHEN (to_jsonb(d)->>'doctor_user_id') ~*
            '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (to_jsonb(d)->>'doctor_user_id')::uuid
          ELSE NULL
        END;
    $preserve_doctor_settings$;
  END IF;

  -- Legacy pharmacy notification controls were stored per pharmacy. Copy the
  -- current shared values once to each active staff member, then the new app
  -- stores future changes per auth user. The old pharmacy_settings row remains.
  IF to_regclass('public.pharmacy_settings') IS NOT NULL
     AND to_regclass('public.pharmacy_staff') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'pharmacy_settings'
         AND column_name = 'pharmacy_id'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'pharmacy_staff'
         AND column_name = 'pharmacy_id'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'pharmacy_staff'
         AND column_name = 'user_id'
     ) THEN
    EXECUTE $copy_pharmacy_notifications$
      INSERT INTO public.tibyan_user_preferences AS existing (
        user_id, language, theme, preferences
      )
      SELECT DISTINCT ON (to_jsonb(st)->>'user_id')
        CASE
          WHEN (to_jsonb(st)->>'user_id') ~*
            '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (to_jsonb(st)->>'user_id')::uuid
          ELSE NULL
        END,
        'ar',
        'system',
        jsonb_build_object(
          'pharmacyNotifyOrders',
            CASE lower(COALESCE(to_jsonb(ps)->>'notify_orders', 'true'))
              WHEN 'false' THEN false WHEN 'f' THEN false WHEN '0' THEN false ELSE true END,
          'pharmacyNotifyMessages',
            CASE lower(COALESCE(to_jsonb(ps)->>'notify_messages', 'true'))
              WHEN 'false' THEN false WHEN 'f' THEN false WHEN '0' THEN false ELSE true END,
          'pharmacyNotifyStock',
            CASE lower(COALESCE(to_jsonb(ps)->>'notify_stock', 'true'))
              WHEN 'false' THEN false WHEN 'f' THEN false WHEN '0' THEN false ELSE true END,
          'pharmacyNotifyExpiry',
            CASE lower(COALESCE(to_jsonb(ps)->>'notify_expiry', 'true'))
              WHEN 'false' THEN false WHEN 'f' THEN false WHEN '0' THEN false ELSE true END,
          'pharmacyQuietHours',
            CASE lower(COALESCE(to_jsonb(ps)->>'quiet_hours', 'false'))
              WHEN 'true' THEN true WHEN 't' THEN true WHEN '1' THEN true ELSE false END,
          'pharmacyQuietFrom', LEFT(COALESCE(to_jsonb(ps)->>'quiet_from', '00:00'), 5),
          'pharmacyQuietTo', LEFT(COALESCE(to_jsonb(ps)->>'quiet_to', '07:00'), 5),
          'pharmacyNotificationPrefsInitialized', true
        )
      FROM public.pharmacy_settings AS ps
      JOIN public.pharmacy_staff AS st
        ON to_jsonb(st)->>'pharmacy_id' = to_jsonb(ps)->>'pharmacy_id'
      WHERE (to_jsonb(st)->>'user_id') ~*
        '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND CASE lower(COALESCE(to_jsonb(st)->>'is_active', 'true'))
          WHEN 'false' THEN false WHEN 'f' THEN false WHEN '0' THEN false ELSE true END
      ORDER BY to_jsonb(st)->>'user_id',
               to_jsonb(ps)->>'updated_at' DESC NULLS LAST
      ON CONFLICT (user_id) DO UPDATE
      SET preferences = existing.preferences || EXCLUDED.preferences
      WHERE NOT (existing.preferences ? 'pharmacyNotificationPrefsInitialized');
    $copy_pharmacy_notifications$;
  END IF;

  IF to_regclass('public.pharmacy_settings') IS NOT NULL
     AND to_regclass('public.pharmacies') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'pharmacies'
         AND column_name = 'id' AND udt_name = 'uuid'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'pharmacies'
         AND column_name = 'owner_user_id' AND udt_name = 'uuid'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'pharmacy_settings'
         AND column_name = 'pharmacy_id' AND udt_name = 'uuid'
     ) THEN
    EXECUTE $copy_pharmacy_owner_notifications$
      INSERT INTO public.tibyan_user_preferences AS existing (
        user_id, language, theme, preferences
      )
      SELECT DISTINCT ON (p.owner_user_id)
        p.owner_user_id,
        'ar',
        'system',
        jsonb_build_object(
          'pharmacyNotifyOrders',
            CASE lower(COALESCE(to_jsonb(ps)->>'notify_orders', 'true'))
              WHEN 'false' THEN false WHEN 'f' THEN false WHEN '0' THEN false ELSE true END,
          'pharmacyNotifyMessages',
            CASE lower(COALESCE(to_jsonb(ps)->>'notify_messages', 'true'))
              WHEN 'false' THEN false WHEN 'f' THEN false WHEN '0' THEN false ELSE true END,
          'pharmacyNotifyStock',
            CASE lower(COALESCE(to_jsonb(ps)->>'notify_stock', 'true'))
              WHEN 'false' THEN false WHEN 'f' THEN false WHEN '0' THEN false ELSE true END,
          'pharmacyNotifyExpiry',
            CASE lower(COALESCE(to_jsonb(ps)->>'notify_expiry', 'true'))
              WHEN 'false' THEN false WHEN 'f' THEN false WHEN '0' THEN false ELSE true END,
          'pharmacyQuietHours',
            CASE lower(COALESCE(to_jsonb(ps)->>'quiet_hours', 'false'))
              WHEN 'true' THEN true WHEN 't' THEN true WHEN '1' THEN true ELSE false END,
          'pharmacyQuietFrom', LEFT(COALESCE(to_jsonb(ps)->>'quiet_from', '00:00'), 5),
          'pharmacyQuietTo', LEFT(COALESCE(to_jsonb(ps)->>'quiet_to', '07:00'), 5),
          'pharmacyNotificationPrefsInitialized', true
        )
      FROM public.pharmacies AS p
      JOIN public.pharmacy_settings AS ps
        ON ps.pharmacy_id = p.id
      WHERE p.owner_user_id IS NOT NULL
      ORDER BY p.owner_user_id, to_jsonb(ps)->>'updated_at' DESC NULLS LAST
      ON CONFLICT (user_id) DO UPDATE
      SET preferences = existing.preferences || EXCLUDED.preferences
      WHERE NOT (existing.preferences ? 'pharmacyNotificationPrefsInitialized');
    $copy_pharmacy_owner_notifications$;
  END IF;
END;
$legacy_migration$;

-- ------------------------------------------------------------
-- Tighten access to the legacy settings tables when their expected ownership
-- columns exist. These are settings-only tables; other business tables are
-- intentionally not changed by this migration.
-- ------------------------------------------------------------

DO $legacy_settings_rls$
DECLARE
  v_pharmacy_owner_clause text := '';
  v_policy_sql text;
BEGIN
  IF to_regclass('public.app_settings') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'app_settings'
         AND column_name = 'user_id' AND udt_name = 'uuid'
     ) THEN
    EXECUTE 'ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE public.app_settings FORCE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.app_settings FROM PUBLIC, anon';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_settings TO authenticated';
    EXECUTE 'DROP POLICY IF EXISTS tibyan_legacy_app_settings_owner_access ON public.app_settings';
    EXECUTE 'DROP POLICY IF EXISTS tibyan_legacy_app_settings_owner_guard ON public.app_settings';
    EXECUTE $policy$
      CREATE POLICY tibyan_legacy_app_settings_owner_access
      ON public.app_settings AS PERMISSIVE FOR ALL TO authenticated
      USING ((SELECT auth.uid()) = user_id)
      WITH CHECK ((SELECT auth.uid()) = user_id)
    $policy$;
    EXECUTE $policy$
      CREATE POLICY tibyan_legacy_app_settings_owner_guard
      ON public.app_settings AS RESTRICTIVE FOR ALL TO authenticated
      USING ((SELECT auth.uid()) = user_id)
      WITH CHECK ((SELECT auth.uid()) = user_id)
    $policy$;
  END IF;

  IF to_regclass('public.doctor_settings') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'doctor_settings'
         AND column_name = 'doctor_user_id' AND udt_name = 'uuid'
     ) THEN
    EXECUTE 'ALTER TABLE public.doctor_settings ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE public.doctor_settings FORCE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.doctor_settings FROM PUBLIC, anon';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.doctor_settings TO authenticated';
    EXECUTE 'DROP POLICY IF EXISTS tibyan_doctor_settings_owner_access ON public.doctor_settings';
    EXECUTE 'DROP POLICY IF EXISTS tibyan_doctor_settings_owner_guard ON public.doctor_settings';
    EXECUTE $policy$
      CREATE POLICY tibyan_doctor_settings_owner_access
      ON public.doctor_settings AS PERMISSIVE FOR ALL TO authenticated
      USING ((SELECT auth.uid()) = doctor_user_id)
      WITH CHECK ((SELECT auth.uid()) = doctor_user_id)
    $policy$;
    EXECUTE $policy$
      CREATE POLICY tibyan_doctor_settings_owner_guard
      ON public.doctor_settings AS RESTRICTIVE FOR ALL TO authenticated
      USING ((SELECT auth.uid()) = doctor_user_id)
      WITH CHECK ((SELECT auth.uid()) = doctor_user_id)
    $policy$;
  END IF;

  IF to_regclass('public.pharmacy_settings') IS NOT NULL
     AND to_regclass('public.pharmacy_staff') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'pharmacy_settings'
         AND column_name = 'pharmacy_id' AND udt_name = 'uuid'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'pharmacy_staff'
         AND column_name = 'pharmacy_id' AND udt_name = 'uuid'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'pharmacy_staff'
         AND column_name = 'user_id' AND udt_name = 'uuid'
     )
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'pharmacy_staff'
         AND column_name = 'is_active' AND data_type = 'boolean'
     ) THEN
    EXECUTE 'ALTER TABLE public.pharmacy_settings ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE public.pharmacy_settings FORCE ROW LEVEL SECURITY';
    EXECUTE 'REVOKE ALL ON TABLE public.pharmacy_settings FROM PUBLIC, anon';
    EXECUTE 'GRANT SELECT ON TABLE public.pharmacy_settings TO authenticated';
    EXECUTE 'DROP POLICY IF EXISTS tibyan_pharmacy_settings_staff_access ON public.pharmacy_settings';
    EXECUTE 'DROP POLICY IF EXISTS tibyan_pharmacy_settings_staff_guard ON public.pharmacy_settings';

    -- Pharmacy owners are also allowed, even if they do not have a staff row.
    IF to_regclass('public.pharmacies') IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'pharmacies'
           AND column_name = 'id' AND udt_name = 'uuid'
       )
       AND EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'pharmacies'
           AND column_name = 'owner_user_id' AND udt_name = 'uuid'
       ) THEN
      v_pharmacy_owner_clause :=
        ' OR EXISTS (SELECT 1 FROM public.pharmacies AS owner_pharmacy'
        || ' WHERE owner_pharmacy.id = public.pharmacy_settings.pharmacy_id'
        || ' AND owner_pharmacy.owner_user_id = (SELECT auth.uid()))';
    END IF;

    v_policy_sql := format($policy$
      CREATE POLICY tibyan_pharmacy_settings_staff_access
      ON public.pharmacy_settings AS PERMISSIVE FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.pharmacy_staff AS staff
          WHERE staff.pharmacy_id = public.pharmacy_settings.pharmacy_id
            AND staff.user_id = (SELECT auth.uid())
            AND staff.is_active IS TRUE
        ) %s
      )
    $policy$, v_pharmacy_owner_clause);
    EXECUTE v_policy_sql;

    v_policy_sql := format($policy$
      CREATE POLICY tibyan_pharmacy_settings_staff_guard
      ON public.pharmacy_settings AS RESTRICTIVE FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.pharmacy_staff AS staff
          WHERE staff.pharmacy_id = public.pharmacy_settings.pharmacy_id
            AND staff.user_id = (SELECT auth.uid())
            AND staff.is_active IS TRUE
        ) %s
      )
    $policy$, v_pharmacy_owner_clause);
    EXECUTE v_policy_sql;
  END IF;
END;
$legacy_settings_rls$;

-- ------------------------------------------------------------
-- Verification output: inspect the new table and its policies.
-- ------------------------------------------------------------

SELECT
  schemaname,
  tablename,
  rowsecurity,
  forcerowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename = 'tibyan_user_preferences';

SELECT
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename = 'tibyan_user_preferences'
ORDER BY policyname;

-- Read-only audit of the previous settings tables. This does not modify them.
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS force_rls
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname IN ('app_settings', 'doctor_settings', 'pharmacy_settings',
                    'tibyan_user_preferences')
ORDER BY c.relname;

SELECT
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('app_settings', 'doctor_settings', 'pharmacy_settings',
                    'tibyan_user_preferences')
ORDER BY tablename, policyname;

COMMIT;
