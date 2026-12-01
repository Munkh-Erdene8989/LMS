import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { LearnerAssignmentsController, TeacherAssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';
import { CertificatesController, PublicCertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';
import { LearningController } from './learning.controller';
import { LearningService } from './learning.service';
import { QuizAttemptsService } from './quiz-attempts.service';
import { QuizFilesController } from './quiz-files.controller';
import { QUIZ_ATTEMPT_PORT, QuizFilesService, StubQuizAttemptPort } from './quiz-files.service';
import { QuizGradingController } from './quiz-grading.controller';
import { QuizGradingService } from './quiz-grading.service';
import { QuizSummaryController } from './quiz-summary.controller';
import { QuizSummaryService } from './quiz-summary.service';

/** Суралцах үйл явц: явц, quiz (ticket 12), даалгавар (13), сертификат (15). */
@Module({
  imports: [CatalogModule],
  controllers: [
    LearningController,
    LearnerAssignmentsController,
    TeacherAssignmentsController,
    CertificatesController,
    PublicCertificatesController,
    QuizGradingController,
    QuizFilesController,
    QuizSummaryController,
  ],
  providers: [
    LearningService,
    AssignmentsService,
    CertificatesService,
    QuizAttemptsService,
    QuizGradingService,
    QuizFilesService,
    QuizSummaryService,
    // STUB: integration-д бодит attempt port-оор солино.
    { provide: QUIZ_ATTEMPT_PORT, useClass: StubQuizAttemptPort },
  ],
  exports: [LearningService, CertificatesService, QuizAttemptsService, QuizGradingService, QuizFilesService],
})
export class LearningModule {}
