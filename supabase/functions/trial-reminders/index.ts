// AgroMotor — Edge Function: trial-reminders
// Envía recordatorios automáticos de vencimiento de prueba gratuita (Día 11, Día 14 y Post-vencimiento)
// Disparo diario vía pg_cron (x-cron-token) o disparo manual / dry-run desde Panel Admin (JWT admin).
// Proveedor de email: Resend API (secreto RESEND_API_KEY + opcional RESEND_FROM).
// Idempotencia garantizada por índice único en public.trial_reminders_log.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE_URL = (Deno.env.get("SITE_URL") || "https://agromotor.com.ar").replace(/\/+$/, "");
const RESEND_API_KEY = (Deno.env.get("RESEND_API_KEY") || "").trim();
const RESEND_FROM = (Deno.env.get("RESEND_FROM") || "AgroMotor <hola@agromotor.com.ar>").trim();

const ALLOWED_ORIGINS = [
  "https://agromotor.com.ar",
  "https://www.agromotor.com.ar",
  "http://localhost:3000",
  "http://localhost:5173",
  "http://localhost:8080",
  "http://localhost:8787",
  "http://127.0.0.1:8787",
  "http://127.0.0.1:5500",
];

type Milestone = "day_11" | "day_14" | "expired_1d";

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-token",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function escHtml(s: string): string {
  return String(s || "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] || c
  ));
}

function classifyMilestone(hoursLeft: number): Milestone | null {
  if (hoursLeft > 24 && hoursLeft <= 96) return "day_11";
  if (hoursLeft > 0 && hoursLeft <= 24) return "day_14";
  if (hoursLeft <= 0 && hoursLeft >= -72) return "expired_1d";
  return null;
}

function buildReminderContent(nombre: string, milestone: Milestone, diasRestantes: number) {
  const primerNombre = (nombre || "colega").trim().split(/\s+/)[0];
  const ctaUrl = `${SITE_URL}/app.html#planes`;

  if (milestone === "day_11") {
    const diasTxt = diasRestantes <= 1 ? "1 día" : `${diasRestantes} días`;
    const subject = `⏳ Te quedan ${diasTxt} de prueba gratuita en AgroMotor`;
    const headline = `Te quedan ${diasTxt} de prueba gratuita`;
    const lead = `Hola ${primerNombre}, esperamos que AgroMotor te esté ahorrando tiempo en el seguimiento de tus lotes. Tu prueba gratuita de 14 días está por finalizar.`;
    const body = `Si activás tu Plan Profesional antes del vencimiento, seguís trabajando sin cortes con 20 lotes activos, Sentinel-2 multiespectral, balance hídrico diario, 30 consultas/mes de Asistente IA y órdenes de trabajo por WhatsApp.`;
    const waText = `Hola ${primerNombre}, ¿cómo andás? Te escribo de AgroMotor porque te quedan ${diasTxt} de tu prueba gratuita. ¿Pudiste probar el radar satelital y los módulos con tus lotes? Si querés continuar sin cortes podés activar el Plan Profesional (USD 35/mes o USD 350/año con 2 meses gratis) directo acá: ${ctaUrl}`;
    return { subject, headline, lead, body, ctaLabel: "Activar Plan Profesional →", ctaUrl, waText };
  }

  if (milestone === "day_14") {
    const subject = `⚠️ Hoy vence tu prueba gratuita en AgroMotor`;
    const headline = `Hoy es tu último día de prueba gratuita`;
    const lead = `Hola ${primerNombre}, hoy vence tu período de prueba de 14 días en AgroMotor Profesional.`;
    const body = `Todos tus lotes, bitácoras y configuraciones quedan guardados de forma segura. Podés activar tu suscripción en 1 minuto con Mercado Pago (USD 35/mes a dólar oficial, o Plan Anual USD 350/año con 2 meses gratis) y seguir operando sin interrupciones.`;
    const waText = `Hola ${primerNombre}, te aviso que hoy vence tu prueba gratuita de 14 días en AgroMotor. Tus lotes quedan guardados; si querés seguir usando todos los módulos sin cortes podés activar tu suscripción con Mercado Pago acá: ${ctaUrl}`;
    return { subject, headline, lead, body, ctaLabel: "Activar ahora con Mercado Pago →", ctaUrl, waText };
  }

  const subject = `🌾 Tu prueba en AgroMotor finalizó — tus lotes siguen guardados`;
  const headline = `Tu prueba gratuita finalizó`;
  const lead = `Hola ${primerNombre}, tu período de prueba de 14 días en AgroMotor llegó a su fin.`;
  const body = `Quedate tranquilo: tus lotes, campañas e historial siguen guardados intactos en tu cuenta. Cuando quieras retomar el acceso completo (20 lotes, 30 consultas IA/mes y alertas automáticas), podés activar el Plan Profesional en 1 clic.`;
  const waText = `Hola ${primerNombre}, ¿cómo estás? Tu prueba gratuita en AgroMotor ya venció, pero tus lotes quedaron guardados intactos. Si querés que te ayude con algo o activar el Plan Profesional (USD 35/mes o USD 350/año), podés hacerlo acá: ${ctaUrl}`;
  return { subject, headline, lead, body, ctaLabel: "Reactivar mi cuenta →", ctaUrl, waText };
}

