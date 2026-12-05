import { buildSeed, emptySeed } from "@/lib/seed/build";
import { DEFAULT_HOSPITAL, hospitalProfile, type HospitalProfile } from "@/lib/seed/hospitals";
import { FEMALE_FIRST, MALE_FIRST, SURNAMES } from "@/lib/seed/names";
import { createRng } from "@/lib/seed/rng";
import { SEED_STAFF } from "@/lib/seed/staff";
import type { SeedData } from "@/lib/seed/types";

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Replace whole words/phrases in every string of the seed, in one pass (no chained replacements). */
function replaceTokens(data: SeedData, map: Map<string, string>): SeedData {
  if (map.size === 0) return data;
  const keys = [...map.keys()].sort((a, b) => b.length - a.length).map(escape);
  const re = new RegExp(`(?<![A-Za-z])(?:${keys.join("|")})(?![A-Za-z])`, "g");
  return JSON.parse(JSON.stringify(data).replace(re, (m) => map.get(m) ?? m)) as SeedData;
}

const emailFor = (name: string, domain: string): string =>
  `${name
    .replace(/^Dr\.?\s+/, "")
    .toLowerCase()
    .replace(/[^a-z ]/g, "")
    .trim()
    .replace(/\s+/g, ".")}@${domain}`;

/**
 * The full record set for one hospital: the detailed "current" clinic (patients in treatment today, today's
 * waiting room, pharmacy stock…) plus closed files going back to the hospital's go-live date.
 * Hospitals other than RHV get their own staff, patient names and addresses so no two registers look alike.
 */
export function composeHospitalSeed(slug: string, anchor: Date = new Date()): SeedData {
  const profile = hospitalProfile(slug);
  if (!profile) throw new Error(`Unknown hospital ${slug}`);
  const data = buildSeed(anchor, {
    seed: profile.seed,
    addresses: profile.addresses,
    history: { from: profile.goLive, volumeStart: profile.volume.start, volumeNow: profile.volume.now },
  });
  return profile.staffNames || profile.staffDomain ? rebrand(data, profile) : data;
}

function rebrand(data: SeedData, profile: HospitalProfile): SeedData {
  const names = profile.staffNames ?? {};
  const domain = profile.staffDomain ?? "rhv.demo";
  const map = new Map<string, string>();

  // staff: names (also inside text such as "approved by Osaze Idemudia"), emails and phone numbers
  SEED_STAFF.forEach((s) => {
    const next = names[s.id];
    if (!next) return;
    map.set(s.name, next);
    map.set(s.name.replace(/^Dr\.?\s+/, ""), next.replace(/^Dr\.?\s+/, ""));
  });
  map.set("Redemption City", profile.branch.short);

  // the hand-written demo couples: give them different families at this hospital
  const rng = createRng(profile.seed + 7);
  const inUse = new Set(data.persons.map((p) => p.lastName));
  const freeSurnames = rng.shuffle(SURNAMES.filter((s) => !inUse.has(s)));
  const handPersons = profile.slug === DEFAULT_HOSPITAL ? [] : data.persons.slice(0, 26);
  const surnameMap = new Map<string, string>();
  handPersons.forEach((p) => {
    if (surnameMap.has(p.lastName)) return;
    const next = freeSurnames.pop() ?? `${p.lastName}-Ade`;
    surnameMap.set(p.lastName, next);
  });
  const firstNameById = new Map<string, string>();
  handPersons.forEach((p) => {
    const pool = p.sex === "F" ? FEMALE_FIRST : MALE_FIRST;
    const first = rng.pick(pool);
    map.set(`${p.firstName} ${p.lastName}`, `${first} ${surnameMap.get(p.lastName) ?? p.lastName}`);
    firstNameById.set(p.id, first);
  });
  surnameMap.forEach((v, k) => map.set(k, v));

  const out = replaceTokens(data, map);
  out.persons.forEach((p) => {
    const first = firstNameById.get(p.id);
    if (first) p.firstName = first;
    if (p.email?.endsWith("@example.ng"))
      p.email = `${p.firstName.toLowerCase()}.${p.lastName.toLowerCase().replace(/[^a-z]/g, "")}@example.ng`;
  });
  out.staff = out.staff.map((s) => {
    const isAdmin = s.id === "S18";
    return {
      ...s,
      name: names[s.id] ?? s.name,
      email: isAdmin ? profile.admin.email : emailFor(names[s.id] ?? s.name, domain),
      phone: `${profile.phone.slice(0, 6)}${s.phone.slice(6)}`,
      note: isAdmin ? "Hospital administrator" : s.note,
    };
  });
  return out;
}

/** A newly onboarded hospital: either an empty register or the sample data, under its own admin. */
export function provisionSeed(
  mode: "empty" | "sample",
  admin: { name: string; email: string; phone: string },
  anchor: Date = new Date(),
): SeedData {
  if (mode === "empty") return emptySeed(admin, anchor);
  const data = buildSeed(anchor);
  data.staff = data.staff.map((s) => (s.id === "S18" ? { ...s, ...admin, note: "Hospital administrator" } : s));
  return data;
}
