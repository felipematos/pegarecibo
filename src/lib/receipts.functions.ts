import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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

export const extractReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ fileName: z.string().max(300), images: z.array(z.string().startsWith("data:image/")).min(1).max(5) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { streamResponse, GatewayError } = await import("@lovable.dev/ai-gateway");
    let text = "";
    try {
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
              ...data.images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "high" as const })),
            ],
          },
        ],
        text: { format: { type: "json_schema", name: "receipt", schema, strict: true } },
      });
      for await (const ev of stream) {
        if (ev.type === "response.output_text.delta") text += ev.delta;
      }
    } catch (e) {
      console.error(e);
      if (e instanceof GatewayError) throw new Error("Não foi possível ler o recibo agora. Tente novamente.");
      throw e;
    }
    const r = JSON.parse(text) as {
      merchant: string | null; tax_id: string | null; date: string | null; total: number | null;
      currency: string; payment_method: string | null; category: string; items: unknown[];
    };
    const date = r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : null;
    const { data: row, error } = await context.supabase
      .from("receipts")
      .insert({
        user_id: context.userId, merchant: r.merchant, tax_id: r.tax_id, receipt_date: date, total: r.total,
        currency: r.currency, payment_method: r.payment_method, category: r.category,
        items: r.items as never, file_name: data.fileName,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return { id: row.id };
  });
