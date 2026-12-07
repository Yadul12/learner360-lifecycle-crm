import { describe, expect, it } from "vitest";
import { generateSeed, SEED_COUNTS } from "@/data/seed";
import { buildIndex } from "@/lib/derive";

describe("seed data", () => {
  const db = generateSeed(new Date());
  const idx = buildIndex(db);

  it("matches the required volumes", () => {
    expect(db.learners).toHaveLength(SEED_COUNTS.learners);
    expect(db.universities).toHaveLength(3);
    expect(db.programs).toHaveLength(6);
    expect(db.cohorts).toHaveLength(12);
    expect(db.faculty).toHaveLength(30);
    expect(db.tickets).toHaveLength(100);
    expect(db.attendance).toHaveLength(1500);
    expect(db.submissions).toHaveLength(1000);
  });

  it("has unique ids and emails", () => {
    expect(new Set(db.learners.map((l) => l.id)).size).toBe(500);
    expect(new Set(db.learners.map((l) => l.email)).size).toBe(500);
    expect(new Set(db.attendance.map((a) => a.id)).size).toBe(1500);
    expect(new Set(db.attendance.map((a) => `${a.learnerId}:${a.sessionId}`)).size).toBe(1500);
  });

  it("produces a realistic spread of risk, engagement and certification", () => {
    const tally = (f: (s: ReturnType<typeof idx.stats.get> & object) => string) => {
      const m: Record<string, number> = {};
      for (const s of idx.stats.values()) m[f(s)] = (m[f(s)] ?? 0) + 1;
      return m;
    };
    const risk = tally((s) => s.risk);
    const eng = tally((s) => s.engagementStatus);
    const cert = tally((s) => s.certificationStatus);
    const stage = tally((s) => s.stage);
    const rules: Record<string, number> = {};
    for (const s of idx.stats.values()) for (const r of s.riskReasons) rules[r.rule] = (rules[r.rule] ?? 0) + 1;
    console.log({ risk, rules, eng, cert, stage, activities: db.activities.length, comms: db.communications.length, size: JSON.stringify(db).length });
    expect(risk.High).toBeGreaterThan(20);
    expect(risk.Medium).toBeGreaterThan(20);
    expect(risk.Low).toBeGreaterThan(100);
    expect((cert.Eligible ?? 0) + (cert.Approved ?? 0) + (cert.Issued ?? 0)).toBeGreaterThan(10);
  });
});
