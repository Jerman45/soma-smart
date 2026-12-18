// Rate-limit helpers that call the SECURITY DEFINER RPCs created in Phase 1.
// The Edge Function never writes these tables directly; it calls the RPCs which
// enforce the per-IP advisory lock and the 5/15min -> 15min-lock policy.

export type RateResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

export async function checkAndRecordAttempt(
  db: { rpc: (fn: string, args: Record<string, unknown>) => Promise<any> },
  ipHash: string,
  success: boolean,
): Promise<RateResult> {
  const { data, error } = await db.rpc("admin_login_attempt", {
    p_ip_hash: ipHash,
    p_success: success,
  });
  if (error) return { allowed: false, retryAfterSeconds: 0 }; // fail closed
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { allowed: false, retryAfterSeconds: 0 };
  return row.allowed
    ? { allowed: true }
    : { allowed: false, retryAfterSeconds: Number(row.retry_after_seconds ?? 0) };
}

export async function resetAttempts(
  db: { rpc: (fn: string, args: Record<string, unknown>) => Promise<any> },
  ipHash: string,
): Promise<void> {
  // Best-effort reset; failures here should not mask an already-successful login.
  await db.rpc("admin_login_reset", { p_ip_hash: ipHash });
}
