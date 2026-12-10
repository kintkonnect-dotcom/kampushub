import { GoogleGenAI } from "@google/genai";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { formatNaira } from "@/lib/utils";

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

export async function generateListingDescriptionDraft(input: {
  title: string;
  category: string;
  condition: string;
  priceNaira: number;
  keyFacts: string;
}): Promise<{ draft: string; aiGenerated: boolean; warning?: string }> {
  const ai = getGeminiClient();

  if (!ai) {
    return {
      draft: `${input.title} (${input.condition.replace("_", " ")}) in ${input.category}. Key details: ${input.keyFacts}. Listed at ₦${input.priceNaira.toLocaleString("en-NG")}. Please review and edit before publishing.`,
      aiGenerated: false,
      warning: "GEMINI_API_KEY is not configured. Provided a structured template draft instead.",
    };
  }

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        `You are helping a Nigerian university student write an honest marketplace product description for KAMPUSHUB.
Write a concise, clear, trustworthy 3-5 sentence description using ONLY the facts provided below.
CRITICAL RULES:
- Do NOT invent condition, price, quantity, warranty, battery life, specifications, or availability that were not provided.
- Keep the stated price (₦${input.priceNaira.toLocaleString("en-NG")}) and condition (${input.condition.replace("_", " ")}) accurate.
- Return plain text only (no markdown headings).

Listing Input:
- Title: ${input.title}
- Category: ${input.category}
- Condition: ${input.condition}
- Price: ₦${input.priceNaira.toLocaleString("en-NG")}
- Seller-provided facts: ${input.keyFacts}`,
      ],
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error("Empty Gemini response");
    }

    return { draft: text, aiGenerated: true };
  } catch {
    return {
      draft: `${input.title} — Condition: ${input.condition.replace("_", " ")}. ${input.keyFacts}. Price: ₦${input.priceNaira.toLocaleString("en-NG")}.`,
      aiGenerated: false,
      warning: "Gemini request failed; generated a safe fallback draft so you can still publish.",
    };
  }
}

export interface GroundedMatch {
  kind: "product" | "service" | "property";
  id: string;
  title: string;
  priceDisplay: string;
  locationOrCampus: string;
  href: string;
}

export async function askCampusAssistant(query: string): Promise<{
  answer: string;
  matches: GroundedMatch[];
  aiPowered: boolean;
}> {
  const supabase = await createServerSupabaseClient();
  const terms = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 5);

  // Retrieve real database records before making any recommendations
  const [{ data: products }, { data: services }, { data: properties }] = await Promise.all([
    supabase
      .from("products")
      .select("id, title, description, price_kobo, condition, quantity, university:universities(short_name)")
      .eq("status", "active")
      .gt("quantity", 0)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("services")
      .select("id, title, description, price_min_kobo, price_max_kobo, university:universities(short_name)")
      .eq("status", "active")
      .eq("is_available", true)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("properties")
      .select("id, title, description, location, rent_kobo, property_type, university:universities(short_name)")
      .eq("availability_status", "available")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const scoreMatch = (text: string) => {
    if (terms.length === 0) return 1;
    const lower = text.toLowerCase();
    return terms.reduce((acc, term) => (lower.includes(term) ? acc + 1 : acc), 0);
  };

  const matchedProducts: GroundedMatch[] = (products ?? [])
    .map((p) => ({
      item: p,
      score: scoreMatch(`${p.title} ${p.description} ${p.condition}`),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ item }) => {
      const uni = Array.isArray(item.university) ? item.university[0] : item.university;
      return {
        kind: "product" as const,
        id: item.id,
        title: item.title,
        priceDisplay: formatNaira(item.price_kobo),
        locationOrCampus: uni?.short_name ?? "Campus",
        href: `/marketplace/${item.id}`,
      };
    });

  const matchedServices: GroundedMatch[] = (services ?? [])
    .map((s) => ({
      item: s,
      score: scoreMatch(`${s.title} ${s.description}`),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ item }) => {
      const uni = Array.isArray(item.university) ? item.university[0] : item.university;
      return {
        kind: "service" as const,
        id: item.id,
        title: item.title,
        priceDisplay: item.price_max_kobo
          ? `${formatNaira(item.price_min_kobo)} - ${formatNaira(item.price_max_kobo)}`
          : `From ${formatNaira(item.price_min_kobo)}`,
        locationOrCampus: uni?.short_name ?? "Campus",
        href: `/services/${item.id}`,
      };
    });

  const matchedProperties: GroundedMatch[] = (properties ?? [])
    .map((pr) => ({
      item: pr,
      score: scoreMatch(`${pr.title} ${pr.description} ${pr.location} ${pr.property_type}`),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ item }) => {
      const uni = Array.isArray(item.university) ? item.university[0] : item.university;
      return {
        kind: "property" as const,
        id: item.id,
        title: item.title,
        priceDisplay: formatNaira(item.rent_kobo),
        locationOrCampus: `${item.location} (${uni?.short_name ?? "Campus"})`,
        href: `/accommodation/${item.id}`,
      };
    });

  const matches = [...matchedProducts, ...matchedServices, ...matchedProperties];
  const ai = getGeminiClient();

  if (!ai) {
    if (matches.length === 0) {
      return {
        answer:
          "No matching active products, services, or accommodation listings were found in the KAMPUSHUB database for your query. Try broader keywords or browse the Marketplace, Services, and Accommodation tabs directly.",
        matches: [],
        aiPowered: false,
      };
    }

    return {
      answer: `Found ${matches.length} matching live listing(s) in KAMPUSHUB based on your search. Select any card below to view full details or start a negotiation.`,
      matches,
      aiPowered: false,
    };
  }

  try {
    const contextJson = JSON.stringify(matches);
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        `You are the KAMPUSHUB Campus Assistant helping students and university staff find real listings and understand how KAMPUSHUB works.
STRICT ANTI-HALLUCINATION RULES:
- Recommend ONLY listings present in the JSON list below.
- Never invent products, sellers, service providers, accommodation, prices, availability, ratings, or transaction statuses.
- If the JSON list is empty and the user asked for listings, state clearly that no matching listings were found in the database.
- If the user asks how KAMPUSHUB works (negotiation, Stripe test checkout, Delivery PIN, Delivery-Confirmed Earnings Release, inspections), explain accurately and concisely.

User question: ${query}
Retrieved database listings (JSON): ${contextJson}`,
      ],
    });

    return {
      answer:
        response.text?.trim() ||
        "Here are the matching listings retrieved from KAMPUSHUB.",
      matches,
      aiPowered: true,
    };
  } catch {
    return {
      answer:
        matches.length > 0
          ? `Found ${matches.length} matching listing(s) in the database (AI summary unavailable right now).`
          : "No matching listings found in KAMPUSHUB for that query.",
      matches,
      aiPowered: false,
    };
  }
}
