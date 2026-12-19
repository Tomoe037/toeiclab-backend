import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { VocabularySet, VocabularyWord } from '../vocabulary.entities';
import type { LearningPlanConfigDto } from './session.dto';
import type {
  ActivityType,
  LearningPlanProposal,
  PlannedActivity,
  SessionMode,
  SessionStatus,
  SessionWordRole,
} from './session.types';

export type SessionSettings = {
  recommendation?: Record<string, unknown>;
  roadmapType: 'personalized';
  title: string;
  planTitle: string;
  status: SessionStatus;
  currentActivityType: ActivityType;
  lastStudiedAt: string;
  activities: PlannedActivity[];
  config?: LearningPlanConfigDto;
  planProposal?: LearningPlanProposal;
};

@Entity('learning_sessions')
export class LearningSession {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  declare id: string;

  @Column({ type: 'bigint', unsigned: true })
  declare user_id: string;

  @Column({ type: 'bigint', unsigned: true })
  declare set_id: string;

  @Column({ type: 'enum', enum: ['smart', 'custom'], default: 'smart' })
  declare mode: SessionMode;

  @Column({ type: 'json' })
  declare settings: Partial<SessionSettings>;

  @Column({
    type: 'enum',
    enum: ['draft', 'generating', 'ready', 'failed', 'completed'],
    default: 'draft',
  })
  declare status: 'draft' | 'generating' | 'ready' | 'failed' | 'completed';

  @CreateDateColumn({ type: 'datetime' })
  declare created_at: Date;

  @ManyToOne(() => VocabularySet, { nullable: false })
  @JoinColumn({ name: 'set_id' })
  declare set: VocabularySet;

  @OneToMany(() => LearningSessionWord, (link) => link.session)
  declare word_links: LearningSessionWord[];
}

@Entity('learning_session_words')
export class LearningSessionWord {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  declare id: string;

  @Column({ type: 'bigint', unsigned: true })
  declare session_id: string;

  @Column({ type: 'bigint', unsigned: true })
  declare word_id: string;

  @Column({ type: 'enum', enum: ['target', 'review'] })
  declare role: SessionWordRole;

  @CreateDateColumn({ type: 'datetime' })
  declare created_at: Date;

  @ManyToOne(() => LearningSession, (session) => session.word_links, {
    nullable: false,
  })
  @JoinColumn({ name: 'session_id' })
  declare session: LearningSession;

  @ManyToOne(() => VocabularyWord, { nullable: false })
  @JoinColumn({ name: 'word_id' })
  declare word: VocabularyWord | null;
}
