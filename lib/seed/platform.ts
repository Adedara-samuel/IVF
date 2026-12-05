import type {
  Plan,
  PlatformAuditEvent,
  SubscriptionInvoice,
  SupportTicket,
  Tenant,
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from "@/lib/schemas/platform";
import { PLANS } from "@/lib/schemas/platform";
import { HOSPITALS, type HospitalProfile } from "@/lib/seed/hospitals";
import { createRng } from "@/lib/seed/rng";
import { shiftDate, todayIso } from "@/lib/utils/dates";
import { pad } from "@/lib/utils/ids";

/** Plan history: hospitals start small and upgrade as volumes grow. */
const PLAN_CHANGES: Record<string, { from: string; plan: Plan }[]> = {
  rhv: [
    { from: "2024-01-08", plan: "professional" },
    { from: "2025-04-01", plan: "enterprise" },
  ],
  medicare: [
    { from: "2022-12-05", plan: "starter" },
    { from: "2023-09-01", plan: "professional" },
  ],
  lagoon: [
    { from: "2023-06-12", plan: "starter" },
    { from: "2024-10-01", plan: "professional" },
  ],
};

const planOn = (p: HospitalProfile, date: string): Plan =>
  [...(PLAN_CHANGES[p.slug] ?? [])].reverse().find((c) => c.from <= date)?.plan ?? p.plan;

export function seedTenantsFor(today: string = todayIso()): Tenant[] {
  return HOSPITALS.map((p) => ({
    id: p.tenantId,
    slug: p.slug,
    name: p.name,
    shortName: p.shortName,
    tagline: p.tagline,
    primaryColor: p.primaryColor,
    address: p.address,
    city: p.city,
    phone: p.phone,
    email: p.email,
    plan: p.plan,
    feePercent: p.feePercent,
    feeCap: p.feeCap,
    aiEnabled: p.aiEnabled,
    settlement: p.settlement,
    subaccountCode: p.subaccountCode,
    paidUntil: shiftDate(today, p.paidUntilOffset),
    suspended: false,
    dataMode: "sample" as const,
    admin: p.admin,
    createdAt: `${shiftDate(p.goLive, -14)}T09:00:00.000Z`,
  }));
}

/** Monthly subscription payments from each hospital's onboarding up to its current paid-until date. */
export function seedInvoicesFor(tenants: Tenant[]): SubscriptionInvoice[] {
  const drafts: Omit<SubscriptionInvoice, "id" | "number">[] = [];
  const rng = createRng(4242);
  tenants.forEach((t) => {
    const p = HOSPITALS.find((h) => h.slug === t.slug);
    if (!p) return;
    let periodFrom = shiftDate(p.goLive, -14);
    while (periodFrom < t.paidUntil) {
      const plan = planOn(p, periodFrom);
      // RHV prepays a year at a time since moving to Enterprise (2 months free)
      let months = t.slug === "rhv" && plan === "enterprise" ? 12 : 1;
      let periodTo = shiftDate(periodFrom, months * 30 - 1);
      if (periodTo > t.paidUntil) {
        periodTo = t.paidUntil;
        months = Math.max(1, Math.round((Date.parse(periodTo) - Date.parse(periodFrom)) / 86_400_000 / 30));
      }
      const amount = months === 12 ? PLANS[plan].monthly * 10 : PLANS[plan].monthly * months;
      const card = rng.chance(0.7);
      drafts.push({
        tenantSlug: t.slug,
        plan,
        months,
        amount,
        method: card ? "card" : "bank-transfer",
        reference: card ? `PSK_SUB_${rng.int(100000, 999999)}` : `TRF${rng.int(10000000, 99999999)}`,
        periodFrom,
        periodTo,
        paidBy: t.admin.name,
        paidAt: `${shiftDate(periodFrom, -rng.int(0, 3))}T${pad(rng.int(9, 16), 2)}:${pad(rng.int(0, 59), 2)}:00.000Z`,
      });
      periodFrom = shiftDate(periodTo, 1);
    }
  });
  return drafts
    .sort((a, b) => a.paidAt.localeCompare(b.paidAt))
    .map((d, k) => ({ ...d, id: `INV-S${k + 1}`, number: `OVC-INV-${pad(k + 1, 5)}` }));
}

interface TicketDraft {
  slug: string;
  daysAgo: number;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  by: string;
  email: string;
  thread: [boolean, string, number][];
}

/** Support tickets over the years; the last few are still open. */
export function seedTicketsFor(today: string = todayIso()): SupportTicket[] {
  const at = (days: number, minutes: number) =>
    new Date(Date.parse(`${shiftDate(today, -days)}T08:30:00.000Z`) + minutes * 60_000).toISOString();
  const drafts: TicketDraft[] = [
    { slug: "medicare", daysAgo: 1100, subject: "Help importing our existing patient list", category: "training", priority: "normal", status: "closed", by: "Kayode Fashanu", email: "kayode.fashanu@medicarehospital.ng", thread: [[false, "We have about 400 patients in Excel. Can you help us bring them into Overcare?", 0], [true, "Yes — send the sheet with PRN, names, phone and DOB columns and we will import it this week.", 90], [false, "Sent. Thank you.", 200], [true, "Done: 412 patients imported. Please spot-check a few files.", 2900]] },
    { slug: "medicare", daysAgo: 980, subject: "Training session for nurses on stimulation charts", category: "training", priority: "low", status: "closed", by: "Esther Okon", email: "esther.okon@medicarehospital.ng", thread: [[false, "Our new nurses need a walkthrough of the stimulation monitoring screen.", 0], [true, "Booked for Thursday 10:00 on Google Meet; link sent to your email.", 120]] },
    { slug: "rhv", daysAgo: 990, subject: "Receipt printer cuts off the last line", category: "technical", priority: "normal", status: "closed", by: "Sade Johnson", email: "sade.johnson@rhvivf.ng", thread: [[false, "On the front-desk printer the balance line of receipts is cut off. Chrome on Windows.", 0], [true, "Please set the paper size to A4 in the print dialog (it was on Letter).", 140], [false, "Confirmed, that fixed it. Thank you!", 1400]] },
    { slug: "medicare", daysAgo: 860, subject: "Upgrade to Professional plan", category: "billing", priority: "normal", status: "closed", by: "Kayode Fashanu", email: "kayode.fashanu@medicarehospital.ng", thread: [[false, "We are opening a second consulting room and need the AI assistant. Please upgrade us.", 0], [true, "Upgraded to Professional from 1 June; the new price applies from your next renewal.", 60]] },
    { slug: "rhv", daysAgo: 720, subject: "Embryology witness PIN for a new embryologist", category: "technical", priority: "high", status: "closed", by: "Emeka Okoro", email: "emeka.okoro@rhvivf.ng", thread: [[false, "Our new embryologist cannot sign as witness on vitrification.", 0], [true, "The witness PIN is set per staff member by your admin under Administration → Users. Fixed for her account.", 45]] },
    { slug: "rhv", daysAgo: 610, subject: "Moving to the Enterprise plan with annual billing", category: "billing", priority: "normal", status: "closed", by: "Osaze Idemudia", email: "osaze.idemudia@rhvivf.ng", thread: [[false, "We would like annual billing and more branches. What are the options?", 0], [true, "Enterprise with annual prepayment gives two months free. Switched from 1 April.", 180]] },
    { slug: "medicare", daysAgo: 400, subject: "HMO claim export for Hygeia", category: "feature-request", priority: "normal", status: "resolved", by: "Morenike Daramola", email: "morenike.daramola@medicarehospital.ng", thread: [[false, "Can the HMO claims list be exported per HMO for monthly submission?", 0], [true, "Added: Billing → Claims now has an export button filtered by HMO.", 8000]] },
    { slug: "lagoon", daysAgo: 410, subject: "Onboarding checklist and staff accounts", category: "training", priority: "normal", status: "closed", by: "Adaeze Uba", email: "adaeze.uba@lagoonfertility.ng", thread: [[false, "We have created our 18 staff. What else should we set up before go-live on Monday?", 0], [true, "Set your price list, consent templates and the witness PINs. We'll join you on Monday morning.", 75]] },
    { slug: "lagoon", daysAgo: 300, subject: "Paystack settlement went to the wrong account", category: "payments", priority: "urgent", status: "closed", by: "Chioma Arinze", email: "chioma.arinze@lagoonfertility.ng", thread: [[false, "Yesterday's patient deposits have not reached our Access Bank account.", 0], [true, "The subaccount still had your old bank details. Updated and the pending settlement re-queued.", 50], [false, "Received this morning. Thanks.", 1500]] },
    { slug: "rhv", daysAgo: 160, subject: "Slow loading of the patient list on Monday mornings", category: "technical", priority: "normal", status: "resolved", by: "Peace Ogaga", email: "peace.ogaga@rhvivf.ng", thread: [[false, "The patient list takes a long time to load at 8am when everyone signs in.", 0], [true, "We added an index on the patient register; it now loads in under a second.", 1200]] },
    { slug: "medicare", daysAgo: 40, subject: "Add a second branch (Ikeja)", category: "billing", priority: "normal", status: "in-progress", by: "Ireti Coker", email: "ireti.coker@medicarehospital.ng", thread: [[false, "We are opening an Ikeja clinic in January. How do we add it?", 0], [true, "Professional covers up to 5 branches. We'll set it up once you send the address.", 240]] },
    { slug: "rhv", daysAgo: 6, subject: "Wallet top-up shows pending for a family account", category: "payments", priority: "high", status: "open", by: "Sade Johnson", email: "sade.johnson@rhvivf.ng", thread: [[false, "A family paid ₦450,000 by transfer to their virtual account but it still shows pending.", 0]] },
    { slug: "lagoon", daysAgo: 2, subject: "Subscription renewal — can we pay by transfer?", category: "billing", priority: "high", status: "open", by: "Adaeze Uba", email: "adaeze.uba@lagoonfertility.ng", thread: [[false, "Our card was declined for this month's renewal. Can we pay by bank transfer instead?", 0]] },
  ];
  let m = 0;
  return drafts.map((d, k) => {
    const messages = d.thread.map(([fromPlatform, body, minutes]) => {
      m += 1;
      return { id: `TM-${m}`, author: fromPlatform ? "Overcare Support" : d.by, fromPlatform, body, at: at(d.daysAgo, minutes) };
    });
    return {
      id: `TKT-S${k + 1}`,
      number: `TKT-${pad(k + 1, 5)}`,
      tenantSlug: d.slug,
      subject: d.subject,
      category: d.category,
      priority: d.priority,
      status: d.status,
      raisedBy: d.by,
      raisedByEmail: d.email,
      messages,
      createdAt: messages[0]?.at ?? at(d.daysAgo, 0),
      updatedAt: messages[messages.length - 1]?.at ?? at(d.daysAgo, 0),
    };
  });
}

/** Platform log: onboarding and plan changes. */
export function seedPlatformAuditFor(): PlatformAuditEvent[] {
  const events: PlatformAuditEvent[] = [];
  HOSPITALS.forEach((p) => {
    events.push({
      id: `PAU-S-${p.slug}-1`,
      at: `${shiftDate(p.goLive, -14)}T09:00:00.000Z`,
      actor: "Super admin",
      tenantSlug: p.slug,
      summary: `Onboarded ${p.name} on the ${PLANS[(PLAN_CHANGES[p.slug] ?? [])[0]?.plan ?? p.plan].label} plan`,
    });
    (PLAN_CHANGES[p.slug] ?? []).slice(1).forEach((c, k) =>
      events.push({
        id: `PAU-S-${p.slug}-${k + 2}`,
        at: `${c.from}T10:00:00.000Z`,
        actor: "Super admin",
        tenantSlug: p.slug,
        summary: `Changed ${p.name} to the ${PLANS[c.plan].label} plan`,
      }),
    );
  });
  return events.sort((a, b) => a.at.localeCompare(b.at));
}
