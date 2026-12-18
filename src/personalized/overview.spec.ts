import { BadRequestException } from '@nestjs/common';
import { overviewTimezone } from './overview.controller';

describe('overview timezone', () => {
  it('uses the local calendar by default', () => {
    expect(overviewTimezone({})).toBe('Asia/Ho_Chi_Minh');
    expect(overviewTimezone({ tz: 'America/New_York' })).toBe(
      'America/New_York',
    );
  });
  it.each([
    { userId: '9' },
    { tz: ['UTC', 'UTC'] },
    { tz: 'unknown' },
    { tz: '' },
  ])('rejects %j', (query) => {
    expect(() => overviewTimezone(query)).toThrow(BadRequestException);
  });
});
