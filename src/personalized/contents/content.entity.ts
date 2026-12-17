import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { ToeicPart } from '../../retrieval/toeic-references';
import { LearningSession } from '../sessions/session.entities';
import type { GeneratedBody, ValidatedContent } from './content.types';

@Entity('generated_contents')
export class GeneratedContent {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  declare id: string;

  @Column({ type: 'bigint', unsigned: true })
  declare session_id: string;

  @Column({
    type: 'enum',
    enum: ['reading', 'dialogue', 'talk', 'shadowing', 'exercise', 'flashcard'],
  })
  declare type:
    'reading' | 'dialogue' | 'talk' | 'shadowing' | 'exercise' | 'flashcard';

  @Column({ type: 'tinyint', unsigned: true, nullable: true })
  declare part: ToeicPart | null;

  @Column({ type: 'varchar', length: 200 })
  declare title: string;

  @Column({ type: 'json' })
  declare body: GeneratedBody;

  @Column({ type: 'json', nullable: true })
  declare validation: ValidatedContent['validation'] | null;

  @CreateDateColumn({ type: 'datetime' })
  declare created_at: Date;

  @ManyToOne(() => LearningSession, { nullable: false })
  @JoinColumn({ name: 'session_id' })
  declare session: LearningSession;
}
