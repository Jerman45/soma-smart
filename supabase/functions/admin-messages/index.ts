// admin-messages: list contact messages and update their status (admin-only).
import { json, errorResponse } from "../_shared/util.ts";
import { makeServiceClient } from "../_shared/db.ts";
import { extractSessionToken, validateSessionWithConfig } from "../_shared/session.ts";
import { corsOrigin, corsHeaders, optionsResponse, originNotAllowedResponse } from "../_shared/cors.ts";

Deno.serve(async (req: Request) => {
  const origin = corsOrigin(req);
  const headers = corsHeaders(origin);

  if (req.method === "OPTIONS") return optionsResponse(origin);
  if (!origin) return originNotAllowedResponse();
  if (req.method !== "POST") return errorResponse(405, "method_not_allowed", headers);

  const admin = await makeServiceClient();
  const token = extractSessionToken(req);
  const sess = await validateSessionWithConfig(token, {
    select: async (table: string, columns: string, options?: any) => {
      let q = admin.from(table).select(columns);
      if (options?.token_hash) q = q.eq("token_hash", options.token_hash);
      if (options?.id) q = q.eq("id", options.id);
      const { data, error } = await q;
      return { data: data ?? null, error: error ?? null };
    },
  });
  if (!sess.ok) return errorResponse(401, "unauthorized", headers);

  let body: any;
  try { body = await req.json(); } catch { return errorResponse(400, "invalid_request", headers); }

  try {
    if (body?.action === "list") {
      const { data, error } = await admin.from("contact_messages").select("*").order("created_at", { ascending: false });
      if (error) return errorResponse(500, "read_failed", headers);
      return json({ ok: true, messages: data }, 200, headers);
    }
    if (body?.action === "set_status") {
      if (typeof body.id !== "string") return errorResponse(400, "id_required", headers);
      const status = body.status;
      if (!["new", "reviewing", "resolved"].includes(status)) return errorResponse(400, "invalid_status", headers);
      const { data, error } = await admin.from("contact_messages").update({ status }).eq("id", body.id).select("id").maybeSingle();
      if (error) return errorResponse(400, "update_failed", headers);
      if (!data) return errorResponse(404, "not_found", headers);
      return json({ ok: true, id: data.id }, 200, headers);
    }
    return errorResponse(400, "invalid_action", headers);
  } catch {
    return errorResponse(500, "server_error", headers);
  }
});
