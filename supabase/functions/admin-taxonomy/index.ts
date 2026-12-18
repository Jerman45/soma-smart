// admin-taxonomy: category and subject create/update/activate/deactivate/delete.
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
  const action = body?.action;
  const id = typeof body?.id === "string" ? body.id : null;

  try {
    if (action === "create_category") {
      if (typeof body.name !== "string" || body.name.trim().length < 1 || body.name.trim().length > 80) return errorResponse(400, "invalid_name", headers);
      const { data, error } = await admin.from("categories").insert({ name: body.name.trim(), description: body.description ?? null, icon: body.icon ?? null }).select("id").single();
      if (error) return errorResponse(400, "create_failed", headers);
      return json({ ok: true, id: data.id }, 201, headers);
    }
    if (action === "update_category") {
      if (!id) return errorResponse(400, "id_required");
      const patch: any = {};
      if (body.name !== undefined) { if (typeof body.name !== "string" || body.name.trim().length < 1 || body.name.trim().length > 80) return errorResponse(400, "invalid_name", headers); patch.name = body.name.trim(); }
      if (body.description !== undefined) patch.description = body.description ?? null;
      if (body.icon !== undefined) patch.icon = body.icon ?? null;
      if (body.is_active !== undefined) patch.is_active = !!body.is_active;
      const { error } = await admin.from("categories").update(patch).eq("id", id);
      if (error) return errorResponse(400, "update_failed", headers);
      return json({ ok: true, id });
    }
    if (action === "delete_category") {
      if (!id) return errorResponse(400, "id_required");
      const { error } = await admin.from("categories").delete().eq("id", id);
      if (error) return errorResponse(400, "delete_failed", headers); // likely still referenced
      return json({ ok: true, id });
    }

    if (action === "create_subject") {
      if (typeof body.name !== "string" || body.name.trim().length < 1 || body.name.trim().length > 100) return errorResponse(400, "invalid_name", headers);
      if (!["Ordinary Level (O-Level)", "Advanced Level (A-Level)"].includes(body.academicLevel)) return errorResponse(400, "invalid_academic_level", headers);
      const { data, error } = await admin.from("subjects").insert({ name: body.name.trim(), academic_level: body.academicLevel }).select("id").single();
      if (error) return errorResponse(400, "create_failed", headers);
      return json({ ok: true, id: data.id }, 201, headers);
    }
    if (action === "update_subject") {
      if (!id) return errorResponse(400, "id_required");
      const patch: any = {};
      if (body.name !== undefined) { if (typeof body.name !== "string" || body.name.trim().length < 1 || body.name.trim().length > 100) return errorResponse(400, "invalid_name", headers); patch.name = body.name.trim(); }
      if (body.academicLevel !== undefined) { if (!["Ordinary Level (O-Level)", "Advanced Level (A-Level)"].includes(body.academicLevel)) return errorResponse(400, "invalid_academic_level", headers); patch.academic_level = body.academicLevel; }
      if (body.is_active !== undefined) patch.is_active = !!body.is_active;
      const { error } = await admin.from("subjects").update(patch).eq("id", id);
      if (error) return errorResponse(400, "update_failed", headers);
      return json({ ok: true, id });
    }
    if (action === "delete_subject") {
      if (!id) return errorResponse(400, "id_required");
      const { error } = await admin.from("subjects").delete().eq("id", id);
      if (error) return errorResponse(400, "delete_failed", headers);
      return json({ ok: true, id });
    }

    return errorResponse(400, "invalid_action", headers);
  } catch {
    return errorResponse(500, "server_error", headers);
  }
});
