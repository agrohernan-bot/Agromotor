// ════════════════════════════════════════════════════════
// AGROMOTOR — mp-crear-suscripcion  v2.0
// Crea un preapproval (suscripción mensual o anual) en Mercado Pago
// con precio en ARS dinámico al dólar oficial vigente (USD 35/mes o USD 350/año).
// ════════════════════════════════════════════════════════

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGINS = [
  'https://agromotor.com.ar',
  'https://www.agromotor.com.ar',
];

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = ALLOWED_ORIGINS.includes(origin) || origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1');
  return {
    'Access-Control-Allow-Origin': allowed ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
}

// Tarifa base en USD (20 lotes incluidos + 30 consultas IA/mes).
// ARS se calcula dinámicamente con dólar oficial venta (fallback seguro ARS 58.000 / 580.000).
const PLANES_AR: Record<string, { arsFallback: number; usd: number; nombre: string; meses: number }> = {
  asesor:       { arsFallback: 58000,  usd: 35,  nombre: 'AgroMotor Profesional (Mensual)', meses: 1 },
  asesor_anual: { arsFallback: 580000, usd: 350, nombre: 'AgroMotor Profesional (Anual · 2 meses gratis)', meses: 12 },
  // Aliases históricos
  pro:          { arsFallback: 58000,  usd: 35,  nombre: 'AgroMotor Profesional (Mensual)', meses: 1 },
  empresa:      { arsFallback: 58000,  usd: 35,  nombre: 'AgroMotor Profesional (Mensual)', meses: 1 },
};

async function obtenerDolarOficial(): Promise<number | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch('https://dolarapi.com/v1/dolares/oficial', { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const d = await res.json();
    const v = Number(d?.venta || d?.compra);
    return (isFinite(v) && v >= 900 && v <= 10000) ? v : null;
  } catch (_) {
    return null;
  }
}

serve(async (req: Request) => {
  const CORS = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return json({ error: 'No autorizado.' }, 401, CORS);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser(
      authHeader.replace('Bearer ', '')
    );
    if (authError || !user) return json({ error: 'Sesión inválida.' }, 401, CORS);

    const body = await req.json();
    const periodo = body?.periodo === 'anual' || body?.plan === 'asesor_anual' ? 'anual' : 'mensual';
    const planKey = periodo === 'anual' ? 'asesor_anual' : String(body?.plan || 'asesor');
    const planInfo = PLANES_AR[planKey];
    if (!planInfo) return json({ error: 'Plan inválido.' }, 400, CORS);

    const MP_TOKEN = Deno.env.get('MP_ACCESS_TOKEN');
    if (!MP_TOKEN) return json({ error: 'MP_ACCESS_TOKEN no configurado en secrets.' }, 500, CORS);

    const dolarOficial = await obtenerDolarOficial();
    const montoArs = dolarOficial
      ? Math.max(planInfo.arsFallback, Math.round((planInfo.usd * dolarOficial) / 500) * 500)
      : planInfo.arsFallback;

    const siteUrl = Deno.env.get('SITE_URL') || 'https://agromotor.com.ar';
    const planDb = 'asesor';

    const preapprovalBody = {
      reason: planInfo.nombre,
      external_reference: `${user.id}|${planDb}|${periodo}`,
      payer_email: user.email,
      back_url: `${siteUrl}/app.html?subscription=success`,
      auto_recurring: {
        frequency: planInfo.meses,
        frequency_type: 'months',
        transaction_amount: montoArs,
        currency_id: 'ARS',
      },
      status: 'pending',
    };

    const mpRes = await fetch('https://api.mercadopago.com/preapproval', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${MP_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(preapprovalBody),
    });

    const mpData = await mpRes.json();
    if (!mpRes.ok) {
      console.error('MP error:', mpData);
      return json({ error: 'Error creando suscripción en Mercado Pago.', detail: mpData }, mpRes.status, CORS);
    }

    await supabase.from('subscriptions').insert({
      user_id: user.id,
      mp_preapproval_id: mpData.id,
      plan: planDb,
      status: 'pending',
      amount_ars: montoArs,
      amount_usd: planInfo.usd,
      metadata: { init_point: mpData.init_point, periodo, dolar_oficial: dolarOficial },
    });

    return json({
      ok: true,
      init_point: mpData.init_point,
      preapproval_id: mpData.id,
      amount_ars: montoArs,
      amount_usd: planInfo.usd,
      periodo,
    }, 200, CORS);

  } catch (e) {
    console.error('mp-crear-suscripcion error:', e);
    return json({ error: 'Error interno.', stack: (e as Error).message }, 500, CORS);
  }
});

function json(body: unknown, status = 200, cors: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}
