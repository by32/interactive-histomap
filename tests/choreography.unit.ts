import { test, expect } from '@playwright/test'
import { auditFilm, formatAudit } from '../src/thermopylae/choreography'
import { FILM_CHAPTERS } from '../src/thermopylae/film'

// Every figure, every frame: troops walk, run, turn and fight like men, keep
// their formations, stay on land and out of each other. See choreography.ts.
// Shared out by chapter so the workers can take a part each.
const PARTS: readonly [number, number][] = [[0, 3], [4, 7], [8, 11], [12, FILM_CHAPTERS.length - 1]]
test('the audit covers every chapter once', () => {
  expect(PARTS.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i))).toEqual(FILM_CHAPTERS.map((_, i) => i))
})
for (const part of PARTS) {
  test(`troop movement passes the choreography audit: ${FILM_CHAPTERS[part[0]].id} to ${FILM_CHAPTERS[part[1]].id}`, () => {
    test.setTimeout(300_000)
    const audit = auditFilm(24, part)
    console.log(formatAudit(audit))
    expect(audit.failures, audit.failures.join('\n')).toEqual([])
  })
}
