// admin-dashboard: read-only aggregated admin stats (server-side, service-role).
import { json, errorResponse } from "../_shared/util.ts";
import { makeServiceClient } from "../_shared/db.ts";
import { extractSessionToken, validateSessionWithConfig } from "../_shared/session.ts";
import { corsOrigin, corsHeaders, optionsResponse, originNotAllowedResponse } from "../_shared/cors.ts";

Deno.serve(async (req: Request) => {
  const origin = corsOrigin(req);
  const headers = corsHeaders(origin);

  if (req.method === "OPTIONS") return optionsResponse(origin);
  if (!origin) return originNotAllowedResponse();
  if (req.method !== "GET") return errorResponse(405, "method_not_allowed", headers);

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

  try {
    const [resources, downloads] = await Promise.all([
      admin.from("resources").select("id, status", { count: "exact" }),
      admin.from("downloads").select("id", { count: "exact" }),
    ]);
    if (resources.error) return json({ ok: false, reason: "read_failed" }, 500, headers);

    const total = resources.count ?? 0;
    const published = (resources.data ?? []).filter((r: any) => r.status === "published").length;
    return json({
      ok: true,
      stats: {
        total_resources: total,
        published_resources: published,
        draft_resources: total - published,
        total_downloads: downloads.count ?? 0,
      },
    }, 200, headers);
  } catch {
    return json({ ok: false, reason: "server_error" }, 500, headers);
  }
});
