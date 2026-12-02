-- Quiz v2 (ticket 49): хуучин quiz (`{ passPercent, questions: [{ multiple, options, correctOptionIds }] }`)-ийг
-- `lessons.content` дотор v2 хэлбэр рүү (нэг section, single/multiple, points 1) хөрвүүлнэ.
-- Idempotent: `version` талбартай (аль хэдийн v2) мөрийг хөндөхгүй. Хуучин нэмэлт талбарын default нь хуучин
-- зан төлөвийг хадгална (хариу харуулахгүй, оролдлогын хязгааргүй, шууд оноо).
UPDATE "lessons" AS l
SET "content" = jsonb_build_object(
  'version', 2,
  'settings', jsonb_build_object(
    'passPercent', CASE WHEN jsonb_typeof(l."content" -> 'passPercent') = 'number' THEN (l."content" ->> 'passPercent')::numeric::int ELSE 70 END,
    'maxAttempts', NULL,
    'shuffleQuestions', false,
    'shuffleOptions', false,
    'releaseMode', 'immediate',
    'showMissed', false,
    'showCorrect', 'never',
    'showPoints', false
  ),
  'sections', jsonb_build_array(jsonb_build_object(
    'id', s.section_id,
    'title', '',
    'description', '',
    'media', NULL,
    'next', jsonb_build_object('kind', 'submit')
  )),
  'questions', COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', q.elem ->> 'id',
        'sectionId', s.section_id,
        'type', CASE WHEN COALESCE((q.elem ->> 'multiple')::boolean, false) THEN 'multiple' ELSE 'single' END,
        'text', COALESCE(q.elem ->> 'text', ''),
        'description', '',
        'required', false,
        'points', 1,
        'media', NULL,
        'feedback', jsonb_build_object('correct', '', 'incorrect', ''),
        'options', COALESCE((
          SELECT jsonb_agg(
            CASE WHEN COALESCE((q.elem ->> 'multiple')::boolean, false)
              THEN jsonb_build_object('id', o.elem ->> 'id', 'text', COALESCE(o.elem ->> 'text', ''), 'media', NULL)
              ELSE jsonb_build_object('id', o.elem ->> 'id', 'text', COALESCE(o.elem ->> 'text', ''), 'media', NULL, 'goToSectionId', NULL)
            END
            ORDER BY o.ord
          )
          FROM jsonb_array_elements(COALESCE(q.elem -> 'options', '[]'::jsonb)) WITH ORDINALITY AS o(elem, ord)
        ), '[]'::jsonb),
        'correctOptionIds', COALESCE(q.elem -> 'correctOptionIds', '[]'::jsonb)
      )
      ORDER BY q.ord
    )
    FROM jsonb_array_elements(COALESCE(l."content" -> 'questions', '[]'::jsonb)) WITH ORDINALITY AS q(elem, ord)
  ), '[]'::jsonb)
)
FROM (SELECT "id", gen_random_uuid()::text AS section_id FROM "lessons") AS s
WHERE s."id" = l."id"
  AND l."type" = 'QUIZ'
  AND NOT (l."content" ? 'version');
