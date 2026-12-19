import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { AdminGuard } from './admin.guard';
import { pageQuery } from './admin.service';

const ctx = (role?: string) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ account: role ? { role } : undefined }),
    }),
  }) as unknown as ExecutionContext;

describe('admin', () => {
  it('allows only ADMIN accounts', () => {
    const guard = new AdminGuard();
    expect(guard.canActivate(ctx('ADMIN'))).toBe(true);
    expect(() => guard.canActivate(ctx('USER'))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(ctx())).toThrow(ForbiddenException);
  });
  it('validates pagination and rejects unknown query keys', () => {
    expect(pageQuery({}, ['page', 'pageSize', 'q'])).toEqual({
      page: 1,
      pageSize: 20,
      q: '',
    });
    expect(
      pageQuery({ page: '2', pageSize: '100', q: ' a ' }, [
        'page',
        'pageSize',
        'q',
      ]),
    ).toEqual({ page: 2, pageSize: 100, q: 'a' });
    for (const bad of [
      { pageSize: '0' },
      { pageSize: '101' },
      { page: 'x' },
      { page: '-1' },
      { q: 'x'.repeat(101) },
      { extra: '1' },
    ])
      expect(() => pageQuery(bad, ['page', 'pageSize', 'q'])).toThrow();
  });
});
