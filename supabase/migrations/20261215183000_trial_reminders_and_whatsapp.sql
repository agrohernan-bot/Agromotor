-- AgroMotor — Avisos automáticos de vencimiento de prueba (Email + Cron) y WhatsApp en perfiles
-- 1. Columna whatsapp (opcional) en profiles + captura en handle_new_user()
-- 2. Tabla trial_reminders_log con idempotencia estricta (user_id, milestone, channel)
-- 3. Token de cron en system_secrets + job diario pg_cron a las 12:00 UTC (09:00 ART)

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS whatsapp text;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id, email, nombre, whatsapp, plan, trial_hasta, rol, cpia, matricula_numero,
    matricula_declarada_at, universidad, anio_cursado
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'nombre', split_part(NEW.email, '@', 1)),
    NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'whatsapp', '')), ''),
    CASE
      WHEN NEW.raw_user_meta_data->>'plan' IN ('asesor', 'pro', 'empresa')
      THEN 'asesor'
      ELSE 'free'
    END,
    CASE
      WHEN NEW.raw_user_meta_data->>'plan' IN ('asesor', 'pro', 'empresa')
      THEN NOW() + INTERVAL '14 days'
      ELSE NULL
    END,
    CASE
      WHEN NEW.raw_user_meta_data->>'rol' = 'estudiante' THEN 'estudiante'
      ELSE 'agronomo'
    END,
    NEW.raw_user_meta_data->>'cpia',
    NEW.raw_user_meta_data->>'matricula_numero',
    CASE
      WHEN NEW.raw_user_meta_data ? 'matricula_numero' THEN NOW()
      ELSE NULL
    END,
    NEW.raw_user_meta_data->>'universidad',
    NEW.raw_user_meta_data->>'anio_cursado'
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    nombre = COALESCE(EXCLUDED.nombre, public.profiles.nombre),
    whatsapp = COALESCE(EXCLUDED.whatsapp, public.profiles.whatsapp);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon, authenticated;

-- ── Registro idempotente de avisos enviados ──────────────────────────────────
CREATE TABLE IF NOT EXISTS public.trial_reminders_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  milestone text NOT NULL CHECK (milestone IN ('day_11', 'day_14', 'expired_1d')),
  channel text NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  recipient text NOT NULL,
  status text NOT NULL CHECK (status IN ('sent', 'dry_run', 'skipped_no_provider', 'failed')),
  provider_id text,
  error_message text,
  sent_at timestamptz NOT NULL DEFAULT now()
);

-- Garantiza que nunca se envíe dos veces el mismo recordatorio exitoso al mismo usuario/canal
CREATE UNIQUE INDEX IF NOT EXISTS uq_trial_reminders_sent
  ON public.trial_reminders_log (user_id, milestone, channel)
  WHERE status = 'sent';

CREATE INDEX IF NOT EXISTS idx_trial_reminders_sent_at
  ON public.trial_reminders_log (sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_trial_reminders_user
  ON public.trial_reminders_log (user_id, sent_at DESC);

ALTER TABLE public.trial_reminders_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS trial_reminders_admin_select ON public.trial_reminders_log;
CREATE POLICY trial_reminders_admin_select
  ON public.trial_reminders_log
  FOR SELECT TO authenticated
  USING (app_private.is_admin());

REVOKE ALL ON public.trial_reminders_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.trial_reminders_log TO authenticated;
GRANT ALL ON public.trial_reminders_log TO service_role;

-- ── Token interno para disparo diario desde pg_cron ──────────────────────────
INSERT INTO public.system_secrets (key, secret_value)
VALUES ('trial_reminders_cron_token', encode(extensions.gen_random_bytes(24), 'hex'))
ON CONFLICT (key) DO NOTHING;

-- ── Programar cron diario a las 12:00 UTC (09:00 hs Argentina) ───────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    PERFORM cron.unschedule('agromotor-trial-reminders-daily')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'agromotor-trial-reminders-daily');

    PERFORM cron.schedule(
      'agromotor-trial-reminders-daily',
      '0 12 * * *',
      $cron$
      SELECT net.http_post(
        url := 'https://xsbaqlqztppdpdcjgazz.supabase.co/functions/v1/trial-reminders',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-token', (
            SELECT secret_value
            FROM public.system_secrets
            WHERE key = 'trial_reminders_cron_token'
          )
        ),
        body := jsonb_build_object('scheduled_at', now()),
        timeout_milliseconds := 60000
      );
      $cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron schedule for trial-reminders skipped: %', SQLERRM;
END $$;
