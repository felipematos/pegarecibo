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

export const claimTelegram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ code: z.string().regex(/^[a-f0-9]{32}$/) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { data: p } = await supabaseAdmin
      .from("telegram_pending").select("chat_id").eq("code", data.code).gte("created_at", since).maybeSingle();
    if (!p) return { ok: false as const };
    // Free this chat from any other account, then link it to the signed-in user.
    await supabaseAdmin.from("telegram_links").update({ chat_id: null }).eq("chat_id", p.chat_id).neq("user_id", context.userId);
    const { data: existing } = await supabaseAdmin.from("telegram_links").select("user_id").eq("user_id", context.userId).maybeSingle();
    const res = existing
      ? await supabaseAdmin.from("telegram_links").update({ chat_id: p.chat_id }).eq("user_id", context.userId)
      : await supabaseAdmin.from("telegram_links").insert({
          user_id: context.userId, chat_id: p.chat_id, link_code: crypto.randomUUID().replace(/-/g, "").slice(0, 12),
        });
    if (res.error) throw new Error(res.error.message);
    await supabaseAdmin.from("telegram_pending").delete().eq("code", data.code);
    const { tg } = await import("./telegram.server");
    await tg("sendMessage", { chat_id: p.chat_id, text: "✅ Conta ligada! Agora é só me enviar fotos ou PDFs de recibos, ou me perguntar sobre eles." }).catch(console.error);
    return { ok: true as const };
  });
