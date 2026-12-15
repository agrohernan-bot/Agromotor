-- AgroMotor — Prueba gratuita Profesional de 14 días (sin tarjeta).
-- Mantiene el modelo de autorización cerrado (sin confiar en metadata para roles admin).

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id, email, nombre, plan, trial_hasta, rol, cpia, matricula_numero,
    matricula_declarada_at, universidad, anio_cursado
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'nombre', split_part(NEW.email, '@', 1)),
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
    nombre = COALESCE(EXCLUDED.nombre, public.profiles.nombre);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM anon, authenticated;
