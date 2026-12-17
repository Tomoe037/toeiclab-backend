import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { ToeicPart } from '../retrieval/toeic-references';

export type VocabularyLexicalDetails = {
  ipa_us: string | null;
  ipa_uk: string | null;
  extra_columns: Record<string, string>;
};

@Entity('vocabulary_sets')
export class VocabularySet {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  declare id: string;

  @Column({ type: 'bigint', unsigned: true })
  declare user_id: string;

  @Column({ type: 'varchar', length: 200 })
  declare title: string;

  @Column({ type: 'varchar', length: 120, nullable: true })
  declare topic: string | null;

  @Column({ type: 'enum', enum: ['manual', 'excel'], default: 'manual' })
  declare source: 'manual' | 'excel';

  @CreateDateColumn({ type: 'datetime' })
  declare created_at: Date;

  @OneToMany(() => VocabularyWord, (word) => word.set)
  declare words: VocabularyWord[];
}

@Entity('vocabulary_words')
export class VocabularyWord {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  declare id: string;

  @Column({ type: 'bigint', unsigned: true })
  declare set_id: string;

  @Column({ type: 'varchar', length: 200 })
  declare word: string;

  @Column({ type: 'text', nullable: true })
  declare meaning: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  declare ipa: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  declare word_type: string | null;

  @Column({ type: 'text', nullable: true })
  declare example: string | null;

  @Column({ type: 'json', nullable: true })
  declare lexical_details: Record<string, unknown> | null;

  @Column({
    type: 'enum',
    enum: ['pending', 'ready', 'failed'],
    default: 'pending',
  })
  declare analysis_status: 'pending' | 'ready' | 'failed';

  @CreateDateColumn({ type: 'datetime' })
  declare created_at: Date;

  @ManyToOne(() => VocabularySet, (set) => set.words, { nullable: false })
  @JoinColumn({ name: 'set_id' })
  declare set: VocabularySet;

  @OneToMany(() => VocabularyPartMapping, (mapping) => mapping.word)
  declare part_mappings: VocabularyPartMapping[];
}

@Entity('vocabulary_part_mappings')
export class VocabularyPartMapping {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  declare id: string;

  @Column({ type: 'bigint', unsigned: true })
  declare word_id: string;

  @Column({ type: 'tinyint', unsigned: true })
  declare part: ToeicPart;

  @Column({ type: 'tinyint', unsigned: true })
  declare relevance_score: number;

  @Column({ type: 'enum', enum: ['primary', 'secondary', 'low'] })
  declare priority: 'primary' | 'secondary' | 'low';

  @Column({ type: 'json', nullable: true })
  declare question_types: string[] | null;

  @Column({ type: 'text', nullable: true })
  declare reason: string | null;

  @CreateDateColumn({ type: 'datetime' })
  declare created_at: Date;

  @ManyToOne(() => VocabularyWord, (word) => word.part_mappings, {
    nullable: false,
  })
  @JoinColumn({ name: 'word_id' })
  declare word: VocabularyWord;
}
