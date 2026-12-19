import { PreviewController, VocabularyPreview } from './vocabulary-preview';
import { ExamController } from './exam/exam.controller';
import { AdminController } from '../admin/admin.controller';
import { AdminGuard } from '../admin/admin.guard';
import { AdminService } from '../admin/admin.service';
import { AuditService } from '../admin/audit.service';
import { ContentCatalog } from '../admin/content/catalog.service';
import { AdminContentService } from '../admin/content/content.service';
import { AdminSchema } from '../admin/content/schema.service';
import { GrammarController } from './exam/grammar.controller';
import {
  SpeakingController,
  WritingController,
} from './skills/skills.controller';
import { SkillStore } from './skills/store';
import { ASSESSMENT_PROVIDER, NoAssessmentProvider } from './skills/assessment';
import { ExamStore } from './exam/store';
import { PracticeService, PracticeController } from './practice/practice';
import {
  SubscriptionController,
  SubscriptionService,
} from '../subscription/subscription.service';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RetrievalModule } from '../retrieval/retrieval.module';
import { AuthModule } from '../auth/auth.module';
import { ContentController } from './contents/content.controller';
import { GeneratedContent } from './contents/content.entity';
import { ContentLlmProvider } from './contents/content-llm.provider';
import { ContentRepository } from './contents/content.repository';
import { ContentService } from './contents/content.service';
import { DevUserGuard } from './dev-user.guard';
import {
  AUDIO_STORAGE,
  LocalAudioStorageService,
} from './media/audio-storage.service';
import { MediaController } from './media/media.controller';
import { GeneratedMedia } from './media/media.entity';
import { MediaRepository } from './media/media.repository';
import { MediaService } from './media/media.service';
import { selectTts, TTS_PROVIDER } from './media/tts.provider';
import { PersonalizedController } from './personalized.controller';
import { ReviewService } from './review/review.service';
import { ReviewController } from './review/review.controller';
import { ReviewReads } from './review/review.reads';
import { OnboardingController } from './onboarding/onboarding.controller';
import { OnboardingRepository } from './onboarding/onboarding.repository';
import { OnboardingService } from './onboarding/onboarding.service';
import { OverviewController, OverviewRepository } from './overview.controller';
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
    AuthModule,
    TypeOrmModule.forFeature([
      VocabularySet,
      VocabularyWord,
      VocabularyPartMapping,
      LearningSession,
      LearningSessionWord,
      GeneratedContent,
      GeneratedMedia,
    ]),
  ],
  controllers: [
    PreviewController,
    ExamController,
    GrammarController,
    AdminController,
    WritingController,
    SpeakingController,
    PracticeController,
    SubscriptionController,
    ReviewController,
    OnboardingController,
    OverviewController,
    PersonalizedController,
    SessionController,
    ContentController,
    MediaController,
  ],
  providers: [
    VocabularyPreview,
    ExamStore,
    AdminService,
    AuditService,
    ContentCatalog,
    AdminContentService,
    AdminSchema,
    AdminGuard,
    SkillStore,
    { provide: ASSESSMENT_PROVIDER, useClass: NoAssessmentProvider },
    PracticeService,
    SubscriptionService,
    ReviewService,
    ReviewReads,
    OnboardingRepository,
    OnboardingService,
    OverviewRepository,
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
    MediaRepository,
    MediaService,
    { provide: TTS_PROVIDER, useFactory: selectTts },
    { provide: AUDIO_STORAGE, useClass: LocalAudioStorageService },
  ],
})
export class PersonalizedModule {}
