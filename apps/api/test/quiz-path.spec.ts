import {
  assertRequiredAnswered,
  buildAttemptOrder,
  computeVisitedPath,
  findMissingRequired,
  validateQuizFlow,
  type PathQuiz,
  type PathQuestion,
} from '../src/learning/quiz-path';

const single = (id: string, sectionId: string, opts: ([string] | [string, string | null])[], required = false): PathQuestion => ({
  id,
  sectionId,
  type: 'single',
  required,
  options: opts.map(([oid, goTo]) => ({ id: oid, goToSectionId: goTo ?? null })),
});
const short = (id: string, sectionId: string, required = false): PathQuestion => ({ id, sectionId, type: 'short', required });

function quiz(over: Partial<PathQuiz> = {}): PathQuiz {
  return {
    settings: { shuffleQuestions: false, shuffleOptions: false },
    sections: [
      { id: 's1', next: { kind: 'next' } },
      { id: 's2', next: { kind: 'next' } },
      { id: 's3', next: { kind: 'submit' } },
    ],
    questions: [
      single('q1', 's1', [['a', 's3'], ['b']]),
      short('q2', 's2'),
      short('q3', 's3'),
    ],
    ...over,
  };
}

describe('computeVisitedPath', () => {
  it('goToSectionId байхгүй бол section.next дагана', () => {
    const p = computeVisitedPath(quiz(), [{ questionId: 'q1', optionIds: ['b'] }]);
    expect(p.sectionIds).toEqual(['s1', 's2', 's3']);
    expect(p.visitedQuestionIds).toEqual(['q1', 'q2', 'q3']);
  });

  it('хариултын goToSectionId нь section алгасна — үзээгүй section-ий асуулт орохгүй', () => {
    const p = computeVisitedPath(quiz(), [{ questionId: 'q1', optionIds: ['a'] }]);
    expect(p.sectionIds).toEqual(['s1', 's3']);
    expect(p.visitedQuestionIds).toEqual(['q1', 'q3']);
  });

  it('хариулаагүй бол section.next', () => {
    expect(computeVisitedPath(quiz(), []).sectionIds).toEqual(['s1', 's2', 's3']);
  });

  it("'submit' руу шилжвэл зогсоно", () => {
    const q = quiz({ questions: [single('q1', 's1', [['a', 'submit']]), short('q2', 's2'), short('q3', 's3')] });
    const p = computeVisitedPath(q, [{ questionId: 'q1', optionIds: ['a'] }]);
    expect(p.sectionIds).toEqual(['s1']);
    expect(p.visitedQuestionIds).toEqual(['q1']);
  });

  it('section.next = section / submit', () => {
    const q = quiz({
      sections: [
        { id: 's1', next: { kind: 'section', sectionId: 's3' } },
        { id: 's2', next: { kind: 'next' } },
        { id: 's3', next: { kind: 'submit' } },
      ],
    });
    expect(computeVisitedPath(q, []).sectionIds).toEqual(['s1', 's3']);
    const q2 = quiz({ sections: [{ id: 's1', next: { kind: 'submit' } }, ...quiz().sections.slice(1)] });
    expect(computeVisitedPath(q2, []).sectionIds).toEqual(['s1']);
  });

  it('section-д олон шилжүүлэгч асуулт — хамгийн сүүлийнх нь ялна', () => {
    const q = quiz({
      sections: [
        { id: 's1', next: { kind: 'next' } },
        { id: 's2', next: { kind: 'submit' } },
        { id: 's3', next: { kind: 'submit' } },
      ],
      questions: [single('q1', 's1', [['a', 's3']]), single('q1b', 's1', [['x', 's2']]), short('q2', 's2'), short('q3', 's3')],
    });
    const p = computeVisitedPath(q, [
      { questionId: 'q1', optionIds: ['a'] },
      { questionId: 'q1b', optionIds: ['x'] },
    ]);
    expect(p.sectionIds).toEqual(['s1', 's2']);
    // сүүлийн шилжүүлэгч хариулаагүй бол өмнөхийнх
    expect(computeVisitedPath(q, [{ questionId: 'q1', optionIds: ['a'] }]).sectionIds).toEqual(['s1', 's3']);
  });

  it('давталт → CYCLE', () => {
    const q = quiz({
      sections: [
        { id: 's1', next: { kind: 'section', sectionId: 's2' } },
        { id: 's2', next: { kind: 'section', sectionId: 's1' } },
      ],
      questions: [],
    });
    expect(() => computeVisitedPath(q, [])).toThrow(expect.objectContaining({ code: 'CYCLE' }));
  });

  it('байхгүй section → UNKNOWN_SECTION', () => {
    const q = quiz({ sections: [{ id: 's1', next: { kind: 'section', sectionId: 'nope' } }], questions: [] });
    expect(() => computeVisitedPath(q, [])).toThrow(expect.objectContaining({ code: 'UNKNOWN_SECTION' }));
  });
});

