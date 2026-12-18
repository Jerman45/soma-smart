// admin-resource: create/update/publish/unpublish/delete a resource (server-side,
// service-role). Validates the admin session and input; allows only permitted
// fields; attributes to the dedicated admin profile from the session.
import { json, errorResponse } from "../_shared/util.ts";
import { makeServiceClient } from "../_shared/db.ts";
import { extractSessionToken, validateSessionWithConfig } from "../_shared/session.ts";
import { corsOrigin, corsHeaders, optionsResponse, originNotAllowedResponse } from "../_shared/cors.ts";

const ACADEMIC_LEVELS = ["Ordinary Level (O-Level)", "Advanced Level (A-Level)"];
const CLASS_LEVELS = ["Form I", "Form II", "Form III", "Form IV", "Form V", "Form VI"];
const FORMATS = ["pdf", "docx", "pptx"];
const STATUSES = ["draft", "published"];

function bad(msg: string, headers: HeadersInit) {
  return errorResponse(400, msg, headers);
}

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
  const adminProfileId = sess.session.admin_profile_id;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return errorResponse(400, "invalid_request", headers);
  }
  const action = body?.action; // create | update | set_published | delete
  const id = typeof body?.id === "string" ? body.id : null;

  try {
    if (action === "create") {
      const b = body;
      if (!b.title || typeof b.title !== "string" || b.title.length < 1 || b.title.length > 180) return bad("invalid_title", headers);
      if (!ACADEMIC_LEVELS.includes(b.academic_level)) return bad("invalid_academic_level", headers);
      if (b.class_level != null && !CLASS_LEVELS.includes(b.class_level)) return bad("invalid_class_level", headers);
      if (!["pdf", "docx", "pptx"].includes(b.file_format)) return bad("invalid_file_format", headers);
      if (typeof b.file_path !== "string" || !b.file_path) return bad("invalid_file_path", headers);
      if (typeof b.file_size !== "number" || b.file_size <= 0 || b.file_size > 52428800) return bad("invalid_file_size", headers);

      const { data, error } = await admin.from("resources").insert({
        title: b.title.trim(),
        description: b.description ?? null,
        keywords: Array.isArray(b.keywords) ? b.keywords : [],
        category_id: b.category_id,
        subject_id: b.subject_id ?? null,
        academic_level: b.academic_level,
        class_level: b.class_level ?? null,
        academic_year: b.academic_year ?? null,
        author: b.author ?? null,
        publisher: b.publisher ?? null,
        cover_image_path: b.cover_image_path ?? null,
        file_path: b.file_path,
        file_format: b.file_format,
        file_size: b.file_size,
        status: b.status ?? "draft",
        uploaded_by: adminProfileId, // server-derived, not client-supplied
      }).select("id").single();
      if (error) return errorResponse(400, "create_failed", headers);
      return json({ ok: true, id: data.id }, 201, headers);
    }

    if (action === "update") {
      if (!id) return bad("id_required", headers);
      // Allowlist updatable fields.
      const patch: any = {};
      const b = body;
      if (b.title !== undefined) { if (typeof b.title !== "string" || b.title.length < 1 || b.title.length > 180) return bad("invalid_title", headers); patch.title = b.title.trim(); }
      if (b.description !== undefined) patch.description = b.description ?? null;
      if (b.keywords !== undefined) patch.keywords = Array.isArray(b.keywords) ? b.keywords : [];
      if (b.category_id !== undefined) patch.category_id = b.category_id;
      if (b.subject_id !== undefined) patch.subject_id = b.subject_id ?? null;
      if (b.academic_level !== undefined) { if (!ACADEMIC_LEVELS.includes(b.academic_level)) return bad("invalid_academic_level", headers); patch.academic_level = b.academic_level; }
      if (b.class_level !== undefined) { if (b.class_level != null && !CLASS_LEVELS.includes(b.class_level)) return bad("invalid_class_level", headers); patch.class_level = b.class_level; }
      if (b.academic_year !== undefined) patch.academic_year = b.academic_year ?? null;
      if (b.author !== undefined) patch.author = b.author ?? null;
      if (b.publisher !== undefined) patch.publisher = b.publisher ?? null;
      if (b.cover_image_path !== undefined) patch.cover_image_path = b.cover_image_path ?? null;
      if (b.file_path !== undefined) patch.file_path = b.file_path;
      if (b.file_format !== undefined) { if (!["pdf", "docx", "pptx"].includes(b.file_format)) return bad("invalid_file_format", headers); patch.file_format = b.file_format; }
      if (b.file_size !== undefined) { if (typeof b.file_size !== "number" || b.file_size <= 0 || b.file_size > 52428800) return bad("invalid_file_size", headers); patch.file_size = b.file_size; }
      if (b.status !== undefined) { if (!STATUSES.includes(b.status)) return bad("invalid_status", headers); patch.status = b.status; }
      patch.modified_by = adminProfileId;
      const { data, error } = await admin.from("resources").update(patch).eq("id", id).select("id").maybeSingle();
      if (error) return errorResponse(400, "update_failed", headers);
      return json({ ok: true, id }, 200, headers);
    }

    if (action === "set_published") {
      if (!id) return bad("id_required", headers);
      const published = body?.published === true;
      const { data, error } = await admin.from("resources")
        .update({ status: published ? "published" : "draft", modified_by: adminProfileId })
        .eq("id", id).select("id").maybeSingle();
      if (error) return errorResponse(400, "update_failed", headers);
      return json({ ok: true, id }, 200, headers);
    }

    if (action === "delete") {
      if (!id) return bad("id_required", headers);
      const { data: row, error: getErr } = await admin.from("resources").select("file_path, cover_image_path").eq("id", id).maybeSingle();
      if (getErr || !row) return errorResponse(404, "not_found");
      const { error: delErr } = await admin.from("resources").delete().eq("id", id);
      if (delErr) return errorResponse(400, "delete_failed", headers);
      // Best-effort storage cleanup (server-side).
      if (row.file_path) await admin.storage.from("documents").remove([row.file_path]);
      if (row.cover_image_path) await admin.storage.from("covers").remove([row.cover_image_path]);
      return json({ ok: true, id }, 200, headers);
    }

    return errorResponse(400, "invalid_action", headers);
  } catch (e) {
    return errorResponse(500, "server_error", headers);
  }
});
