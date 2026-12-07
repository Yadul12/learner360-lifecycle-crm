// CSV import: parsing, column mapping, validation and duplicate detection.
import Papa from "papaparse";
import type { Database, Learner } from "@/types";
import type { LearnerInput } from "@/store/actions";
import { isValidEmail, isValidPhone, normalizePhone } from "@/lib/utils";

export const IMPORT_COLUMNS = ["first_name", "last_name", "email", "phone", "university", "program", "date_of_birth", "city"] as const;

const ALIASES: Record<string, (typeof IMPORT_COLUMNS)[number]> = {
  firstname: "first_name",
  first: "first_name",
  givenname: "first_name",
  lastname: "last_name",
  last: "last_name",
  surname: "last_name",
  familyname: "last_name",
  email: "email",
  emailaddress: "email",
  mail: "email",
  phone: "phone",
  mobile: "phone",
  phonenumber: "phone",
  contact: "phone",
  university: "university",
  institution: "university",
  program: "program",
  programme: "program",
  course: "program",
  dateofbirth: "date_of_birth",
  dob: "date_of_birth",
  birthdate: "date_of_birth",
  city: "city",
  location: "city",
};

export type ImportRowStatus = "valid" | "duplicate" | "error";

export interface ImportRow {
  line: number;
  raw: Record<string, string>;
  input: LearnerInput | null;
  status: ImportRowStatus;
  messages: string[];
  duplicateOf?: string; // learner id or "row N"
}

export interface DuplicateMatch {
  learner: Learner;
  reason: string;
}

/** Find existing learners that look like the same person. */
export function findDuplicates(
  candidate: { email: string; phone: string; firstName: string; lastName: string; dateOfBirth?: string | null },
  learners: Learner[],
  excludeId?: string,
): DuplicateMatch[] {
  const email = candidate.email.trim().toLowerCase();
  const phone = normalizePhone(candidate.phone);
  const name = `${candidate.firstName} ${candidate.lastName}`.trim().toLowerCase();
  const dob = candidate.dateOfBirth?.slice(0, 10);
  const out: DuplicateMatch[] = [];
  for (const l of learners) {
    if (l.id === excludeId) continue;
    if (email && l.email.toLowerCase() === email) out.push({ learner: l, reason: "Same email address" });
    else if (phone.length === 10 && normalizePhone(l.phone) === phone) out.push({ learner: l, reason: "Same phone number" });
    else if (dob && `${l.firstName} ${l.lastName}`.toLowerCase() === name && l.dateOfBirth?.slice(0, 10) === dob)
      out.push({ learner: l, reason: "Same name and date of birth" });
  }
  return out;
}

function normaliseHeader(h: string) {
  const key = h.toLowerCase().replace(/[^a-z]/g, "");
  return ALIASES[key] ?? h.toLowerCase().trim();
}

function parseDate(v: string): string | null | "invalid" {
  if (!v.trim()) return null;
  const s = v.trim();
  let d: Date;
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) d = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
  else d = new Date(s);
  if (Number.isNaN(d.getTime())) return "invalid";
  return d.toISOString();
}

export function parseLearnerCsv(text: string, db: Database): ImportRow[] {
  const parsed = Papa.parse<Record<string, string>>(text.trim(), { header: true, skipEmptyLines: true, transformHeader: normaliseHeader });
  const seenEmails = new Map<string, number>();
  const seenPhones = new Map<string, number>();
  const rows: ImportRow[] = [];
  parsed.data.forEach((raw, i) => {
    const line = i + 2; // header is line 1
    const get = (k: string) => (raw[k] ?? "").toString().trim();
    const messages: string[] = [];
    const firstName = get("first_name");
    const lastName = get("last_name");
    const email = get("email").toLowerCase();
    const phone = get("phone");
    if (!firstName) messages.push("First name is required");
    if (!lastName) messages.push("Last name is required");
    if (!email) messages.push("Email is required");
    else if (!isValidEmail(email)) messages.push(`Invalid email "${email}"`);
    if (!phone) messages.push("Phone is required");
    else if (!isValidPhone(phone)) messages.push(`Invalid phone "${phone}"`);

    const uniVal = get("university").toLowerCase();
    const uni = db.universities.find((u) => [u.id, u.name, u.shortName].some((x) => x.toLowerCase() === uniVal));
    const progVal = get("program").toLowerCase();
    const prog = db.programs.find((p) => [p.id, p.name, p.code].some((x) => x.toLowerCase() === progVal) && (!uni || p.universityId === uni.id));
    if (!prog) messages.push(progVal ? `Unknown program "${get("program")}"` : "Program is required");
    if (uni && prog && prog.universityId !== uni.id) messages.push("Program does not belong to university");
    if (!uni && uniVal) messages.push(`Unknown university "${get("university")}"`);
    const dob = parseDate(get("date_of_birth"));
    if (dob === "invalid") messages.push(`Invalid date of birth "${get("date_of_birth")}"`);

    if (messages.length) {
      rows.push({ line, raw, input: null, status: "error", messages });
      return;
    }
    const input: LearnerInput = {
      firstName,
      lastName,
      email,
      phone,
      dateOfBirth: dob === "invalid" ? null : dob,
      city: get("city"),
      universityId: prog!.universityId,
      programId: prog!.id,
    };
    // duplicates against existing records
    const dups = findDuplicates({ email, phone, firstName, lastName, dateOfBirth: input.dateOfBirth }, db.learners);
    if (dups.length) {
      rows.push({ line, raw, input, status: "duplicate", messages: [`${dups[0]!.reason} as ${dups[0]!.learner.id} (${dups[0]!.learner.firstName} ${dups[0]!.learner.lastName})`], duplicateOf: dups[0]!.learner.id });
      return;
    }
    // duplicates within the file
    const np = normalizePhone(phone);
    const dupLine = seenEmails.get(email) ?? seenPhones.get(np);
    if (dupLine) {
      rows.push({ line, raw, input, status: "duplicate", messages: [`Duplicate of row ${dupLine} in this file`], duplicateOf: `row ${dupLine}` });
      return;
    }
    seenEmails.set(email, line);
    seenPhones.set(np, line);
    rows.push({ line, raw, input, status: "valid", messages: [] });
  });
  return rows;
}

export function sampleCsv(db: Database) {
  const p = db.programs[0]!;
  const u = db.universities.find((x) => x.id === p.universityId)!;
  const p2 = db.programs[3]!;
  const u2 = db.universities.find((x) => x.id === p2.universityId)!;
  return [
    IMPORT_COLUMNS.join(","),
    `Asha,Kumar,asha.kumar@example.com,+91 98450 12345,${u.shortName},${p.code},14/02/1998,Bengaluru`,
    `Rahul,Menon,rahul.menon@example.com,+91 99001 22334,${u2.shortName},${p2.code},1996-08-21,Pune`,
  ].join("\n");
}
