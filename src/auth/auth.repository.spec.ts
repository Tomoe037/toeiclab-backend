import type { DataSource } from 'typeorm';
import { AuthRepository } from './auth.repository';
import { AuthIdentity, User } from './auth.entities';

function fixture(owners: unknown[]) {
  const manager = {
    query: jest.fn().mockResolvedValue(owners),
    insert: jest.fn(),
  };
  const db = {
    transaction: (run: (m: typeof manager) => Promise<unknown>) => run(manager),
  };
  return { manager, repo: new AuthRepository(db as unknown as DataSource) };
}

describe('Account ownership boundary', () => {
  it('does not create any account when a candidate ID already owns legacy data', async () => {
    const { manager, repo } = fixture([{ user_id: '1' }]);
    await expect(
      repo.register('a@example.test', null, 'fixture'),
    ).rejects.toMatchObject({ status: 503 });
    expect(manager.query).toHaveBeenCalledWith(
      expect.stringMatching(/vocabulary_sets.*learning_sessions/),
      expect.any(Array),
    );
    expect(manager.insert).not.toHaveBeenCalled();
  });

  it('creates only USER and a matching LOCAL identity in the same transaction', async () => {
    const { manager, repo } = fixture([]);
    const user = await repo.register('a@example.test', null, 'fixture');
    expect(user.id).toMatch(/^[1-9]\d*$/);
    expect(manager.insert).toHaveBeenNthCalledWith(1, User, {
      id: user.id,
      email: user.email,
      role: 'USER',
      status: 'ACTIVE',
      displayName: null,
    });
    expect(manager.insert).toHaveBeenNthCalledWith(2, AuthIdentity, {
      userId: user.id,
      provider: 'LOCAL',
      subject: user.email,
      passwordHash: 'fixture',
    });
  });
});
