import type { Plan } from "@/lib/schemas/platform";
import type { SeedAddress } from "@/lib/seed/names";

/**
 * The hospitals running Overcare IVF, with the date each one went live.
 * Every patient, staff member and record generated for them is fictional.
 */
export interface HospitalProfile {
  slug: string;
  tenantId: string;
  name: string;
  shortName: string;
  tagline: string;
  primaryColor: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  plan: Plan;
  feePercent: number;
  feeCap: number;
  aiEnabled: boolean;
  settlement: { bankName: "Guaranty Trust Bank" | "Zenith Bank" | "Access Bank"; accountNumber: string; accountName: string };
  subaccountCode: string;
  /** Date the hospital started using Overcare (first patient registered). */
  goLive: string;
  /** Subscription paid up to: days from today (negative = overdue). */
  paidUntilOffset: number;
  branch: { name: string; short: string; address: string };
  /** Staff names by id (S01–S18); roles follow lib/seed/staff.ts. Absent = keep the default names. */
  staffNames?: Record<string, string>;
  staffDomain?: string;
  admin: { name: string; email: string; phone: string };
  /** New couples per month at go-live and today (grows linearly in between). */
  volume: { start: number; now: number };
  addresses: readonly SeedAddress[];
  seed: number;
}

const LAGOS_MAINLAND: readonly SeedAddress[] = [
  { street: "Adeniran Ogunsanya Street, Surulere", city: "Lagos", state: "Lagos" },
  { street: "Bode Thomas Street, Surulere", city: "Lagos", state: "Lagos" },
  { street: "Herbert Macaulay Way, Yaba", city: "Lagos", state: "Lagos" },
  { street: "Ogunlana Drive, Surulere", city: "Lagos", state: "Lagos" },
  { street: "Agege Motor Road, Mushin", city: "Lagos", state: "Lagos" },
  { street: "Allen Avenue, Ikeja", city: "Lagos", state: "Lagos" },
  { street: "Obafemi Awolowo Way, Ikeja", city: "Lagos", state: "Lagos" },
  { street: "Isheri-Igando Road, Igando", city: "Lagos", state: "Lagos" },
  { street: "Ago Palace Way, Okota", city: "Lagos", state: "Lagos" },
  { street: "Festac Town 2nd Avenue, Festac", city: "Lagos", state: "Lagos" },
  { street: "Ikorodu Road, Maryland", city: "Lagos", state: "Lagos" },
  { street: "Old Lagos Road, Ota", city: "Ota", state: "Ogun" },
];

const LAGOS_ISLAND: readonly SeedAddress[] = [
  { street: "Admiralty Way, Lekki Phase 1", city: "Lagos", state: "Lagos" },
  { street: "Chevron Drive, Lekki", city: "Lagos", state: "Lagos" },
  { street: "Ajose Adeogun Street, Victoria Island", city: "Lagos", state: "Lagos" },
  { street: "Awolowo Road, Ikoyi", city: "Lagos", state: "Lagos" },
  { street: "Fola Osibo Road, Lekki Phase 1", city: "Lagos", state: "Lagos" },
  { street: "Abraham Adesanya Road, Ajah", city: "Lagos", state: "Lagos" },
  { street: "Orchid Road, Lafiaji", city: "Lagos", state: "Lagos" },
  { street: "Freedom Way, Lekki", city: "Lagos", state: "Lagos" },
  { street: "Ikota Road, Ikota", city: "Lagos", state: "Lagos" },
  { street: "Sangotedo Road, Sangotedo", city: "Lagos", state: "Lagos" },
];

const OGUN_CORRIDOR: readonly SeedAddress[] = [
  { street: "Redemption Camp Road, Redemption City", city: "Mowe", state: "Ogun" },
  { street: "Ofada Road, Mowe", city: "Mowe", state: "Ogun" },
  { street: "Ibafo-Isheri Road, Ibafo", city: "Ibafo", state: "Ogun" },
  { street: "Magboro Road, Magboro", city: "Magboro", state: "Ogun" },
  { street: "Arepo Estate Road, Arepo", city: "Arepo", state: "Ogun" },
  { street: "Kara Road, Isheri", city: "Isheri", state: "Ogun" },
  { street: "Sagamu-Benin Expressway, Sagamu", city: "Sagamu", state: "Ogun" },
  { street: "Oke-Ilewo Road, Abeokuta", city: "Abeokuta", state: "Ogun" },
  { street: "Old Lagos Road, Ota", city: "Ota", state: "Ogun" },
  { street: "Ikorodu Road, Ojota", city: "Lagos", state: "Lagos" },
  { street: "Allen Avenue, Ikeja", city: "Lagos", state: "Lagos" },
  { street: "Ring Road", city: "Ibadan", state: "Oyo" },
];

