// Central policy. Enforcement is controlled by PLAN_ENFORCEMENT.
export type Plan = 'FREE' | 'PRO';
export type Grant = { startsAt: Date; expiresAt: Date; revokedAt: Date | null };
export const policy = {
  vocabulary: { window: 'inventory', FREE: 500, PRO: 10000 },
  sets: { window: 'inventory', FREE: 10, PRO: 200 },
  reading: { window: 'day', FREE: 2, PRO: 20 },
  dialogue: { window: 'day', FREE: 1, PRO: 10 },
  explanation: { window: 'day', FREE: 5, PRO: 50 },
  tts: { window: 'day', FREE: 2, PRO: 20 },
  writingSpeaking: { window: 'week', FREE: 2, PRO: 20 },
  analytics: { window: 'historyDays', FREE: 7, PRO: null },
} as const;
type Feature = keyof typeof policy;
export function planAt(grant: Grant | null, now: Date): Plan {
  return grant &&
    grant.startsAt <= now &&
    now < grant.expiresAt &&
    (!grant.revokedAt || now < grant.revokedAt)
    ? 'PRO'
    : 'FREE';
}
export function entitlement(
  plan: Plan,
  feature: Feature,
  used = 0,
  reserved = 0,
) {
  if (
    ![used, reserved, used + reserved].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    )
  )
    throw new RangeError('Invalid usage');
  const rule = policy[feature],
    limit = rule[plan];
  return {
    feature,
    window: rule.window,
    limit,
    remaining:
      limit === null || rule.window === 'historyDays'
        ? null
        : Math.max(0, limit - used - reserved),
  };
}
export type EntitlementDto = ReturnType<typeof entitlement>;
