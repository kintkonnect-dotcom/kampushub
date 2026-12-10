import { NextResponse } from "next/server";
import {
  askCampusAssistant,
  generateListingDescriptionDraft,
} from "@/lib/ai/gemini";
import { getApiAuthContext } from "@/lib/auth/api";
import { isServerSupabaseConfigured } from "@/lib/supabase/server";
import { aiAssistantSchema, aiDraftSchema } from "@/lib/validations/schemas";

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  if (body.mode === "draft") {
    const auth = await getApiAuthContext();
    if (auth.errorResponse) return auth.errorResponse;

    const parsed = aiDraftSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.errors[0]?.message ?? "Invalid draft input." },
        { status: 400 }
      );
    }

    const result = await generateListingDescriptionDraft(parsed.data);
    return NextResponse.json(result);
  }

  // Campus assistant query (grounded against live database listings)
  if (!isServerSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const parsed = aiAssistantSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Enter a valid question." },
      { status: 400 }
    );
  }

  const result = await askCampusAssistant(parsed.data.query);
  return NextResponse.json(result);
}
