-- ============================================================================
-- AgroMotor — Dónde Comprar v2: Directorio dinámico de Agronomías / Proveedores
-- + Tracking de Leads comerciales (listo para monetización por zonas/tiers)
-- ============================================================================

-- 1. Tabla principal de distribuidores, agronomías, cooperativas y contratistas
CREATE TABLE IF NOT EXISTS public.distribuidores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL CHECK (char_length(trim(nombre)) >= 2),
  tipo text NOT NULL DEFAULT 'Agronomía'
    CHECK (tipo IN ('Agronomía', 'Cooperativa', 'Distribuidor', 'Semillero local', 'Contratista')),
  provincia text NOT NULL CHECK (char_length(trim(provincia)) >= 2),
  partido text NOT NULL DEFAULT '',
  localidad text NOT NULL CHECK (char_length(trim(localidad)) >= 2),
  direccion text NOT NULL DEFAULT '',
  lat numeric(9,6) NOT NULL CHECK (lat BETWEEN -56 AND -21),
  lon numeric(9,6) NOT NULL CHECK (lon BETWEEN -74 AND -53),
  telefono text NOT NULL DEFAULT '',
  whatsapp text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  web text NOT NULL DEFAULT '',
  rubros text[] NOT NULL DEFAULT ARRAY['Semillas']::text[],
  especies text[] NOT NULL DEFAULT '{}'::text[],
  empresas text[] NOT NULL DEFAULT '{}'::text[],
  servicios text[] NOT NULL DEFAULT '{}'::text[],
  promo_texto text NOT NULL DEFAULT '',
  tier text NOT NULL DEFAULT 'free'
    CHECK (tier IN ('free', 'verified', 'partner')),
  interes_partner boolean NOT NULL DEFAULT false,
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente', 'aprobado', 'pausado', 'rechazado')),
  contacto_nombre text NOT NULL DEFAULT '',
  notas_internas text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Índices optimizados para lecturas públicas del mapa y filtros por rubro
CREATE INDEX IF NOT EXISTS idx_distribuidores_aprobados_geo
  ON public.distribuidores (tier, provincia, lat, lon)
  WHERE estado = 'aprobado';

CREATE INDEX IF NOT EXISTS idx_distribuidores_rubros_gin
  ON public.distribuidores USING gin (rubros)
  WHERE estado = 'aprobado';

CREATE INDEX IF NOT EXISTS idx_distribuidores_estado_fecha
  ON public.distribuidores (estado, created_at DESC);

-- Trigger de updated_at con search_path fijo
CREATE OR REPLACE FUNCTION public.am_touch_distribuidores_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_distribuidores_updated_at ON public.distribuidores;
CREATE TRIGGER trg_distribuidores_updated_at
  BEFORE UPDATE ON public.distribuidores
  FOR EACH ROW
  EXECUTE FUNCTION public.am_touch_distribuidores_updated_at();

ALTER TABLE public.distribuidores ENABLE ROW LEVEL SECURITY;

-- Lectura pública: SOLO registros aprobados
DROP POLICY IF EXISTS dist_public_select_aprobados ON public.distribuidores;
CREATE POLICY dist_public_select_aprobados ON public.distribuidores
  FOR SELECT TO anon, authenticated
  USING (estado = 'aprobado');

-- Auto-registro gratuito: cualquiera puede proponer su negocio, pero SIEMPRE queda pendiente y free
DROP POLICY IF EXISTS dist_public_insert_pendiente ON public.distribuidores;
CREATE POLICY dist_public_insert_pendiente ON public.distribuidores
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    estado = 'pendiente'
    AND tier = 'free'
    AND char_length(trim(nombre)) >= 2
    AND char_length(trim(localidad)) >= 2
    AND char_length(trim(provincia)) >= 2
  );

-- Administración completa para admins de AgroMotor (sin recursión RLS)
DROP POLICY IF EXISTS dist_admin_all ON public.distribuidores;
CREATE POLICY dist_admin_all ON public.distribuidores
  FOR ALL TO authenticated
  USING ((SELECT app_private.is_admin()))
  WITH CHECK ((SELECT app_private.is_admin()));

