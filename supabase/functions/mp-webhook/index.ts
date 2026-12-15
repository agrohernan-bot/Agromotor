// ════════════════════════════════════════════════════════
// AGROMOTOR — mp-webhook
// Recibe eventos de Mercado Pago (preapproval changes + payments)
// y actualiza profiles.plan_hasta + tabla payments/subscriptions.
//
// Eventos esperados:
//   - preapproval: cambios en la suscripción (authorized, paused, cancelled)
//   - subscription_authorized_payment: cada cobro mensual exitoso
//   - payment: pago individual (lo usamos para auditoría)
// ════════════════════════════════════════════════════════

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-signature, x-request-id',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const MP_TOKEN = Deno.env.get('MP_ACCESS_TOKEN');
    if (!MP_TOKEN) return new Response('MP_ACCESS_TOKEN missing', { status: 500 });

    const body = await req.json();
    const type = body.type || body.action?.split('.')[0] || 'unknown';
    const dataId = body.data?.id;

    console.log('mp-webhook event:', type, dataId);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // ── PREAPPROVAL: suscripción autorizada / pausada / cancelada ──
    if (type === 'preapproval' && dataId) {
      const r = await fetch(`https://api.mercadopago.com/preapproval/${dataId}`, {
        headers: { 'Authorization': `Bearer ${MP_TOKEN}` },
      });
      const sub = await r.json();

      // external_reference = "userId|plan|periodo"
      const [userId, plan, periodoRaw] = (sub.external_reference || '').split('|');
      const newStatus = (sub.status === 'authorized' || sub.status === 'paused' ||
                        sub.status === 'cancelled' || sub.status === 'pending') ? sub.status : 'pending';
      const esAnual = periodoRaw === 'anual' || Number(sub.auto_recurring?.frequency) === 12;
      const diasPeriodo = esAnual ? 366 : 31;
      const usdRef = (plan === 'asesor' || plan === 'pro' || plan === 'empresa') ? (esAnual ? 350 : 35) : 0;

      // Actualizar tabla subscriptions (preservando amount_usd de referencia)
      await supabase.from('subscriptions').upsert({
        user_id: userId,
        mp_preapproval_id: sub.id,
        plan,
        status: newStatus === 'expired' ? 'cancelled' : newStatus,
        amount_ars: sub.auto_recurring?.transaction_amount,
        amount_usd: usdRef,
        next_payment_at: sub.next_payment_date,
      }, { onConflict: 'mp_preapproval_id' });

      // Si se autorizó, extender plan_hasta del user según período (idempotente)
      if (newStatus === 'authorized' && userId && plan) {
        const { data: profAct } = await supabase.from('profiles')
          .select('plan_hasta').eq('id', userId).single();
        const ahora = new Date();
        const actualHasta = profAct?.plan_hasta ? new Date(profAct.plan_hasta) : null;
        const yaVigente = actualHasta && (actualHasta.getTime() - ahora.getTime()) > (diasPeriodo - 6) * 24 * 60 * 60 * 1000;
        const planHasta = yaVigente ? actualHasta : new Date(ahora.getTime() + diasPeriodo * 24 * 60 * 60 * 1000);
        await supabase.from('profiles').update({
          plan,
          plan_hasta: planHasta.toISOString(),
          trial_hasta: null, // termina trial
        }).eq('id', userId);
      }

      // Si se canceló o expiró, downgrade a free al final del período actual
      if (newStatus === 'cancelled' && userId) {
        // No tocamos plan_hasta — el user mantiene acceso hasta que venza el período pago
        await supabase.from('subscriptions').update({ status: 'cancelled' })
          .eq('mp_preapproval_id', sub.id);
      }
    }

    // ── PAYMENT: cobro individual o recurrente de suscripción ──
    if ((type === 'payment' || type === 'subscription_authorized_payment') && dataId) {
      const mpUrl = type === 'subscription_authorized_payment'
        ? `https://api.mercadopago.com/authorized_payments/${dataId}`
        : `https://api.mercadopago.com/v1/payments/${dataId}`;
      const r = await fetch(mpUrl, {
        headers: { 'Authorization': `Bearer ${MP_TOKEN}` },
      });
      const pay = await r.json();
      const paymentStatus = pay.payment?.status || pay.status;
      const mpPaymentId = String(pay.payment?.id || pay.id || dataId);

      let userId: string | null = null;
      let subId: string | null = null;

      // Si el payment está vinculado a un preapproval, buscamos la suscripción
      const preapprovalId = pay.preapproval_id || pay.metadata?.preapproval_id;
      if (preapprovalId) {
        const { data: sub } = await supabase.from('subscriptions')
          .select('id, user_id').eq('mp_preapproval_id', preapprovalId).single();
        userId = sub?.user_id || null;
        subId = sub?.id || null;
      }

      // Fallback: external_reference
      if (!userId && pay.external_reference) {
        userId = (pay.external_reference.split('|')[0]) || null;
      }

      if (userId) {
        // Idempotencia estricta: verificar si este pago ya fue procesado como aprobado
        const { data: prevPay } = await supabase.from('payments')
          .select('status').eq('mp_payment_id', mpPaymentId).maybeSingle();
        const yaAprobadoAntes = prevPay?.status === 'approved';

        await supabase.from('payments').upsert({
          user_id: userId,
          subscription_id: subId,
          mp_payment_id: mpPaymentId,
          amount_ars: pay.transaction_amount,
          status: paymentStatus,
          status_detail: pay.payment?.status_detail || pay.status_detail || null,
          paid_at: pay.date_approved || pay.debit_date || null,
          raw: pay,
        }, { onConflict: 'mp_payment_id' });

        // Solo extender plan_hasta la PRIMERA vez que este pago pasa a approved
        if (paymentStatus === 'approved' && subId && !yaAprobadoAntes) {
          const { data: prof } = await supabase.from('profiles')
            .select('plan_hasta').eq('id', userId).single();
          const ahora = new Date();
          const actualHasta = prof?.plan_hasta ? new Date(prof.plan_hasta) : null;
          // Evitar doble suma si preapproval authorized acaba de asignar +31 días en las últimas 24h
          const recienActivado = actualHasta && (actualHasta.getTime() - ahora.getTime()) > 28 * 24 * 60 * 60 * 1000;
          if (!recienActivado) {
            const base = actualHasta && actualHasta > ahora ? actualHasta : ahora;
            const nuevoPlanHasta = new Date(base.getTime() + 31 * 24 * 60 * 60 * 1000);
            await supabase.from('profiles').update({
              plan_hasta: nuevoPlanHasta.toISOString(),
            }).eq('id', userId);
          }
        }
      }
    }

    // ACK rápido a MP
    return new Response('OK', { status: 200, headers: CORS });

  } catch (e) {
    console.error('mp-webhook error:', e);
    // IMPORTANTE: devolvemos 200 igual para que MP no reintente indefinidamente
    // (los errores quedan en logs para auditoría)
    return new Response('OK', { status: 200, headers: CORS });
  }
});
