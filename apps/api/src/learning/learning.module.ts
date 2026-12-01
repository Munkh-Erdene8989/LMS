import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { LearnerAssignmentsController, TeacherAssignmentsController } from './assignments.controller';
import { AssignmentsService } from './assignments.service';
import { CertificatesController, PublicCertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';
import { LearningController } from './learning.controller';
import { LearningService } from './learning.service';
import { QuizAttemptsService } from './quiz-attempts.service';
import { QuizGradingController } from './quiz-grading.controller';
import { QuizGradingService } from './quiz-grading.service';

/** Суралцах үйл явц: явц, quiz (ticket 12), даалгавар (13), сертификат (15). */
@Module({
  imports: [CatalogModule],
  controllers: [LearningController, LearnerAssignmentsController, TeacherAssignmentsController, CertificatesController, PublicCertificatesController, QuizGradingController],
  providers: [LearningService, AssignmentsService, CertificatesService, QuizAttemptsService, QuizGradingService],
  exports: [LearningService, CertificatesService, QuizAttemptsService, QuizGradingService],
})
export class LearningModule {}