GRANT SELECT, INSERT ON public.distribuidores TO anon, authenticated;
GRANT UPDATE, DELETE ON public.distribuidores TO authenticated;
GRANT ALL ON public.distribuidores TO service_role;

-- 2. Tabla de métricas / leads comerciales (clics a cotizar, WhatsApp, llamadas, búsquedas)
CREATE TABLE IF NOT EXISTS public.distribuidor_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  distribuidor_id text NOT NULL CHECK (char_length(trim(distribuidor_id)) BETWEEN 1 AND 80),
  distribuidor_nombre text NOT NULL DEFAULT '',
  accion text NOT NULL
    CHECK (accion IN ('cotizar_wa', 'cotizar_email', 'llamar', 'web', 'como_llegar', 'gmaps_fallback', 'cotizar_multi')),
  rubros text[] NOT NULL DEFAULT '{}'::text[],
  cultivo text NOT NULL DEFAULT '',
  superficie_ha numeric(8,1),
  zona_lat numeric(9,6),
  zona_lon numeric(9,6),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dist_leads_dist_fecha
  ON public.distribuidor_leads (distribuidor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dist_leads_fecha_accion
  ON public.distribuidor_leads (created_at DESC, accion);

ALTER TABLE public.distribuidor_leads ENABLE ROW LEVEL SECURITY;

-- Inserción abierta para telemetría fire-and-forget desde el frontend
DROP POLICY IF EXISTS dist_leads_insert_any ON public.distribuidor_leads;
CREATE POLICY dist_leads_insert_any ON public.distribuidor_leads
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    accion IN ('cotizar_wa', 'cotizar_email', 'llamar', 'web', 'como_llegar', 'gmaps_fallback', 'cotizar_multi')
    AND char_length(trim(distribuidor_id)) BETWEEN 1 AND 80
  );

-- Lectura de métricas restringida exclusivamente a admins y service_role
DROP POLICY IF EXISTS dist_leads_admin_select ON public.distribuidor_leads;
CREATE POLICY dist_leads_admin_select ON public.distribuidor_leads
  FOR SELECT TO authenticated
  USING ((SELECT app_private.is_admin()));

GRANT INSERT ON public.distribuidor_leads TO anon, authenticated;
GRANT SELECT ON public.distribuidor_leads TO authenticated;
GRANT ALL ON public.distribuidor_leads TO service_role;

-- 3. Vista ejecutiva para reportes comerciales mensuales (para vender espacios Partner)
CREATE OR REPLACE VIEW public.v_distribuidor_leads_resumen
WITH (security_invoker = true) AS
SELECT
  date_trunc('month', created_at)::date AS mes,
  distribuidor_id,
  max(distribuidor_nombre) AS distribuidor_nombre,
  count(*) AS total_interacciones,
  count(*) FILTER (WHERE accion IN ('cotizar_wa', 'cotizar_email', 'cotizar_multi')) AS pedidos_cotizacion,
  count(*) FILTER (WHERE accion = 'llamar') AS clics_telefono,
  round(coalesce(sum(superficie_ha), 0), 1) AS hectareas_consultadas
FROM public.distribuidor_leads
GROUP BY 1, 2
ORDER BY 1 DESC, 3 DESC;

-- ============================================================================
-- Comandos rápidos de moderación (ejecutar en Supabase SQL Editor):
--   Ver pendientes:
--     SELECT id, nombre, tipo, localidad, provincia, whatsapp, interes_partner, created_at
--     FROM public.distribuidores WHERE estado = 'pendiente' ORDER BY created_at DESC;
--   Aprobar gratis (o verificado):
--     UPDATE public.distribuidores SET estado = 'aprobado', tier = 'verified' WHERE id = '<UUID>';
--   Promover a Partner Destacado (pago):
--     UPDATE public.distribuidores
--     SET estado = 'aprobado', tier = 'partner', promo_texto = 'Canje soja 0% · Financiación 180 días'
--     WHERE id = '<UUID>';
-- ============================================================================
