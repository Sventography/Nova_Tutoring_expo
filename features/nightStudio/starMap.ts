import { INTERESTS, challengesFor, type InterestId } from "../../app/_lib/nightCatalog";

export type Star = { id: string; title: string; lit: boolean };

export type Constellation = {
  interest: InterestId;
  label: string;
  stars: Star[];
  lit: number;
  complete: boolean;
};

/** Finished lessons are stars. A bench's three lessons are its constellation. */
export function constellationsFor(done: readonly string[]): Constellation[] {
  const finished = new Set(done);
  const rows: Constellation[] = [];
  for (const interest of INTERESTS) {
    const lessons = challengesFor(interest.id);
    const stars = lessons.map(lesson => ({
      id: lesson.id,
      title: lesson.title,
      lit: finished.has(lesson.id),
    }));
    const lit = stars.filter(star => star.lit).length;
    if (lit === 0) continue;
    rows.push({
      interest: interest.id,
      label: interest.label,
      stars,
      lit,
      complete: lit === stars.length && stars.length === 3,
    });
  }
  return rows;
}

export function viewableConstellation(rows: readonly Constellation[], interest: string): Constellation | null {
  return rows.find(row => row.interest === interest && row.complete) ?? null;
}