function renderEmailHtml(c: ReturnType<typeof buildReminderContent>) {
  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#09150E;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#F5F0E6">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#09150E;padding:28px 12px">
    <tr><td align="center">
      <table role="presentation" width="580" cellspacing="0" cellpadding="0" style="max-width:580px;width:100%;background:#102217;border:1px solid rgba(232,184,75,.28);border-radius:16px;overflow:hidden">
        <tr>
          <td style="background:linear-gradient(135deg,#132C1D,#1E4D2B);padding:24px 28px;border-bottom:1px solid rgba(232,184,75,.25)">
            <div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#E8B84B;font-weight:700">AgroMotor · Plataforma Agronómica</div>
            <h1 style="margin:8px 0 0;font-size:22px;line-height:1.25;color:#F5F0E6;font-weight:700">${escHtml(c.headline)}</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:26px 28px;font-size:15px;line-height:1.65;color:#E8E0D0">
            <p style="margin:0 0 14px">${escHtml(c.lead)}</p>
            <p style="margin:0 0 20px;color:#CFC6B4">${escHtml(c.body)}</p>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#0C1A11;border:1px solid rgba(109,191,130,.28);border-radius:12px;margin:0 0 22px">
              <tr><td style="padding:14px 18px;font-size:13px;line-height:1.6;color:#D6E8DB">
                <strong style="color:#E8B84B">Plan Profesional AgroMotor:</strong><br>
                • <strong>Mensual:</strong> USD 35/mes (al dólar oficial en Mercado Pago)<br>
                • <strong>Anual:</strong> USD 350/año — <strong style="color:#7BE0A0">2 meses gratis</strong><br>
                • 20 lotes activos · 30 consultas IA/mes · Sentinel-2 · PDF profesional · OTs WhatsApp
              </td></tr>
            </table>
            <div style="text-align:center;margin:24px 0 10px">
              <a href="${escHtml(c.ctaUrl)}" style="display:inline-block;background:#E8B84B;color:#0B1910;text-decoration:none;font-weight:800;font-size:15px;padding:13px 26px;border-radius:10px">${escHtml(c.ctaLabel)}</a>
            </div>
            <p style="margin:20px 0 0;font-size:12px;color:#93A89A;text-align:center">
              Cancelás cuando quieras · Sin contratos de permanencia · Soporte directo para ingenieros agrónomos
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:14px 28px;background:#0B1810;border-top:1px solid rgba(255,255,255,.06);font-size:11px;color:#7B9182;text-align:center">
            AgroMotor · <a href="${escHtml(SITE_URL)}" style="color:#E8B84B;text-decoration:none">${escHtml(SITE_URL)}</a>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

async function sendViaResend(to: string, subject: string, html: string, text: string) {
  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: RESEND_FROM,
      to: [to],
      subject,
      html,
      text,
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return { ok: false, error: data?.message || data?.name || `HTTP ${resp.status}` };
  }
  return { ok: true, id: data?.id || null };
}

