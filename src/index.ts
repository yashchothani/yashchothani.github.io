const MAX_BODY_BYTES = 8 * 1024;
const SUPPORT_EMAIL = "emberbytestudios6@gmail.com";
const SITE_ORIGIN = "https://zen-mahjong.emberbytestudios.workers.dev";
const FORMSUBMIT_ENDPOINT = `https://formsubmit.co/ajax/${SUPPORT_EMAIL}`;

const ALLOWED_CATEGORIES = new Set([
  "Feature Request",
  "Report a Bug",
  "Level / Difficulty Feedback",
  "Ads / Purchase Help",
  "General Question",
]);

interface QueryPayload {
  source?: unknown;
  category?: unknown;
  contact?: unknown;
  message?: unknown;
  app_version?: unknown;
  os?: unknown;
  layout_profile?: unknown;
  current_level?: unknown;
  language?: unknown;
  website_url?: unknown; // Honeypot field (must stay empty)
}

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Cache-Control": "no-store",
  };
}

function jsonResponse(data: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(),
    },
  });
}

async function readBoundedText(request: Request, maxBytes: number): Promise<string | null> {
  const lenHeader = request.headers.get("content-length");
  if (lenHeader !== null) {
    const parsedLen = Number(lenHeader);
    if (!Number.isFinite(parsedLen) || parsedLen > maxBytes) {
      return null;
    }
  }
  if (!request.body) {
    return "";
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function looksLikeEmail(str: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str);
}

async function forwardQueryToEmail(record: {
  ticket_id: string;
  received_at: string;
  source: string;
  category: string;
  contact: string;
  message: string;
  app_version: string;
  os: string;
  layout_profile: string;
  current_level: number | null;
  language: string;
  country: string;
}): Promise<{ forwarded: boolean; status: number; detail: string }> {
  const formBody: Record<string, string> = {
    _subject: `[Zen Mahjong #${record.ticket_id}] ${record.category}`,
    _template: "table",
    _captcha: "false",
    _url: `${SITE_ORIGIN}/support`,
    Ticket: record.ticket_id,
    Category: record.category,
    From: record.contact || "Anonymous Player",
    Message: record.message,
    Source: record.source,
    "App Version": record.app_version || "web",
    "Device / OS": record.os || "unknown",
    "Screen Profile": record.layout_profile || "unknown",
    "Current Level": record.current_level !== null ? String(record.current_level) : "N/A",
    Language: record.language || "en",
    Country: record.country,
    "Received (UTC)": record.received_at,
  };

  if (looksLikeEmail(record.contact)) {
    formBody.email = record.contact;
    formBody._replyto = record.contact;
  }

  try {
    const res = await fetch(FORMSUBMIT_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Origin: SITE_ORIGIN,
        Referer: `${SITE_ORIGIN}/support`,
        "User-Agent": "EmberByteStudios-ZenMahjong-SupportWorker/1.3",
      },
      body: JSON.stringify(formBody),
      signal: AbortSignal.timeout(28000),
    });

    const text = (await res.text()).slice(0, 300);
    return { forwarded: res.ok, status: res.status, detail: text };
  } catch (err) {
    return {
      forwarded: false,
      status: 0,
      detail: err instanceof Error ? err.message : "fetch_error",
    };
  }
}

export default {
  async fetch(request: Request, _env: unknown, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      return jsonResponse({
        ok: true,
        service: "zen-mahjong-support",
        studio: "EmberByte Studios",
        support_email: SUPPORT_EMAIL,
        version: "1.3.0",
      });
    }

    if (url.pathname === "/api/query") {
      if (request.method !== "POST") {
        return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
      }

      const rawBody = await readBoundedText(request, MAX_BODY_BYTES);
      if (rawBody === null) {
        return jsonResponse({ ok: false, error: "Request body too large" }, 413);
      }

      let payload: QueryPayload;
      try {
        payload = JSON.parse(rawBody) as QueryPayload;
      } catch {
        return jsonResponse({ ok: false, error: "Invalid JSON payload" }, 400);
      }

      // Honeypot spam guard
      if (sanitizeText(payload.website_url, 120).length > 0) {
        return jsonResponse({ ok: true, ticket_id: "EB-OK" }, 200);
      }

      const rawCategory = sanitizeText(payload.category, 64);
      const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : "General Question";
      const contact = sanitizeText(payload.contact, 120);
      const message = sanitizeText(payload.message, 1000);
      const source = sanitizeText(payload.source, 32) || "website";
      const appVersion = sanitizeText(payload.app_version, 24);
      const osName = sanitizeText(payload.os, 32);
      const layoutProfile = sanitizeText(payload.layout_profile, 32);
      const language = sanitizeText(payload.language, 16);
      const currentLevel = typeof payload.current_level === "number" ? payload.current_level : null;

      if (message.length < 5) {
        return jsonResponse(
          { ok: false, error: "Please write at least 5 characters so we know how to help." },
          400,
        );
      }

      const ticketId = `EB-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      const receivedAt = new Date().toISOString();
      const country = String(request.cf?.country ?? "unknown");

      const record = {
        ticket_id: ticketId,
        received_at: receivedAt,
        source,
        category,
        contact: contact || "anonymous",
        message,
        app_version: appVersion,
        os: osName,
        layout_profile: layoutProfile,
        current_level: currentLevel,
        language,
        country,
      };

      // Log immediately to Cloudflare Workers Logs (permanent searchable backup)
      console.log(
        JSON.stringify({
          event: "customer_query",
          ...record,
          support_email: SUPPORT_EMAIL,
        }),
      );

      // Forward straight to emberbytestudios6@gmail.com in background via ctx.waitUntil
      // so the player gets an instant response while FormSubmit completes SMTP delivery.
      ctx.waitUntil(
        forwardQueryToEmail(record).then((emailResult) => {
          console.log(
            JSON.stringify({
              event: "customer_query_email_result",
              ticket_id: ticketId,
              support_email: SUPPORT_EMAIL,
              email_forwarded: emailResult.forwarded,
              email_status: emailResult.status,
              email_detail: emailResult.detail,
            }),
          );
        }),
      );

      return jsonResponse({
        ok: true,
        ticket_id: ticketId,
        email_queued: true,
        message: `Thank you! Your query (#${ticketId}) has been sent to EmberByte Studios.`,
      });
    }

    return jsonResponse({ ok: false, error: "Not found" }, 404);
  },
};
