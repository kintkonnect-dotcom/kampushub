import { NextResponse } from "next/server";
import { getPaymentProvider } from "@/lib/payments";
import { verifyAndSettlePayment } from "@/lib/payments/settlement";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-paystack-signature");

  try {
    const provider = getPaymentProvider("paystack");
    const event = await provider.parseWebhookEvent(rawBody, signature);
    const admin = createAdminSupabaseClient();

    const { error: eventErr } = await admin.from("payment_events").insert({
      provider: "paystack",
      provider_event_id: event.eventId,
      event_type: event.eventType,
      payload: event.rawPayload,
    });

    const duplicate = eventErr?.code === "23505";
    if (eventErr && !duplicate) {
      return NextResponse.json(
        { error: "Paystack event could not be recorded." },
        { status: 500 }
      );
    }

    if (event.paid && event.providerReference) {
      const settlement = await verifyAndSettlePayment({
        provider: "paystack",
        providerReference: event.providerReference,
        actorId: null,
      });
      if (!settlement.ok) {
        return NextResponse.json(
          { error: settlement.error ?? "Paystack payment settlement failed." },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({ received: true, duplicate });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook verification failed." },
      { status: 400 }
    );
  }
}
