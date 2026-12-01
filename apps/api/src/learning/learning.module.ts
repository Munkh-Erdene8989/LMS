import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { LearnerAssignmentsController, TeacherAssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';
import { CertificatesController, PublicCertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';
import { LearningController } from './learning.controller';
import { LearningService } from './learning.service';
import { QuizFilesController } from './quiz-files.controller';
import { QUIZ_ATTEMPT_PORT, QuizFilesService, StubQuizAttemptPort } from './quiz-files.service';

/** Суралцах үйл явц: явц, quiz (ticket 12), даалгавар (13), сертификат (15). */
@Module({
  imports: [CatalogModule],
  controllers: [
    LearningController,
    LearnerAssignmentsController,
    TeacherAssignmentsController,
    CertificatesController,
    PublicCertificatesController,
    QuizFilesController,
  ],
  providers: [
    LearningService,
    AssignmentsService,
    CertificatesService,
    QuizFilesService,
    // STUB: ticket 50/51 бодит attempt хайлт, шалгагчийн дүрмээр солино.
    { provide: QUIZ_ATTEMPT_PORT, useClass: StubQuizAttemptPort },
  ],
  exports: [LearningService, CertificatesService, QuizFilesService],
})
export class LearningModule {}