describe('validateQuizFlow', () => {
  it('зөв урсгал → хоосон', () => {
    expect(validateQuizFlow(quiz())).toEqual([]);
  });
  it('байхгүй sectionId (next болон option)', () => {
    const a = quiz({ sections: [{ id: 's1', next: { kind: 'section', sectionId: 'x' } }], questions: [] });
    expect(validateQuizFlow(a)).toEqual(['UNKNOWN_SECTION:s1->x']);
    const b = quiz({ questions: [single('q1', 's1', [['a', 'ghost']])] });
    expect(validateQuizFlow(b)).toContain('UNKNOWN_SECTION:s1->ghost');
  });
  it('option-оор үүсэх цикл (s3 → s1)', () => {
    const q = quiz({ questions: [single('q3', 's3', [['a', 's1']])] });
    expect(validateQuizFlow(q)).toContain('CYCLE');
  });
  it('өөр рүүгээ заасан → CYCLE', () => {
    const q = quiz({ questions: [single('q1', 's1', [['a', 's1']])] });
    expect(validateQuizFlow(q)).toContain('CYCLE');
  });
  it('section байхгүй', () => {
    expect(validateQuizFlow(quiz({ sections: [] }))).toEqual(['NO_SECTIONS']);
  });
});

describe('buildAttemptOrder', () => {
  const big = (): PathQuiz => ({
    settings: { shuffleQuestions: true, shuffleOptions: true },
    sections: [
      { id: 's1', next: { kind: 'next' } },
      { id: 's2', next: { kind: 'submit' } },
    ],
    questions: [
      ...Array.from({ length: 10 }, (_, i) => single(`a${i}`, 's1', Array.from({ length: 6 }, (_, j): [string] => [`o${j}`]))),
      ...Array.from({ length: 10 }, (_, i) => short(`b${i}`, 's2')),
      { id: 'g', sectionId: 's2', type: 'gridSingle', required: false, rows: [{ id: 'r1' }, { id: 'r2' }] },
    ],
  });

  it('ижил seed → ижил дараалал, өөр seed → өөр', () => {
    expect(buildAttemptOrder(big(), 'seed-1')).toEqual(buildAttemptOrder(big(), 'seed-1'));
    expect(buildAttemptOrder(big(), 'seed-1')).not.toEqual(buildAttemptOrder(big(), 'seed-2'));
  });

  it('асуулт section дотроо л холигдоно, ижил олонлог', () => {
    const o = buildAttemptOrder(big(), 'x');
    expect(o.sections.map((s) => s.sectionId)).toEqual(['s1', 's2']);
    expect([...o.sections[0].questionIds].sort()).toEqual(Array.from({ length: 10 }, (_, i) => `a${i}`).sort());
    expect(o.sections[0].questionIds).not.toEqual(Array.from({ length: 10 }, (_, i) => `a${i}`));
    expect(o.sections[1].questionIds).toHaveLength(11);
  });

  it('сонголт холигдоно, grid холигдохгүй (optionOrder-д байхгүй)', () => {
    const o = buildAttemptOrder(big(), 'x');
    expect([...o.optionOrder['a0']].sort()).toEqual(['o0', 'o1', 'o2', 'o3', 'o4', 'o5']);
    expect(Object.keys(o.optionOrder)).not.toContain('g');
    expect(Object.keys(o.optionOrder)).not.toContain('b0');
  });

  it('shuffle унтраалттай бол анхны дараалал', () => {
    const q = big();
    q.settings = { shuffleQuestions: false, shuffleOptions: false };
    const o = buildAttemptOrder(q, 'x');
    expect(o.sections[0].questionIds).toEqual(Array.from({ length: 10 }, (_, i) => `a${i}`));
    expect(o.optionOrder['a0']).toEqual(['o0', 'o1', 'o2', 'o3', 'o4', 'o5']);
  });

  it('shuffleQuestions ба shuffleOptions тусдаа', () => {
    const q = big();
    q.settings = { shuffleQuestions: true, shuffleOptions: false };
    const o = buildAttemptOrder(q, 'x');
    expect(o.optionOrder['a0']).toEqual(['o0', 'o1', 'o2', 'o3', 'o4', 'o5']);
    expect(o.sections[0].questionIds).not.toEqual(Array.from({ length: 10 }, (_, i) => `a${i}`));
  });
});

