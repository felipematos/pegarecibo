import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["merchant", "tax_id", "date", "total", "currency", "payment_method", "category", "items"],
  properties: {
    merchant: { type: ["string", "null"] },
    tax_id: { type: ["string", "null"], description: "CNPJ/CPF do emissor" },
    date: { type: ["string", "null"], description: "YYYY-MM-DD" },
    total: { type: ["number", "null"] },
    currency: { type: "string", description: "ISO code, ex: BRL" },
    payment_method: { type: ["string", "null"] },
    category: { type: "string", description: "Alimentação, Transporte, Saúde, Mercado, Combustível, Hospedagem, Serviços, Outros" },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["description", "quantity", "amount"],
        properties: { description: { type: "string" }, quantity: { type: ["number", "null"] }, amount: { type: ["number", "null"] } },
      },
    },
  },
} as const;

export type ReceiptInput =
  | { kind: "image"; url: string }
  | { kind: "pdf"; filename: string; dataUrl: string };

export async function readReceipt(inputs: ReceiptInput[]) {
  const { streamResponse } = await import("@lovable.dev/ai-gateway");
  let text = "";
  const stream = await streamResponse({
    model: "openai/gpt-6-astra",
    reasoning: { effort: "low" },
    instructions:
      "Você lê recibos, notas fiscais e comprovantes brasileiros. Extraia os dados com precisão. Use null quando um campo não estiver legível. Valores numéricos sem símbolo de moeda.",
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text: "Extraia os dados deste recibo." },
          ...inputs.map((i) =>
            i.kind === "image"
              ? ({ type: "input_image", image_url: i.url, detail: "high" } as const)
              : ({ type: "input_file", filename: i.filename, file_data: i.dataUrl } as const),
          ),
        ],
      },
    ],
    text: { format: { type: "json_schema", name: "receipt", schema, strict: true } },
  });
  for await (const ev of stream) {
    if (ev.type === "response.output_text.delta") text += ev.delta;
  }
  return JSON.parse(text) as {
    merchant: string | null; tax_id: string | null; date: string | null; total: number | null;
    currency: string; payment_method: string | null; category: string; items: unknown[];
  };
}

export async function saveReceipt(
  client: SupabaseClient<Database>, userId: string, r: Awaited<ReturnType<typeof readReceipt>>, fileName: string,
  file?: { path: string; type: string },
) {
  const date = r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : null;
  const { toBrl } = await import("./fx");
  const fx = await toBrl(r.total, r.currency, date);
  const { data, error } = await client
    .from("receipts")
    .insert({
      ...(await (await import("./fx")).toBrl(r.total, r.currency, date)),
      ...fx,
      user_id: userId, merchant: r.merchant, tax_id: r.tax_id, receipt_date: date, total: r.total,
      currency: r.currency, payment_method: r.payment_method, category: r.category,
      items: r.items as never, file_name: fileName,
      file_path: file?.path ?? null, file_type: file?.type ?? null,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}
