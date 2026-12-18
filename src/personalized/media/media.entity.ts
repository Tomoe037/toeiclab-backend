import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { GeneratedContent } from '../contents/content.entity';
import type { GeneratedMediaMetadata } from './media.types';

@Entity('generated_media')
export class GeneratedMedia {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  declare id: string;

  @Column({ type: 'bigint', unsigned: true })
  declare content_id: string;

  @Column({ type: 'bigint', unsigned: true, nullable: true })
  declare question_id: string | null;

  @Column({
    type: 'enum',
    enum: ['audio', 'image', 'video', 'subtitle'],
  })
  declare type: 'audio' | 'image' | 'video' | 'subtitle';

  @Column({ type: 'varchar', length: 80 })
  declare role: string;

  @Column({ type: 'text' })
  declare url: string;

  @Column({ type: 'json', nullable: true })
  declare metadata: GeneratedMediaMetadata | null;

  @CreateDateColumn({ type: 'datetime' })
  declare created_at: Date;

  @ManyToOne(() => GeneratedContent, { nullable: false })
  @JoinColumn({ name: 'content_id' })
  declare content: GeneratedContent;
}