export const HOSPITALS: readonly HospitalProfile[] = [
  {
    slug: "rhv",
    tenantId: "TEN-001",
    name: "Redeemer's Health Village",
    shortName: "RHV IVF Centre",
    tagline: "Fertility & IVF care, Redemption City",
    primaryColor: "#0F766E",
    address: "Redemption City, KM 46 Lagos–Ibadan Expressway, Mowe, Ogun State",
    city: "Mowe",
    phone: "08030000900",
    email: "ivf@rhvivf.ng",
    plan: "enterprise",
    feePercent: 1,
    feeCap: 0,
    aiEnabled: true,
    settlement: { bankName: "Guaranty Trust Bank", accountNumber: "0123456789", accountName: "REDEEMERS HEALTH VILLAGE" },
    subaccountCode: "ACCT_rhv7x2k9d1",
    goLive: "2024-03-04",
    paidUntilOffset: 26,
    branch: {
      name: "RHV IVF Centre, Redemption City",
      short: "Redemption City",
      address: "Redemption City, KM 46 Lagos–Ibadan Expressway, Mowe, Ogun State",
    },
    staffDomain: "rhvivf.ng",
    staffNames: { S18: "Olumide Akinwale" },
    admin: { name: "Olumide Akinwale", email: "olumide.akinwale@rhvivf.ng", phone: "08030000118" },
    volume: { start: 6, now: 14 },
    addresses: OGUN_CORRIDOR,
    seed: 20240304,
  },
  {
    slug: "medicare",
    tenantId: "TEN-002",
    name: "Medicare Hospital",
    shortName: "Medicare Fertility",
    tagline: "Women's health & fertility, Surulere",
    primaryColor: "#1D4ED8",
    address: "14 Adeniran Ogunsanya Street, Surulere, Lagos",
    city: "Lagos",
    phone: "08031000900",
    email: "fertility@medicarehospital.ng",
    plan: "professional",
    feePercent: 1.25,
    feeCap: 5_000,
    aiEnabled: true,
    settlement: { bankName: "Zenith Bank", accountNumber: "1012345678", accountName: "MEDICARE HOSPITAL LTD" },
    subaccountCode: "ACCT_mdc4m8q2z7",
    goLive: "2023-11-13",
    paidUntilOffset: 11,
    branch: {
      name: "Medicare Hospital, Surulere",
      short: "Surulere",
      address: "14 Adeniran Ogunsanya Street, Surulere, Lagos",
    },
    staffDomain: "medicarehospital.ng",
    staffNames: {
      S01: "Dr. Olufemi Adesanya",
      S02: "Dr. Nkiru Obiechina",
      S03: "Dr. Garba Sule",
      S04: "Ikenna Mbah",
      S05: "Rukayat Balogun",
      S06: "Esther Okon",
      S07: "Patience Akpan",
      S08: "Hauwa Yusuf",
      S09: "Bimpe Adewunmi",
      S10: "Ahmed Danjuma",
      S11: "Felix Onuoha",
      S12: "Lilian Ekanem",
      S13: "Morenike Daramola",
      S14: "Victor Agu",
      S15: "Ireti Coker",
      S16: "Mercy Udoh",
      S17: "Rita Ogbu",
      S18: "Kayode Fashanu",
    },
    admin: { name: "Kayode Fashanu", email: "kayode.fashanu@medicarehospital.ng", phone: "08031000118" },
    volume: { start: 7, now: 12 },
    addresses: LAGOS_MAINLAND,
    seed: 20231113,
  },
  {
    slug: "lagoon",
    tenantId: "TEN-003",
    name: "Lagoon Fertility Centre",
    shortName: "Lagoon Fertility",
    tagline: "Fertility & women's health, Lekki",
    primaryColor: "#6D28D9",
    address: "14 Admiralty Way, Lekki Phase 1, Lagos",
    city: "Lagos",
    phone: "08032000900",
    email: "care@lagoonfertility.ng",
    plan: "professional",
    feePercent: 1.25,
    feeCap: 5_000,
    aiEnabled: true,
    settlement: { bankName: "Access Bank", accountNumber: "0698765432", accountName: "LAGOON FERTILITY CENTRE" },
    subaccountCode: "ACCT_lgn9c3v5h0",
    goLive: "2025-10-06",
    paidUntilOffset: -3,
    branch: { name: "Lagoon Fertility Centre, Lekki", short: "Lekki", address: "14 Admiralty Way, Lekki Phase 1, Lagos" },
    staffDomain: "lagoonfertility.ng",
    staffNames: {
      S01: "Dr. Ruth Ekwueme",
      S02: "Dr. Wale Ogundipe",
      S03: "Dr. Bashir Aliyu",
      S04: "Chisom Nnaji",
      S05: "Tolani Ayeni",
      S06: "Joyce Effiong",
      S07: "Comfort Isah",
      S08: "Adanna Ukeje",
      S09: "Yewande Lawson",
      S10: "Emmanuel Ochei",
      S11: "Musa Garba",
      S12: "Nifemi Bankole",
      S13: "Chioma Arinze",
      S14: "Kunle Oyebanji",
      S15: "Halima Shehu",
      S16: "Sandra Etuk",
      S17: "Precious Oke",
      S18: "Adaeze Uba",
    },
    admin: { name: "Adaeze Uba", email: "adaeze.uba@lagoonfertility.ng", phone: "08032000118" },
    volume: { start: 3, now: 8 },
    addresses: LAGOS_ISLAND,
    seed: 20251006,
  },
];

export const DEFAULT_HOSPITAL = "rhv";

export function hospitalProfile(slug: string): HospitalProfile | undefined {
  return HOSPITALS.find((h) => h.slug === slug);
}
