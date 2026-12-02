'use client';

import { Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { CourseDetail, CourseSummary } from '@lms/shared';
import { api, errorText, useApiFailure } from '@/lib/client-api';
import { t, type MessageKey } from '@/lib/i18n';
import { formatDate } from '@/lib/format';
import { useViewer } from '@/lib/viewer';
import { StatusBadge } from '../../course-ui';
import { Button } from '../../ui/button';
import { EmptyState } from '../../ui/empty-state';
import { PageLoading } from '../../ui/page-loading';
import { Skeleton } from '../../ui/skeleton';
import s from '../teacher.module.css';
import { useUrlState } from '../use-url-state';

const STATUSES = ['DRAFT', 'IN_REVIEW', 'REJECTED', 'PUBLISHED'] as const;

export default function TeacherCoursesPage() {
  return (
    <Suspense fallback={<PageLoading container="none" cards={2} />}>
      <CoursesView />
    </Suspense>
  );
}

function CoursesView() {
  const router = useRouter();
  const fail = useApiFailure();
  const { viewer } = useViewer();
  const url = useUrlState();
  // Хаалттай (private) курс зохиох эрх зөвхөн house teacher-т (API ч шалгана).
  const canPrivate = viewer.user?.isHouseTeacher === true;
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [courses, setCourses] = useState<CourseSummary[] | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const statusParam = url.get('status');
  const status = STATUSES.find((x) => x === statusParam);
  const [q, setQ] = useState(url.get('q') ?? '');

  useEffect(() => {
    api<CourseSummary[]>('/teacher/courses')
      .then((r) => setCourses(r.data))
      .catch((err: unknown) => {
        const msg = fail(err);
        if (msg) setError(msg);
      });
  }, [fail]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const x of courses ?? []) c[x.status] = (c[x.status] ?? 0) + 1;
    return c;
  }, [courses]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (courses ?? []).filter((c) => (!status || c.status === status) && (!needle || c.title.toLowerCase().includes(needle)));
  }, [courses, status, q]);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<CourseDetail>('/teacher/courses', {
        method: 'POST',
        body: canPrivate ? { title, visibility } : { title },
      });
      router.push(`/teacher/courses/${r.data.id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  const filtered = !!status || q.trim() !== '';

  return (
    <div className={s.page}>
      <h1 className={s.title}>{t('course.myCourses')}</h1>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {courses && (
        <form onSubmit={create} className={`card ${s.stack}`}>
          <div className={s.row}>
            <input
              className={`input ${s.grow}`}
              name="title"
              autoComplete="off"
              required
              maxLength={200}
              placeholder={t('course.newCoursePlaceholder')}
              aria-label={t('course.newCoursePlaceholder')}
              aria-describedby="new-course-hint"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            {canPrivate && (
              <select
                className={`input ${s.autoWidth}`}
                name="visibility"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'PUBLIC' | 'PRIVATE')}
                aria-label={t('course.visibility')}
              >
                <option value="PUBLIC">{t('course.visibilityPUBLIC')}</option>
                <option value="PRIVATE">{t('course.visibilityPRIVATE')}</option>
              </select>
            )}
            <Button type="submit" loading={busy} loadingLabel={t('teacherUi.creatingCourse')}>
              {t('course.newCourse')}
            </Button>
          </div>
          <small id="new-course-hint" className={s.sub}>
            {t('teacherUi.createCourseHint')}
          </small>
        </form>
      )}
      {!courses && !error && (
        <div className={`card ${s.stack}`} aria-busy="true" aria-label={t('ui.loading')}>
          <Skeleton height={44} />
          <Skeleton height={44} />
          <Skeleton height={44} />
        </div>
      )}
      {courses?.length === 0 && (
        <div className="card">
          <EmptyState title={t('course.empty')} />
        </div>
      )}
      {courses && courses.length > 0 && (
        <>
          <div className={s.toolbar}>
            <div className={s.chips} role="group" aria-label={t('teacherUi.filterStatus')}>
              <button type="button" className={s.chip} aria-pressed={!status} onClick={() => url.set({ status: null })}>
                {t('teacherUi.filterAll')} <span className={s.chipCount}>{courses.length}</span>
              </button>
              {STATUSES.filter((st) => counts[st]).map((st) => (
                <button key={st} type="button" className={s.chip} aria-pressed={status === st} onClick={() => url.set({ status: st })}>
                  {t(`course.status${st}` as MessageKey)} <span className={s.chipCount}>{counts[st]}</span>
                </button>
              ))}
            </div>
            <input
              className={`input ${s.search}`}
              name="q"
              type="search"
              autoComplete="off"
              spellCheck={false}
              placeholder={t('teacherUi.searchCoursesPlaceholder')}
              aria-label={t('teacherUi.searchCourses')}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                url.set({ q: e.target.value });
              }}
            />
          </div>
          {shown.length === 0 ? (
            <div className="card">
              <EmptyState
                title={t('teacherUi.coursesNoMatch')}
                action={
                  filtered ? (
                    <Button variant="secondary" onClick={() => {
                        setQ('');
                        url.set({ status: null, q: null });
                      }}>
                      {t('teacherUi.clearFilters')}
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className={`card ${s.tableWrap}`}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th scope="col">{t('teacherUi.colCourse')}</th>
                    <th scope="col">{t('teacherUi.colStatus')}</th>
                    <th scope="col" className={s.num}>
                      {t('teacherUi.colLessons')}
                    </th>
                    <th scope="col">{t('teacherUi.colUpdated')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((c) => (
                    <tr key={c.id} className={s.rowLink}>
                      <td>
                        <div className={s.courseCell}>
                          {c.coverUrl ? <img className={s.courseThumb} src={c.coverUrl} alt="" width={72} height={40} loading="lazy" /> : <div className={s.courseThumb} />}
                          <Link className={s.courseLink} href={`/teacher/courses/${c.id}`}>
                            {c.title}
                          </Link>
                        </div>
                      </td>
                      <td>
                        <StatusBadge status={c.status} />
                        {c.visibility === 'PRIVATE' && <span className="badge-status"> {t('course.privateBadge')}</span>}
                      </td>
                      <td className={s.num}>
                        {c.lessonCount}
                        {c.pendingLessonCount > 0 && (
                          <>
                            <br />
                            <small className="muted">{t('course.pending', { count: c.pendingLessonCount })}</small>
                          </>
                        )}
                      </td>
                      <td>{formatDate(c.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
