import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { DataSource, QueryFailedError } from 'typeorm';
import { AuthIdentity, User } from './auth.entities';

@Injectable()
export class AuthRepository {
  constructor(private readonly db: DataSource) {}

  async register(
    email: string,
    displayName: string | null,
    passwordHash: string,
  ) {
    try {
      return await this.db.transaction(async (manager) => {
        // Never claim an existing development owner, even before ownership adoption.
        const id = randomBytes(8).readBigUInt64BE().toString();
        const owners: unknown = await manager.query(
          'SELECT user_id FROM vocabulary_sets WHERE user_id = ? UNION ALL SELECT user_id FROM learning_sessions WHERE user_id = ? LIMIT 1',
          [id, id],
        );
        if (id === '0' || !Array.isArray(owners) || owners.length)
          throw new ServiceUnavailableException();
        const user = {
          id,
          email,
          displayName,
          role: 'USER',
          status: 'ACTIVE',
        } as const;
        await manager.insert(User, user);
        await manager.insert(AuthIdentity, {
          userId: id,
          provider: 'LOCAL',
          subject: email,
          passwordHash,
        });
        return user;
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === 'ER_DUP_ENTRY'
      )
        throw new ConflictException('Email đã được đăng ký.');
      throw new ServiceUnavailableException('Không thể đăng ký lúc này.');
    }
  }

  localIdentity(email: string) {
    return this.db
      .getRepository(AuthIdentity)
      .createQueryBuilder('identity')
      .addSelect('identity.passwordHash')
      .innerJoinAndSelect('identity.user', 'account')
      .where('identity.provider = :provider AND identity.subject = :email', {
        provider: 'LOCAL',
        email,
      })
      .getOne();
  }

  async startSession(
    id: string,
    sessionHash: Buffer,
    now: Date,
    expires: Date,
  ) {
    const result = await this.db
      .getRepository(User)
      .update(
        { id, status: 'ACTIVE' },
        { sessionHash, sessionExpiresAt: expires, lastSeenAt: now },
      );
    return result.affected === 1;
  }

  findSession(sessionHash: Buffer) {
    return this.db.getRepository(User).findOneBy({ sessionHash });
  }

  async touch(id: string, sessionHash: Buffer, now: Date) {
    const result = await this.db
      .getRepository(User)
      .update({ id, sessionHash, status: 'ACTIVE' }, { lastSeenAt: now });
    return result.affected === 1;
  }

  async logout(id: string, sessionHash: Buffer) {
    await this.db
      .getRepository(User)
      .update(
        { id, sessionHash },
        { sessionHash: null, sessionExpiresAt: null, lastSeenAt: null },
      );
  }
}
