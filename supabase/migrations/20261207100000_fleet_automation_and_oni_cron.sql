-- Automatización de flota remota y cron automático de ONI (ENSO)
-- 1. Programa refresh_oni diariamente en pg_cron si pg_cron + pg_net están disponibles
-- 2. Crea tabla fleet_triage_daily para persistir el semáforo de visita diario por lote

CREATE TABLE IF NOT EXISTS public.fleet_triage_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lote_id text NOT NULL,
  run_date date NOT NULL DEFAULT CURRENT_DATE,
  nivel text NOT NULL CHECK (nivel IN ('visita', 'remoto', 'ok')),
  score integer NOT NULL DEFAULT 0 CHECK (score >= 0 AND score <= 100),
  motivo text NOT NULL DEFAULT '',
  razones jsonb NOT NULL DEFAULT '[]'::jsonb,
  accion jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, lote_id, run_date)
);

CREATE INDEX IF NOT EXISTS idx_fleet_triage_user_date
  ON public.fleet_triage_daily (user_id, run_date DESC);

ALTER TABLE public.fleet_triage_daily ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fleet_triage_select_own ON public.fleet_triage_daily;
CREATE POLICY fleet_triage_select_own ON public.fleet_triage_daily
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT ON public.fleet_triage_daily TO authenticated;
GRANT ALL ON public.fleet_triage_daily TO service_role;

-- Programar refresh_oni diario (09:00 UTC = 06:00 ART) si pg_cron está instalado
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    PERFORM cron.unschedule('agromotor-refresh-oni-daily')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'agromotor-refresh-oni-daily');

    PERFORM cron.schedule(
      'agromotor-refresh-oni-daily',
      '0 9 * * *',
      $cron$
      SELECT net.http_post(
        url := 'https://xsbaqlqztppdpdcjgazz.supabase.co/functions/v1/refresh_oni',
        headers := jsonb_build_object('Content-Type', 'application/json'),
        body := '{}'::jsonb
      );
      $cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron schedule for refresh_oni skipped: %', SQLERRM;
END $$;
