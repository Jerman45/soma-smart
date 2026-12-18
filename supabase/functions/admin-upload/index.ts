// admin-upload: store a document/cover file to the private buckets using the
// service role AFTER validating the administrator session and the file.
// The browser uploads here; this function proxies to Storage server-side so the
// service-role key never reaches the browser and RLS stays enforced for direct clients.
import { json, errorResponse, getClientIpHash } from "../_shared/util.ts";
import { makeServiceClient } from "../_shared/db.ts";
import { extractSessionToken, validateSessionWithConfig } from "../_shared/session.ts";
import { corsOrigin, corsHeaders, optionsResponse, originNotAllowedResponse } from "../_shared/cors.ts";

const MAX_DOC_BYTES = 50 * 1024 * 1024;
const MAX_COVER_BYTES = 5 * 1024 * 1024;
const ALLOWED_DOC_MIME = new Set(["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.presentationml.presentation"]);
const ALLOWED_COVER_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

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

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return errorResponse(400, "invalid_request", headers);
  }
  const bucket = form.get("bucket") === "covers" ? "covers" : "documents";
  const file = form.get("file");
  if (!(file instanceof File)) return errorResponse(400, "file_required", headers);

  const maxBytes = bucket === "covers" ? MAX_COVER_BYTES : MAX_DOC_BYTES;
  const allowedMime = bucket === "covers" ? ALLOWED_COVER_MIME : ALLOWED_DOC_MIME;
  if (file.size <= 0 || file.size > maxBytes) return errorResponse(413, "file_too_large", headers);
  if (!allowedMime.has(file.type)) return errorResponse(415, "unsupported_type", headers);

  // Build a storage path: <uuid>/<uuid>.<ext>
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  const id = crypto.randomUUID();
  const path = `${id}/${crypto.randomUUID()}.${ext}`;

  const { error: uploadErr } = await admin.storage.from(bucket).upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (uploadErr) return errorResponse(500, "upload_failed", headers);

  return json({ ok: true, bucket, path }, 201, headers);
});
