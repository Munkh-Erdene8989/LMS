import { randomUUID } from 'node:crypto';
import {
  QUIZ_IMAGE_MAX_BYTES,
  mimeAllowed,
  parseYouTubeVideoId,
  quizAnswerKeyPrefix,
  quizImageKeyPrefix,
  youtubeEmbedUrl,
} from '@lms/shared';
import { grantRoleByIdentifier } from '../src/admin/roles';
import { QUIZ_ATTEMPT_PORT, QuizFilesService, type QuizAttemptRef } from '../src/learning/quiz-files.service';
import { buildCsp } from '../../web/lib/csp';
import { createTestApp, loginByEmail, type TestApp } from './harness';

jest.setTimeout(180_000);

/** STUB attempt port (ticket 50/51 бодитоор хэрэгжүүлэх хүртэл): тест өөрөө IN_PROGRESS attempt-ийг тодорхойлно. */
const attempts = new Map<string, QuizAttemptRef>();
const port = {
  find: async (id: string) => attempts.get(id) ?? null,
  canReview: async (viewer: { id: string; roles: string[] }, a: QuizAttemptRef) => {
    if (viewer.roles.includes('ADMIN')) return true;
    return viewer.id === reviewerTeacherId && a.courseId === courseId;
  },
};

let t: TestApp;
let reviewerTeacherId = '';
let courseId = '';
const FILE_Q = '00000000-0000-4000-8000-0000000000f1';

beforeAll(async () => {
  t = await createTestApp({ override: (b) => b.overrideProvider(QUIZ_ATTEMPT_PORT).useValue(port) });
});
beforeEach(async () => {
  await t.reset();
  attempts.clear();
});
afterAll(() => t.close());

async function teacher(email = 'teacher@example.mn') {
  const s = await loginByEmail(t, email);
  await grantRoleByIdentifier(t.prisma, email, 'TEACHER');
  return s;
}

async function setup() {
  const tch = await teacher();
  reviewerTeacherId = tch.user.id;
  const course = await t.prisma.course.create({
    data: {
      teacherId: tch.user.id,
      title: 'Курс',
      priceCredits: 10,
      status: 'PUBLISHED',
      publishedAt: new Date(),
      sections: { create: { title: 'Бүлэг', position: 0 } },
    },
    include: { sections: true },
  });
  courseId = course.id;
  const lesson = await t.prisma.lesson.create({
    data: {
      courseId,
      sectionId: course.sections[0]!.id,
      title: 'Quiz',
      type: 'QUIZ',
      position: 0,
      priceCredits: 5,
      isFreePreview: true, // learner эрхгүйгээр ч зураг нээгдэх (preview) — худалдан авалтыг тусад нь шалгахгүй
      reviewStatus: 'APPROVED',
      content: { passPercent: 50, questions: [] },
    },
  });
  return { tch, lessonId: lesson.id };
}

function startAttempt(userId: string, lessonId: string, over: Partial<QuizAttemptRef> = {}, file = {}): QuizAttemptRef {
  const a: QuizAttemptRef = {
    id: randomUUID(),
    userId,
    lessonId,
    courseId,
    status: 'IN_PROGRESS',
    quiz: {
      version: 2,
      questions: [{ id: FILE_Q, type: 'file', maxFiles: 2, allowedMime: ['application/pdf', 'image/*'], maxBytes: 1000, ...file }],
    },
    ...over,
  };
  attempts.set(a.id, a);
  return a;
}

const upload = (agent: Awaited<ReturnType<typeof loginByEmail>>['agent'], attemptId: string, body: object) =>
  agent.post(`/learning/quiz-attempts/${attemptId}/file-upload`).send({ questionId: FILE_Q, fileName: 'a.pdf', contentType: 'application/pdf', size: 500, ...body });

