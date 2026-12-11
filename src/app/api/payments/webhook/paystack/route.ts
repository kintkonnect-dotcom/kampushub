import { NextResponse } from "next/server";
import { getPaymentProvider } from "@/lib/payments";
import {
  recordUnsuccessfulPaymentOutcome,
  verifyAndSettlePayment,
} from "@/lib/payments/settlement";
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
      let settlement;
      try {
        settlement = await verifyAndSettlePayment({
          provider: "paystack",
          providerReference: event.providerReference,
          actorId: null,
        });
      } catch (error) {
        console.error("Paystack payment settlement threw an error", error);
        return NextResponse.json(
          { error: error instanceof Error ? error.message : "Paystack payment settlement failed." },
          { status: 500 }
        );
      }
      if (!settlement.ok) {
        return NextResponse.json(
          { error: settlement.error ?? "Paystack payment settlement failed." },
          { status: 500 }
        );
      }
    }
    if (event.outcome && event.providerReference) {
      let outcome;
      try {
        outcome = await recordUnsuccessfulPaymentOutcome({
          provider: "paystack",
          providerReference: event.providerReference,
          outcome: event.outcome,
        });
      } catch (error) {
        console.error("Paystack payment outcome recording threw an error", error);
        return NextResponse.json(
          { error: error instanceof Error ? error.message : "Paystack payment outcome could not be recorded." },
          { status: 500 }
        );
      }
      if (!outcome.ok) {
        return NextResponse.json(
          { error: outcome.error ?? "Paystack payment outcome could not be recorded." },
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