serve(async (req) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // ── 1. Autorización: x-cron-token O JWT de administrador ───────────────────
  let caller: "cron" | "admin" | null = null;
  const cronHeader = (req.headers.get("x-cron-token") || "").trim();

  if (cronHeader) {
    const { data: secretRow } = await supabase
      .from("system_secrets")
      .select("secret_value")
      .eq("key", "trial_reminders_cron_token")
      .maybeSingle();
    if (secretRow?.secret_value && timingSafeEqual(cronHeader, String(secretRow.secret_value))) {
      caller = "cron";
    }
  }

  if (!caller) {
    const authHeader = req.headers.get("authorization") || "";
    const jwt = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!jwt) {
      return new Response(JSON.stringify({ error: "No autorizado" }), {
        status: 401,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }
    const { data: { user }, error: userErr } = await supabase.auth.getUser(jwt);
    if (userErr || !user) {
      return new Response(JSON.stringify({ error: "Sesión inválida" }), {
        status: 401,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }
    const { data: prof } = await supabase
      .from("profiles")
      .select("rol")
      .eq("id", user.id)
      .maybeSingle();
    if (prof?.rol !== "admin") {
      return new Response(JSON.stringify({ error: "Solo administradores" }), {
        status: 403,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }
    caller = "admin";
  }

  // ── 2. Leer payload ────────────────────────────────────────────────────────
  const body = await req.json().catch(() => ({}));
  const dryRun = Boolean(body?.dry_run);
  const targetUserId = typeof body?.user_id === "string" && body.user_id.trim() ? body.user_id.trim() : null;

  // ── 3. Buscar perfiles candidatos ──────────────────────────────────────────
  let query = supabase
    .from("profiles")
    .select("id, email, nombre, whatsapp, plan, plan_hasta, trial_hasta, rol")
    .not("trial_hasta", "is", null)
    .not("email", "is", null);
  if (targetUserId) query = query.eq("id", targetUserId);

  const { data: profiles, error: profErr } = await query;
  if (profErr) {
    return new Response(JSON.stringify({ error: profErr.message }), {
      status: 500,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }

  const now = new Date();
  const candidates: Array<{
    user_id: string;
    email: string;
    nombre: string;
    whatsapp: string | null;
    milestone: Milestone;
    dias_restantes: number;
    trial_hasta: string;
  }> = [];

  for (const p of (profiles || [])) {
    if (!p.email || p.rol === "admin") continue;
    const planHasta = p.plan_hasta ? new Date(p.plan_hasta) : null;
    if (planHasta && planHasta > now) continue; // Ya es pago activo

    const trialHasta = p.trial_hasta ? new Date(p.trial_hasta) : null;
    if (!trialHasta || Number.isNaN(trialHasta.getTime())) continue;

    const hoursLeft = (trialHasta.getTime() - now.getTime()) / 3600000;
    const milestone = classifyMilestone(hoursLeft);
    if (!milestone) continue;

    candidates.push({
      user_id: p.id,
      email: String(p.email).trim(),
      nombre: String(p.nombre || p.email.split("@")[0]),
      whatsapp: p.whatsapp ? String(p.whatsapp).trim() : null,
      milestone,
      dias_restantes: Math.max(0, Math.ceil(hoursLeft / 24)),
      trial_hasta: trialHasta.toISOString(),
    });
  }

  // ── 4. Filtrar ya enviados (idempotencia) ──────────────────────────────────
  const alreadySent = new Set<string>();
  if (candidates.length > 0) {
    const ids = [...new Set(candidates.map((c) => c.user_id))];
    const { data: logs } = await supabase
      .from("trial_reminders_log")
      .select("user_id, milestone")
      .in("user_id", ids)
      .eq("channel", "email")
      .eq("status", "sent");
    for (const row of (logs || [])) {
      alreadySent.add(`${row.user_id}:${row.milestone}`);
    }
  }

  const pending = candidates.filter((c) => !alreadySent.has(`${c.user_id}:${c.milestone}`));
  const providerConfigured = Boolean(RESEND_API_KEY);

  // ── 5. Procesar envíos o simulación ────────────────────────────────────────
  const results: Array<Record<string, unknown>> = [];
  let sentCount = 0;
  let failedCount = 0;

  for (const c of pending) {
    const content = buildReminderContent(c.nombre, c.milestone, c.dias_restantes);

    if (dryRun || !providerConfigured) {
      results.push({
        user_id: c.user_id,
        email: c.email,
        nombre: c.nombre,
        whatsapp: c.whatsapp,
        milestone: c.milestone,
        dias_restantes: c.dias_restantes,
        subject: content.subject,
        status: dryRun ? "dry_run" : "skipped_no_provider",
      });
      continue;
    }

    const html = renderEmailHtml(content);
    const text = `${content.headline}\n\n${content.lead}\n\n${content.body}\n\nActivar Plan Profesional: ${content.ctaUrl}`;
    const res = await sendViaResend(c.email, content.subject, html, text);

    if (res.ok) {
      sentCount++;
      await supabase.from("trial_reminders_log").insert({
        user_id: c.user_id,
        milestone: c.milestone,
        channel: "email",
        recipient: c.email,
        status: "sent",
        provider_id: res.id,
      });
      results.push({
        user_id: c.user_id,
        email: c.email,
        milestone: c.milestone,
        status: "sent",
        provider_id: res.id,
      });
    } else {
      failedCount++;
      await supabase.from("trial_reminders_log").insert({
        user_id: c.user_id,
        milestone: c.milestone,
        channel: "email",
        recipient: c.email,
        status: "failed",
        error_message: String(res.error || "Unknown error").slice(0, 400),
      });
      results.push({
        user_id: c.user_id,
        email: c.email,
        milestone: c.milestone,
        status: "failed",
        error: res.error,
      });
    }
  }

  return new Response(
    JSON.stringify({
      ok: true,
      caller,
      dry_run: dryRun,
      provider_configured: providerConfigured,
      from: RESEND_FROM,
      candidates_total: candidates.length,
      already_sent_count: candidates.length - pending.length,
      pending_count: pending.length,
      sent_count: sentCount,
      failed_count: failedCount,
      results,
    }),
    { status: 200, headers: { ...cors, "Content-Type": "application/json" } },
  );
});
