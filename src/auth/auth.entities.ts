import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { AccountRole } from './auth.contract';

abstract class AuditDates {
  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  declare createdAt: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  declare updatedAt: Date;
}
@Entity('users')
export class User extends AuditDates {
  @PrimaryColumn({ type: 'bigint', unsigned: true })
  declare id: string;
  @Column({
    type: 'varchar',
    length: 254,
    collation: 'utf8mb4_bin',
    unique: true,
  })
  declare email: string;
  @Column({
    name: 'display_name',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  declare displayName: string | null;
  @Column({ type: 'enum', enum: ['USER', 'ADMIN'], default: 'USER' })
  declare role: AccountRole;
  @Column({ type: 'enum', enum: ['ACTIVE', 'DISABLED'], default: 'ACTIVE' })
  declare status: 'ACTIVE' | 'DISABLED';
  @Column({ type: 'json', nullable: true })
  declare preferences: Record<string, unknown> | null;
  @Column({
    name: 'session_hash',
    type: 'binary',
    length: 32,
    nullable: true,
    unique: true,
    select: false,
  })
  declare sessionHash: Buffer | null;
  @Column({
    name: 'session_expires_at',
    type: 'datetime',
    precision: 3,
    nullable: true,
  })
  declare sessionExpiresAt: Date | null;
  @Column({
    name: 'last_seen_at',
    type: 'datetime',
    precision: 3,
    nullable: true,
  })
  declare lastSeenAt: Date | null;
}
@Entity('auth_identities')
@Index(['provider', 'subject'], { unique: true })
@Index(['userId', 'provider'], { unique: true })
export class AuthIdentity extends AuditDates {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  declare id: string;
  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  declare userId: string;
  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'user_id' })
  declare user: User;
  @Column({ type: 'varchar', length: 32 })
  declare provider: string;
  @Column({ type: 'varchar', length: 255, collation: 'utf8mb4_bin' })
  declare subject: string;
  @Column({
    name: 'password_hash',
    type: 'varchar',
    length: 255,
    nullable: true,
    select: false,
  })
  declare passwordHash: string | null;
}
