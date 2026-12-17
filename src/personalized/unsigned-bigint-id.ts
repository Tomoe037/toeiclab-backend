const MAX_UNSIGNED_BIGINT = 18_446_744_073_709_551_615n;

export function isUnsignedBigIntId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[1-9][0-9]{0,19}$/.test(value) &&
    BigInt(value) <= MAX_UNSIGNED_BIGINT
  );
}
