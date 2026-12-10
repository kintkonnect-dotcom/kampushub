import { NextResponse } from "next/server";
import { getApiAuthContext } from "@/lib/auth/api";
import { verifyAndSettlePayment } from "@/lib/payments/settlement";
import type { SupportedPaymentProvider } from "@/lib/payments/types";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const auth = await getApiAuthContext();
  if (auth.errorResponse) return auth.errorResponse;
  const { ctx } = auth;

  let body: { provider?: SupportedPaymentProvider; reference?: string };
  try {
    body = (await request.json()) as { provider?: SupportedPaymentProvider; reference?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.reference || (body.provider !== "paystack" && body.provider !== "stripe")) {
    return NextResponse.json(
      { error: "Provide valid payment provider and reference." },
      { status: 400 }
    );
  }

  const admin = createAdminSupabaseClient();
  const { data: payment, error: paymentError } = await admin
    .from("payments")
    .select("user_id, provider")
    .eq("provider_reference", body.reference)
    .maybeSingle();

  if (paymentError) {
    return NextResponse.json({ error: paymentError.message }, { status: 500 });
  }
  if (
    !payment ||
    (payment.user_id !== ctx.userId && !ctx.roles.includes("admin"))
  ) {
    return NextResponse.json({ error: "Payment not found." }, { status: 404 });
  }
  if (payment.provider !== body.provider) {
    return NextResponse.json(
      { error: "Payment provider does not match the recorded transaction." },
      { status: 400 }
    );
  }

  try {
    const result = await verifyAndSettlePayment({
      provider: body.provider,
      providerReference: body.reference,
      actorId: ctx.userId,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Payment verification failed." },
      { status: 500 }
    );
  }
}