describe('YouTube / MIME helper (shared)', () => {
  it('URL-аас videoId гаргана, буруу host/id-г татгалзана', () => {
    const id = 'dQw4w9WgXcQ';
    for (const u of [
      `https://www.youtube.com/watch?v=${id}&t=10s`,
      `https://youtu.be/${id}?si=x`,
      `https://www.youtube.com/embed/${id}`,
      `https://www.youtube-nocookie.com/embed/${id}`,
      `https://youtube.com/shorts/${id}`,
      `https://m.youtube.com/watch?v=${id}`,
      id,
    ]) {
      expect(parseYouTubeVideoId(u)).toBe(id);
    }
    for (const bad of ['https://evil.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'https://youtube.com/watch?v=short', 'hello', '']) {
      expect(parseYouTubeVideoId(bad)).toBeNull();
    }
    expect(youtubeEmbedUrl(id)).toBe(`https://www.youtube-nocookie.com/embed/${id}`);
  });

  it('allowedMime: яг ба `image/*` бүлэг; CSP frame-src youtube-nocookie', () => {
    expect(mimeAllowed(['image/*'], 'image/png')).toBe(true);
    expect(mimeAllowed(['image/*'], 'application/pdf')).toBe(false);
    expect(mimeAllowed(['application/pdf'], 'application/pdf; charset=x')).toBe(true);
    expect(mimeAllowed([], 'anything/x')).toBe(true);
    expect(buildCsp('n', true)).toMatch(/frame-src [^;]*https:\/\/www\.youtube-nocookie\.com/);
  });
});

describe('Quiz-ийн зураг (багш upload, learner татах)', () => {
  it('зөвхөн зураг ≤5MB: PDF, том зураг татгалзана; confirm storage-аас шалгана', async () => {
    const { tch, lessonId } = await setup();
    const url = `/teacher/lessons/${lessonId}/quiz-image-upload`;
    await tch.agent.post(url).send({ contentType: 'application/pdf', size: 100 }).expect(400);
    await tch.agent.post(url).send({ contentType: 'image/png', size: QUIZ_IMAGE_MAX_BYTES + 1 }).expect(400);
    const tk = (await tch.agent.post(url).send({ contentType: 'image/png', size: 1000 }).expect(201)).body;
    expect(tk.key.startsWith(quizImageKeyPrefix(lessonId))).toBe(true);

    const confirm = `/teacher/lessons/${lessonId}/quiz-image-confirm`;
    await tch.agent.post(confirm).send({ fileKey: tk.key }).expect(400); // upload хийгдээгүй
    t.storage.put('private', tk.key, { size: QUIZ_IMAGE_MAX_BYTES + 10, contentType: 'image/png' });
    await tch.agent.post(confirm).send({ fileKey: tk.key }).expect(400);
    expect(await t.storage.info('private', tk.key)).toBeNull(); // зөрчсөн файл устсан
    t.storage.put('private', tk.key, { size: 2000, contentType: 'image/png' });
    expect((await tch.agent.post(confirm).send({ fileKey: tk.key }).expect(200)).body).toMatchObject({ fileKey: tk.key, size: 2000 });
    await tch.agent.post(confirm).send({ fileKey: 'lessons/other/quiz-media/x.png' }).expect(400);

    const other = await teacher('other@example.mn');
    await other.agent.post(url).send({ contentType: 'image/png', size: 10 }).expect(404);

    const learner = await loginByEmail(t, 'learner@example.mn');
    const got = (await learner.agent.get(`/learning/lessons/${lessonId}/quiz-media/url`).query({ fileKey: tk.key }).expect(200)).body;
    expect(got.url).toContain(tk.key);
    expect(got.expiresInSeconds).toBeLessThanOrEqual(600);
    await learner.agent.get(`/learning/lessons/${lessonId}/quiz-media/url`).query({ fileKey: 'quiz-answers/x/y.png' }).expect(400);
    await t.http().get(`/learning/lessons/${lessonId}/quiz-media/url`).query({ fileKey: tk.key }).expect(401);
  });
});

describe('Файл оруулах асуулт', () => {
  it('IN_PROGRESS attempt-д ticket өгч, MIME/хэмжээ/тоог татгалзана', async () => {
    const { lessonId } = await setup();
    const u = await loginByEmail(t, 'learner@example.mn');
    const a = startAttempt(u.user.id, lessonId);

    const tk = (await upload(u.agent, a.id, {}).expect(201)).body;
    expect(tk.key.startsWith(quizAnswerKeyPrefix(a.id, FILE_Q))).toBe(true);
    await upload(u.agent, a.id, { contentType: 'application/zip' }).expect(400);
    await upload(u.agent, a.id, { size: 1001 }).expect(400);
    await upload(u.agent, a.id, { questionId: 'nope' }).expect(400);
    await upload(u.agent, a.id, { contentType: 'image/jpeg', fileName: 'x.jpg' }).expect(201);

    const svc = t.app.get(QuizFilesService);
    const put = (n: number, size = 500, contentType = 'application/pdf') => {
      const key = `${quizAnswerKeyPrefix(a.id, FILE_Q)}${n}.pdf`;
      t.storage.put('private', key, { size, contentType });
      return key;
    };
    const k1 = put(1);
    const k2 = put(2);
    const k3 = put(3);
    await expect(svc.validateAnswerFiles(a.id, FILE_Q, [k1, k2, k3])).rejects.toMatchObject({ status: 400 }); // maxFiles=2
    await expect(svc.validateAnswerFiles(a.id, FILE_Q, [k1, k1])).rejects.toMatchObject({ status: 400 });
    await expect(svc.validateAnswerFiles(a.id, FILE_Q, [`quiz-answers/${randomUUID()}/${FILE_Q}/x.pdf`])).rejects.toMatchObject({ status: 400 });
    await expect(svc.validateAnswerFiles(a.id, FILE_Q, [`${quizAnswerKeyPrefix(a.id, FILE_Q)}missing.pdf`])).rejects.toMatchObject({ status: 400 });
    await expect(svc.validateAnswerFiles(a.id, FILE_Q, [k1, k2])).resolves.toHaveLength(2);

    // Upload-ын дараа хэмжээ/MIME хууран мэхэлсэн бол эцсийн шалгалт татгалзаж, файлыг устгана.
    const big = put(4, 5000);
    await expect(svc.validateAnswerFiles(a.id, FILE_Q, [big])).rejects.toMatchObject({ status: 400 });
    expect(await t.storage.info('private', big)).toBeNull();
    const exe = put(5, 10, 'application/x-msdownload');
    await expect(svc.validateAnswerFiles(a.id, FILE_Q, [exe])).rejects.toMatchObject({ status: 400 });
    expect(await t.storage.info('private', exe)).toBeNull();
  });

  it('бусдын attempt, дууссан attempt рүү upload хийхгүй', async () => {
    const { lessonId } = await setup();
    const u = await loginByEmail(t, 'learner@example.mn');
    const v = await loginByEmail(t, 'victim@example.mn');
    const a = startAttempt(v.user.id, lessonId);
    await upload(u.agent, a.id, {}).expect(404);
    await upload(u.agent, randomUUID(), {}).expect(404);
    const done = startAttempt(u.user.id, lessonId, { status: 'PENDING_REVIEW' });
    await upload(u.agent, done.id, {}).expect(409);
    await t.http().post(`/learning/quiz-attempts/${a.id}/file-upload`).send({}).expect(401);
  });

  it('хариултын файлыг learner өөрөө, шалгагч багш, админ татна; бусад 404', async () => {
    const { tch, lessonId } = await setup();
    const u = await loginByEmail(t, 'learner@example.mn');
    const a = startAttempt(u.user.id, lessonId, { status: 'PENDING_REVIEW' });
    const key = `${quizAnswerKeyPrefix(a.id, FILE_Q)}f.pdf`;
    t.storage.put('private', key, { size: 10, contentType: 'application/pdf' });
    const url = `/learning/quiz-attempts/${a.id}/files/url`;

    expect((await u.agent.get(url).query({ fileKey: key }).expect(200)).body.url).toContain(key);
    expect((await tch.agent.get(url).query({ fileKey: key }).expect(200)).body.expiresInSeconds).toBeLessThanOrEqual(600);
    await loginByEmail(t, 'admin@example.mn');
    await grantRoleByIdentifier(t.prisma, 'admin@example.mn', 'ADMIN');
    const admin = await loginByEmail(t, 'admin@example.mn');
    await admin.agent.get(url).query({ fileKey: key }).expect(200);

    const stranger = await loginByEmail(t, 'stranger@example.mn');
    await stranger.agent.get(url).query({ fileKey: key }).expect(404);
    const otherTeacher = await teacher('other@example.mn');
    await otherTeacher.agent.get(url).query({ fileKey: key }).expect(404);
    // өөр attempt-ийн түлхүүр
    await u.agent.get(url).query({ fileKey: `quiz-answers/${randomUUID()}/${FILE_Q}/f.pdf` }).expect(404);
  });
});
