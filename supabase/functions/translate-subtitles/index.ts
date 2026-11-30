// The Last Frame — Yapay zekâ ile altyazı çevirisi (Supabase Edge Function)
//
// Ne yapar?
//   Film ekleme aracı, bir altyazının satırlarını küçük parçalar hâlinde buraya gönderir.
//   Bu fonksiyon kullanıcının yönetici olduğunu kontrol eder, satırları Claude'a çevirtir ve
//   aynı sırada, aynı sayıda çevrilmiş satır döndürür. Zaman kodlarına hiç dokunulmaz
//   (onlar tarayıcıda kalır), bu yüzden altyazı senkronu bozulmaz.
//
// Gerekli Secret (Supabase panel > Edge Functions > Secrets):
//   ANTHROPIC_API_KEY   console.anthropic.com adresinden alınan API anahtarı
//
// İsteğe bağlı Secret:
//   TRANSLATE_MODEL     Kullanılacak model (varsayılan: claude-opus-5-5)

import Anthropic from "npm:@anthropic-ai/sdk@1.9.0";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

// Hedef dil olarak izin verilenler (kod -> ad)
const LANGUAGES: Record<string, string> = {
  tr: "Türkçe",
  en: "İngilizce",
  de: "Almanca",
  fr: "Fransızca",
  es: "İspanyolca",
  it: "İtalyanca",
};

const MAX_LINES = 150;        // tek istekte en fazla altyazı satırı
const MAX_LINE_CHARS = 600;   // tek satırda en fazla karakter

const SYSTEM_PROMPT = `Sen deneyimli bir film altyazısı çevirmenisin. Sana bir filmin altyazı satırları sırayla, numaralı bir liste olarak verilecek.

Her satırı hedef dile çevir:
- Doğal, akıcı ve konuşma diline uygun çevir; kelimesi kelimesine değil, anlamı ve tonu koruyarak.
- Altyazı olarak okunabilir kısalıkta tut; gereksiz uzatma.
- Satır içindeki satır sonlarını (\\n) koru.
- Özel isimleri (kişi, yer adları) çevirme.
- Ses ve müzik açıklamalarını ([müzik], (kapı çalar) gibi) hedef dilde aynı biçimde yaz.
- Satırlar birbirinin devamı olabilir; bağlamı bütün listeden anla, ama her satırı kendi yerinde çevir.
- Satırları birleştirme, bölme, atlama ya da sırasını değiştirme. Girdi kaç satırsa çıktı da o kadar satır olmalı.
- Zaten hedef dilde olan bir satırı olduğu gibi bırak.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Yalnızca POST." }, 405);

  // 1) Kullanıcı giriş yapmış ve yönetici mi?
  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } },
  );
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return json({ error: "Oturum bulunamadı, tekrar giriş yap." }, 401);

  const { data: isAdmin, error: adminErr } = await sb.rpc("is_admin");
  if (adminErr) return json({ error: "Yetki kontrolü başarısız: " + adminErr.message }, 500);
  if (!isAdmin) return json({ error: "Bu işlem için yönetici olmalısın." }, 403);

  // 2) Gelen veriyi doğrula
  let body: { lines?: unknown; target?: unknown; title?: unknown };
  try { body = await req.json(); } catch { return json({ error: "Geçersiz istek." }, 400); }

  const target = String(body.target || "tr");
  if (!LANGUAGES[target]) return json({ error: "Desteklenmeyen hedef dil: " + target }, 400);

  const lines = body.lines;
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > MAX_LINES ||
      !lines.every((l) => typeof l === "string" && l.length <= MAX_LINE_CHARS)) {
    return json({ error: `Satırlar 1–${MAX_LINES} adet ve her biri en fazla ${MAX_LINE_CHARS} karakter olmalı.` }, 400);
  }
  const title = typeof body.title === "string" ? body.title.slice(0, 120) : "";

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return json({ error: "ANTHROPIC_API_KEY ayarlanmamış (Supabase > Edge Functions > Secrets)." }, 500);

  // 3) Claude'a çevirt. Yanıt, satır sayısı kadar metin içeren bir JSON listesi olmak zorunda.
  const client = new Anthropic({ apiKey });
  const model = Deno.env.get("TRANSLATE_MODEL") || "claude-opus-5-5";
  const numbered = (lines as string[]).map((l, i) => `${i + 1}. ${JSON.stringify(l)}`).join("\n");

  try {
    const response = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",   // model bir isteği reddederse sunucu uygun bir modelle tekrar dener
      system: SYSTEM_PROMPT,
      output_config: {
        effort: "medium",
        format: {
          type: "json_schema",
          schema: {
            type: "object",
            properties: {
              translations: { type: "array", items: { type: "string" } },
            },
            required: ["translations"],
            additionalProperties: false,
          },
        },
      },
      messages: [{
        role: "user",
        content:
          (title ? `Film: ${title}\n` : "") +
          `Hedef dil: ${LANGUAGES[target]}\n` +
          `Satır sayısı: ${lines.length}\n\n` +
          `Satırlar (JSON metinleri olarak):\n${numbered}\n\n` +
          `"translations" listesine, aynı sırada tam olarak ${lines.length} çevrilmiş satır yaz.`,
      }],
    });

    if (response.stop_reason === "refusal") {
      return json({ error: "Yapay zekâ bu bölümü çevirmeyi reddetti." }, 422);
    }
    if (response.stop_reason === "max_tokens") {
      return json({ error: "Yanıt çok uzun oldu; daha küçük parçalarla tekrar dene." }, 422);
    }

    const textBlock = response.content.find((b) => b.type === "text");
    const parsed = textBlock && textBlock.type === "text" ? JSON.parse(textBlock.text) : null;
    const translations = parsed && Array.isArray(parsed.translations) ? parsed.translations : null;

    if (!translations || translations.length !== lines.length ||
        !translations.every((t: unknown) => typeof t === "string")) {
      return json({ error: "Çeviri satır sayısı tutmadı; bu parça tekrar denenmeli." }, 502);
    }

    return json({ translations, model: response.model });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      return json({ error: "Anthropic API anahtarı geçersiz." }, 500);
    }
    if (err instanceof Anthropic.RateLimitError) {
      return json({ error: "Çok fazla istek; biraz bekleyip tekrar dene." }, 429);
    }
    if (err instanceof Anthropic.APIError) {
      return json({ error: `Yapay zekâ servisi hatası (${err.status}): ${err.message}` }, 502);
    }
    if (err instanceof SyntaxError) {
      return json({ error: "Yapay zekâ yanıtı okunamadı; tekrar dene." }, 502);
    }
    return json({ error: "Beklenmeyen hata: " + String(err) }, 500);
  }
});
