import { entitlement, planAt } from './entitlement.policy';
describe('draft entitlement policy', () => {
  const now = new Date(100);
  const grant = { startsAt: now, expiresAt: new Date(200), revokedAt: null };
  it('defaults to FREE', () => expect(planAt(null, now)).toBe('FREE'));
  it('starts inclusively and expires exclusively', () => {
    expect(planAt(grant, now)).toBe('PRO');
    expect(planAt(grant, new Date(200))).toBe('FREE');
    expect(planAt(grant, new Date(99))).toBe('FREE');
  });
  it('ends access on revocation', () =>
    expect(planAt({ ...grant, revokedAt: now }, now)).toBe('FREE'));
  it('includes reservations', () =>
    expect(entitlement('FREE', 'reading', 1, 1).remaining).toBe(0));
  it('clamps excess after downgrade', () =>
    expect(entitlement('FREE', 'vocabulary', 501).remaining).toBe(0));
  it('keeps retention separate from visibility', () => {
    expect(entitlement('PRO', 'analytics').limit).toBeNull();
    expect(entitlement('FREE', 'analytics').limit).toBe(7);
  });
  it('rejects negative usage', () =>
    expect(() => entitlement('PRO', 'tts', -1)).toThrow());
});
