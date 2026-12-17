import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RetrievalModule } from '../retrieval/retrieval.module';
import { ContentController } from './contents/content.controller';
import { GeneratedContent } from './contents/content.entity';
import { ContentLlmProvider } from './contents/content-llm.provider';
import { ContentRepository } from './contents/content.repository';
import { ContentService } from './contents/content.service';
import { DevUserGuard } from './dev-user.guard';
import { PersonalizedController } from './personalized.controller';
import { LearningPlanEngine } from './sessions/learning-plan.engine';
import { SessionController } from './sessions/session.controller';
import {
  LearningSession,
  LearningSessionWord,
} from './sessions/session.entities';
import { SessionRepository } from './sessions/session.repository';
import { SessionService } from './sessions/session.service';
import { VocabularyAnalysisService } from './vocabulary-analysis.service';
import { VocabularyService } from './vocabulary.service';
import {
  VocabularyPartMapping,
  VocabularySet,
  VocabularyWord,
} from './vocabulary.entities';
import { VocabularyRepository } from './vocabulary.repository';

@Module({
  imports: [
    ConfigModule,
    RetrievalModule,
    TypeOrmModule.forFeature([
      VocabularySet,
      VocabularyWord,
      VocabularyPartMapping,
      LearningSession,
      LearningSessionWord,
      GeneratedContent,
    ]),
  ],
  controllers: [PersonalizedController, SessionController, ContentController],
  providers: [
    DevUserGuard,
    VocabularyService,
    VocabularyRepository,
    VocabularyAnalysisService,
    SessionRepository,
    SessionService,
    LearningPlanEngine,
    ContentRepository,
    ContentService,
    ContentLlmProvider,
  ],
})
export class PersonalizedModule {}