describe('required', () => {
  const q = quiz({
    questions: [
      single('q1', 's1', [['a', 's3'], ['b']], true),
      short('q2', 's2', true),
      short('q3', 's3', true),
      { id: 'g', sectionId: 's3', type: 'gridSingle', required: true, rows: [{ id: 'r1' }, { id: 'r2' }] },
    ],
  });

  it('үзсэн замын заавал асуулт хариулаагүй бол олно; үзээгүй section-ийнх орохгүй', () => {
    const answers = [{ questionId: 'q1', optionIds: ['a'] }];
    const { visitedQuestionIds } = computeVisitedPath(q, answers);
    expect(findMissingRequired(q, answers, visitedQuestionIds)).toEqual(['q3', 'g']); // q2 (s2) үзээгүй
  });

  it('whitespace текст, хоосон grid мөр = хариулаагүй', () => {
    const answers = [
      { questionId: 'q1', optionIds: ['a'] },
      { questionId: 'q3', text: '   ' },
      { questionId: 'g', grid: { r1: ['c1'], r2: [] } },
    ];
    expect(findMissingRequired(q, answers, ['q3', 'g'])).toEqual(['q3', 'g']);
  });

  it('бүгд хариулсан үед алдаа гарахгүй; дутуу бол REQUIRED_MISSING 400', () => {
    const answers = [
      { questionId: 'q1', optionIds: ['a'] },
      { questionId: 'q3', text: 'ok' },
      { questionId: 'g', grid: { r1: ['c1'], r2: ['c2'] } },
    ];
    const scope = computeVisitedPath(q, answers).visitedQuestionIds;
    expect(() => assertRequiredAnswered(q, answers, scope)).not.toThrow();
    try {
      assertRequiredAnswered(q, answers.slice(0, 1), scope);
      throw new Error('should throw');
    } catch (e) {
      const err = e as { getStatus(): number; getResponse(): { code: string; questionIds: string[] } };
      expect(err.getStatus()).toBe(400);
      expect(err.getResponse().code).toBe('REQUIRED_MISSING');
      expect(err.getResponse().questionIds).toEqual(['q3', 'g']);
    }
  });

  it('scale/date/time: value 0 хариулт болно', () => {
    const s: PathQuiz = {
      sections: [{ id: 's1', next: { kind: 'submit' } }],
      questions: [{ id: 'sc', sectionId: 's1', type: 'scale', required: true }],
    };
    expect(findMissingRequired(s, [{ questionId: 'sc', value: 0 }], ['sc'])).toEqual([]);
    expect(findMissingRequired(s, [], ['sc'])).toEqual(['sc']);
  });
});
