import { createFileRoute } from "@tanstack/react-router";

type TgMessage = {
  chat: { id: number };
  text?: string;
  photo?: { file_id: string; file_size?: number }[];
  document?: { file_id: string; file_name?: string; mime_type?: string };
};

export const Route = createFileRoute("/api/public/telegram/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { webhookSecret, tg, downloadFile, toBase64 } = await import("@/lib/telegram.server");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { readReceipt, saveReceipt } = await import("@/lib/receipts.server");

        const expected = await webhookSecret();
        const got = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
        if (got.length !== expected.length || got !== expected) return new Response("Unauthorized", { status: 401 });

        const update = (await request.json()) as { update_id?: number; message?: TgMessage };
        if (typeof update.update_id !== "number") return Response.json({ ok: true });

        const { data: prior } = await supabaseAdmin
          .from("telegram_updates").select("processed_at").eq("update_id", update.update_id).maybeSingle();
        if (prior?.processed_at) return Response.json({ ok: true });
        if (!prior) {
          const { error } = await supabaseAdmin.from("telegram_updates").insert({ update_id: update.update_id, payload: update as never });
          if (error) return new Response("db error", { status: 500 });
        }
        const done = (error: string | null = null) =>
          supabaseAdmin.from("telegram_updates").update({ processed_at: new Date().toISOString(), error }).eq("update_id", update.update_id!);

        const msg = update.message;
        if (!msg) { await done(); return Response.json({ ok: true }); }
        const chatId = msg.chat.id;
        const reply = (text: string) => tg("sendMessage", { chat_id: chatId, text }).catch(console.error);

        const start = msg.text?.match(/^\/start\s+([a-z0-9]{6,32})/i);
        if (start) {
          const { data } = await supabaseAdmin.from("telegram_links").update({ chat_id: chatId }).eq("link_code", start[1]!).select("user_id");
          await reply(data?.length ? "✅ Conta ligada! Agora é só me enviar fotos ou PDFs de recibos." : "Código inválido. Gere um novo no app.");
          await done();
          return Response.json({ ok: true });
        }

        const { data: link } = await supabaseAdmin.from("telegram_links").select("user_id").eq("chat_id", chatId).maybeSingle();
        if (!link) {
          const code = crypto.randomUUID().replace(/-/g, "");
          await supabaseAdmin.from("telegram_pending").insert({ code, chat_id: chatId });
          const url = `${new URL(request.url).origin}/?tg=${code}`;
          await reply(`Olá! Eu leio seus recibos e organizo tudo numa planilha.\n\nPara começar, crie sua conta ou entre por este link (vale por 24 horas):\n${url}\n\nDepois disso é só me mandar fotos ou PDFs de recibos.`);
          await done();
          return Response.json({ ok: true });
        }

        const photo = msg.photo?.at(-1);
        const doc = msg.document;
        const isPdf = doc?.mime_type === "application/pdf";
        const isImgDoc = doc?.mime_type?.startsWith("image/");
        if (!photo && !isPdf && !isImgDoc) {
          const question = msg.text?.trim();
          if (!question || question.startsWith("/")) {
            await reply("Envie uma foto ou um PDF do recibo, ou me pergunte algo sobre seus recibos.");
            await done();
            return Response.json({ ok: true });
          }
          try {
            tg("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => {});
            const { answerQuestion } = await import("@/lib/telegram-agent.server");
            const { sendDocument } = await import("@/lib/telegram.server");
            const a = await answerQuestion(supabaseAdmin, link.user_id, question.slice(0, 2000));
            if (a.file) await sendDocument(chatId, a.file, a.reply.slice(0, 1000));
            else await reply(a.reply.slice(0, 4000));
            await done();
          } catch (e) {
            console.error(e);
            await reply("Não consegui responder agora. Tente de novo em instantes.");
            await done(e instanceof Error ? e.message : "error");
          }
          return Response.json({ ok: true });
        }

        try {
          const fileId = photo ? photo.file_id : doc!.file_id;
          const name = photo ? "telegram-foto.jpg" : (doc!.file_name ?? "recibo");
          const bytes = await downloadFile(fileId);
          const b64 = toBase64(bytes);
          const mime = photo ? "image/jpeg" : (doc!.mime_type ?? "application/octet-stream");
          const ext = isPdf ? "pdf" : mime.split("/")[1] ?? "jpg";
          const path = `${link.user_id}/${crypto.randomUUID()}.${ext}`;
          const up = await supabaseAdmin.storage.from("receipts").upload(path, bytes, { contentType: mime });
          if (up.error) console.error(up.error);
          const r = await readReceipt(
            isPdf
              ? [{ kind: "pdf", filename: name, dataUrl: `data:application/pdf;base64,${b64}` }]
              : [{ kind: "image", url: `data:${doc?.mime_type ?? "image/jpeg"};base64,${b64}` }],
          );
          await saveReceipt(supabaseAdmin, link.user_id, r, name, up.error ? undefined : { path, type: mime });
          const total = r.total == null ? "valor não identificado" : r.total.toLocaleString("pt-BR", { style: "currency", currency: r.currency || "BRL" });
          await reply(`🧾 Recibo salvo na planilha: ${r.merchant ?? "Estabelecimento"} — ${total}`);
          await done();
        } catch (e) {
          console.error(e);
          await reply("Não consegui ler esse recibo. Tente uma foto mais nítida.");
          await done(e instanceof Error ? e.message : "error");
        }
        return Response.json({ ok: true });
      },
    },
  },
});
