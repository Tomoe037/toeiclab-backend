import type { QueryRunner } from 'typeorm';
import { InitialToeicSchema1797552000000 } from './migrations/1797552000000-InitialToeicSchema';

describe('InitialToeicSchema offline checks', () => {
  const migration = new InitialToeicSchema1797552000000();

  it('rejects a populated schema before issuing DDL', async () => {
    const query = jest
      .fn()
      .mockResolvedValue([{ TABLE_NAME: 'vocabulary_sets' }]);
    await expect(
      migration.up({ query } as unknown as QueryRunner),
    ).rejects.toThrow('empty database');
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('keeps the complete baseline in foreign key order', async () => {
    const tables = new Set<string>();
    let keys = 0;
    const query = (sql: string) => {
      if (sql.startsWith('SELECT TABLE_NAME')) return Promise.resolve([]);
      const name = /^CREATE TABLE `(\w+)`/.exec(sql)?.[1];
      if (!name) throw new Error('Unexpected baseline statement');
      for (const [, parent] of sql.matchAll(/REFERENCES `(\w+)`/g)) {
        expect(tables.has(parent)).toBe(true);
        keys++;
      }
      expect(sql).toContain(
        'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci',
      );
      if (name === 'vocabulary_words')
        expect(sql).toContain('`topic` varchar(120) DEFAULT NULL');
      tables.add(name);
      return Promise.resolve([]);
    };
    await migration.up({ query } as unknown as QueryRunner);
    expect(tables.size).toBe(11);
    expect(keys).toBe(13);
  });

  it('blocks destructive rollback', () => {
    expect(() => migration.down()).toThrow('rollback is disabled');
  });
});
