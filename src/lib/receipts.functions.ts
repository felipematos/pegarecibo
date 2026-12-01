import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { readReceipt, saveReceipt } from "./receipts.server";

export const extractReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ fileName: z.string().max(300), filePath: z.string().max(300).optional(), fileType: z.string().max(100).optional(), images: z.array(z.string().startsWith("data:image/")).min(1).max(5) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { GatewayError } = await import("@lovable.dev/ai-gateway");
    try {
      const r = await readReceipt(data.images.map((url) => ({ kind: "image" as const, url })));
      const file =
        data.filePath && data.filePath.startsWith(`${context.userId}/`)
          ? { path: data.filePath, type: data.fileType ?? "" }
          : undefined;
      return { id: await saveReceipt(context.supabase, context.userId, r, data.fileName, file) };
    } catch (e) {
      console.error(e);
      if (e instanceof GatewayError) throw new Error("Não foi possível ler o recibo agora. Tente novamente.");
      throw e;
    }
  });

export const getTelegramLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing } = await supabaseAdmin
      .from("telegram_links").select("link_code, chat_id").eq("user_id", context.userId).maybeSingle();
    let row = existing;
    if (!row) {
      const code = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
      const { data, error } = await supabaseAdmin
        .from("telegram_links").insert({ user_id: context.userId, link_code: code }).select("link_code, chat_id").single();
      if (error) throw new Error(error.message);
      row = data;
    }
    const { getBotUsername } = await import("./telegram.server");
    return { code: row.link_code, linked: row.chat_id != null, bot: await getBotUsername() };
  });
