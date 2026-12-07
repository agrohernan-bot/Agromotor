-- Órdenes de Trabajo (OT) y Check-ins de Campo sin login
CREATE TABLE IF NOT EXISTS public.ordenes_trabajo (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lote_id text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('pulverizacion', 'fertilizacion', 'siembra-variable', 'verificacion')),
  estado text NOT NULL DEFAULT 'enviada' CHECK (estado IN ('borrador', 'enviada', 'en_curso', 'ejecutada', 'cancelada')),
  destinatario_nombre text DEFAULT '',
  destinatario_tel text DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  executed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_ot_user_lote ON public.ordenes_trabajo (user_id, lote_id, created_at DESC);

ALTER TABLE public.ordenes_trabajo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ot_own_all ON public.ordenes_trabajo;
CREATE POLICY ot_own_all ON public.ordenes_trabajo
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ordenes_trabajo TO authenticated;
GRANT ALL ON public.ordenes_trabajo TO service_role;

CREATE TABLE IF NOT EXISTS public.field_checkins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ot_id text REFERENCES public.ordenes_trabajo(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lote_id text NOT NULL,
  estado text NOT NULL DEFAULT 'verificacion',
  lluvia_mm numeric(6,1),
  nota text DEFAULT '',
  gps_lat numeric(9,6),
  gps_lon numeric(9,6),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.field_checkins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS field_checkins_select_own ON public.field_checkins;
CREATE POLICY field_checkins_select_own ON public.field_checkins
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

GRANT SELECT ON public.field_checkins TO authenticated;
GRANT ALL ON public.field_checkins TO service_role;
