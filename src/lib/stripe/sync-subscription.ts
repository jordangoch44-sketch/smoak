import type Stripe from "stripe";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import {
  higherMembershipPlan,
  isAdminOverrideActive,
} from "@/lib/admin-plan-override";
import { setSpecialistProfileMembership } from "@/lib/profiles/specialist-profiles-db";
import { parseMembershipPlan } from "@/lib/specialist-premium";
import {
  entitlementsFromProducts,
  isMembershipProduct,
  resolveProductKeyFromStripe,
  type SmoacStripeProductKey,
} from "@/lib/stripe/products";
import { syncBoostCouponsForMembership } from "@/lib/stripe/pro-plus-boost";
import {
  campaignFromBillingRow,
  mergeCampaignPlacementFlags,
} from "@/lib/stripe/activate-boost-campaign";

const ACTIVE_STATUSES = new Set(["active", "trialing"]);

export function subscriptionGrantsPremium(
  status: string | null | undefined
): boolean {
  return Boolean(status && ACTIVE_STATUSES.has(status));
}

function periodEndIso(subscription: Stripe.Subscription): string | null {
  const periodEndSec = (
    subscription as Stripe.Subscription & {
      current_period_end?: number;
    }
  ).current_period_end;
  return typeof periodEndSec === "number"
    ? new Date(periodEndSec * 1000).toISOString()
    : null;
}

function productsFromSubscription(
  subscription: Stripe.Subscription
): SmoacStripeProductKey[] {
  if (!subscriptionGrantsPremium(subscription.status)) return [];

  const keys: SmoacStripeProductKey[] = [];
  for (const item of subscription.items.data) {
    const price = item.price;
    const priceId = typeof price?.id === "string" ? price.id : null;
    const meta = {
      ...(typeof price?.metadata === "object" && price.metadata
        ? price.metadata
        : {}),
      ...(subscription.metadata ?? {}),
    } as Record<string, string>;
    const key = resolveProductKeyFromStripe({ priceId, metadata: meta });
    if (key) keys.push(key);
  }

  /* Legacy: single-item Pro sub with only plan metadata */
  if (keys.length === 0) {
    const legacy = resolveProductKeyFromStripe({
      priceId: subscription.items.data[0]?.price?.id ?? null,
      metadata: (subscription.metadata ?? {}) as Record<string, string>,
    });
    if (legacy) keys.push(legacy);
  }

  return keys;
}

/**
 * List every active/trialing subscription for a customer and derive entitlements.
 * Prefer this after any subscription create/update/delete.
 */
export async function syncSpecialistCustomerBilling(input: {
  userId: string;
  specialistProfileId?: string | null;
  customerId: string;
}): Promise<void> {
  const { getStripe } = await import("@/lib/stripe/config");
  const stripe = getStripe();
  const supabase = createSupabaseServiceClient();
  if (!stripe || !supabase) {
    console.error("[stripe] sync unavailable — missing stripe or service client");
    return;
  }

  const list = await stripe.subscriptions.list({
    customer: input.customerId,
    status: "all",
    limit: 40,
    expand: ["data.items.data.price"],
  });

  const activeSubs = list.data.filter((sub) =>
    subscriptionGrantsPremium(sub.status)
  );

  /* Prefer higher membership; cancel lower-tier membership subs to avoid double bill */
  const membershipSubs = activeSubs.filter((sub) =>
    productsFromSubscription(sub).some(isMembershipProduct)
  );
  const hasPlatinum = membershipSubs.some((sub) =>
    productsFromSubscription(sub).includes("platinum")
  );
  if (hasPlatinum) {
    for (const sub of membershipSubs) {
      const products = productsFromSubscription(sub);
      if (products.includes("premium") && !products.includes("platinum")) {
        try {
          await stripe.subscriptions.cancel(sub.id);
        } catch (err) {
          console.error("[stripe] failed to cancel lower-tier sub:", err);
        }
      }
    }
  }

  const refreshed = hasPlatinum
    ? (
        await stripe.subscriptions.list({
          customer: input.customerId,
          status: "all",
          limit: 40,
          expand: ["data.items.data.price"],
        })
      ).data.filter((sub) => subscriptionGrantsPremium(sub.status))
    : activeSubs;

  const productKeys = [
    ...new Set(refreshed.flatMap((sub) => productsFromSubscription(sub))),
  ];
  const entitlements = entitlementsFromProducts(productKeys);

  const { data: billingRow } = await supabase
    .from("specialist_billing")
    .select(
      "boost_campaign_product, boost_campaign_ends_at, boost_campaign_payment_intent_id, admin_override_plan, admin_override_ends_at, admin_override_granted_at, admin_override_granted_by"
    )
    .eq("user_id", input.userId)
    .maybeSingle();
  const campaignFlags = mergeCampaignPlacementFlags({
    featured: entitlements.featured,
    sponsored: entitlements.sponsored,
    categorySpotlight: entitlements.categorySpotlight,
    topRanked: entitlements.topRanked,
    campaign: campaignFromBillingRow(billingRow),
  });

  const productKeysBySubscription = new Map<
    string,
    readonly SmoacStripeProductKey[]
  >();
  for (const sub of refreshed) {
    productKeysBySubscription.set(sub.id, productsFromSubscription(sub));
  }
  await syncBoostCouponsForMembership({
    stripe,
    subscriptions: refreshed,
    productKeysBySubscription,
    plan: entitlements.plan,
  });

  const primarySub =
    refreshed.find((sub) =>
      productsFromSubscription(sub).some(isMembershipProduct)
    ) ?? refreshed[0] ?? null;

  const priceId =
    typeof primarySub?.items.data[0]?.price?.id === "string"
      ? primarySub.items.data[0].price.id
      : null;

  const status = primarySub?.status ?? (refreshed.length ? "active" : "canceled");

  const overridePlan = isAdminOverrideActive(
    billingRow?.admin_override_plan,
    billingRow?.admin_override_ends_at
  )
    ? parseMembershipPlan(billingRow?.admin_override_plan)
    : null;
  let effectivePlan = entitlements.plan;
  if (overridePlan === "free") {
    effectivePlan = "free";
  } else if (overridePlan) {
    effectivePlan = higherMembershipPlan(entitlements.plan, overridePlan);
  }

  const { error: billingError } = await supabase.from("specialist_billing").upsert(
    {
      user_id: input.userId,
      specialist_profile_id: input.specialistProfileId ?? null,
      stripe_customer_id: input.customerId,
      stripe_subscription_id: primarySub?.id ?? null,
      stripe_price_id: priceId,
      status: primarySub ? status : refreshed.length === 0 ? "canceled" : status,
      current_period_end: primarySub ? periodEndIso(primarySub) : null,
      cancel_at_period_end: Boolean(primarySub?.cancel_at_period_end),
      plan: entitlements.plan,
      active_addons: entitlements.activeAddons,
      admin_override_plan: billingRow?.admin_override_plan ?? null,
      admin_override_ends_at: billingRow?.admin_override_ends_at ?? null,
      admin_override_granted_at: billingRow?.admin_override_granted_at ?? null,
      admin_override_granted_by: billingRow?.admin_override_granted_by ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (billingError) {
    console.error("[stripe] billing upsert failed:", billingError.message);
  }

  /* Preserve complimentary trial / admin grant if Stripe membership is free */
  let isPremium = effectivePlan !== "free";
  if (!isPremium) {
    const { data: role } = await supabase
      .from("user_roles")
      .select("premium_trial_ends_at")
      .eq("user_id", input.userId)
      .maybeSingle();
    const ends = role?.premium_trial_ends_at
      ? Date.parse(String(role.premium_trial_ends_at))
      : NaN;
    if (Number.isFinite(ends) && ends > Date.now()) {
      isPremium = true;
    }
  }

  const membershipPlan =
    isPremium && effectivePlan === "free" ? "premium" : effectivePlan;

  const { error: roleError } = await supabase
    .from("user_roles")
    .update({ is_premium: isPremium })
    .eq("user_id", input.userId);

  if (roleError) {
    console.error("[stripe] user_roles is_premium sync failed:", roleError.message);
  }

  let specialistProfileId = input.specialistProfileId ?? null;
  if (!specialistProfileId) {
    const { data: profileRow } = await supabase
      .from("specialist_profiles")
      .select("id")
      .eq("user_id", input.userId)
      .maybeSingle();
    specialistProfileId =
      typeof profileRow?.id === "string" ? profileRow.id : null;
  }

  if (specialistProfileId) {
    const membership = await setSpecialistProfileMembership(
      supabase,
      specialistProfileId,
      membershipPlan
    );
    if (!membership.ok) {
      console.error(
        "[stripe] profile membership sync failed:",
        membership.message
      );
    }
    const { error } = await supabase
      .from("specialist_profiles")
      .update({
        featured: campaignFlags.featured,
        sponsored: campaignFlags.sponsored,
        top_ranked: campaignFlags.topRanked,
        category_spotlight: campaignFlags.categorySpotlight,
        updated_at: new Date().toISOString(),
      })
      .eq("id", specialistProfileId);
    if (error) {
      console.error("[stripe] profile placement sync failed:", error.message);
    }
  } else {
    const { error } = await supabase
      .from("specialist_profiles")
      .update({
        is_premium: isPremium,
        featured: campaignFlags.featured,
        sponsored: campaignFlags.sponsored,
        top_ranked: campaignFlags.topRanked,
        category_spotlight: campaignFlags.categorySpotlight,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", input.userId);
    if (error) {
      console.error("[stripe] profile entitlement sync failed:", error.message);
    }
  }
}

/**
 * Upsert billing from a single subscription event — re-aggregates all customer subs.
 */
export async function syncSpecialistSubscription(input: {
  userId: string;
  specialistProfileId?: string | null;
  customerId: string;
  subscription: Stripe.Subscription;
}): Promise<void> {
  await syncSpecialistCustomerBilling({
    userId: input.userId,
    specialistProfileId: input.specialistProfileId,
    customerId: input.customerId,
  });
}

export async function clearSpecialistSubscription(input: {
  userId: string;
  specialistProfileId?: string | null;
  customerId?: string | null;
}): Promise<void> {
  if (input.customerId) {
    await syncSpecialistCustomerBilling({
      userId: input.userId,
      specialistProfileId: input.specialistProfileId,
      customerId: input.customerId,
    });
    return;
  }

  const supabase = createSupabaseServiceClient();
  if (!supabase) return;

  const { data: billing } = await supabase
    .from("specialist_billing")
    .select("stripe_customer_id")
    .eq("user_id", input.userId)
    .maybeSingle();

  if (billing?.stripe_customer_id) {
    await syncSpecialistCustomerBilling({
      userId: input.userId,
      specialistProfileId: input.specialistProfileId,
      customerId: billing.stripe_customer_id,
    });
    return;
  }

  await supabase
    .from("specialist_billing")
    .update({
      status: "canceled",
      stripe_subscription_id: null,
      plan: "free",
      active_addons: [],
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", input.userId);

  let isPremium = false;
  const { data: role } = await supabase
    .from("user_roles")
    .select("premium_trial_ends_at")
    .eq("user_id", input.userId)
    .maybeSingle();
  const ends = role?.premium_trial_ends_at
    ? Date.parse(String(role.premium_trial_ends_at))
    : NaN;
  if (Number.isFinite(ends) && ends > Date.now()) {
    isPremium = true;
  }

  await supabase
    .from("user_roles")
    .update({ is_premium: isPremium })
    .eq("user_id", input.userId);

  const profilePatch = {
    is_premium: isPremium,
    featured: false,
    sponsored: false,
    top_ranked: false,
    category_spotlight: false,
    updated_at: new Date().toISOString(),
  };

  if (input.specialistProfileId) {
    await supabase
      .from("specialist_profiles")
      .update(profilePatch)
      .eq("id", input.specialistProfileId);
  } else {
    await supabase
      .from("specialist_profiles")
      .update(profilePatch)
      .eq("user_id", input.userId);
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

function monthlyAmountFromPrice(
  amount: number,
  qty: number,
  interval: string | undefined,
  intervalCount: number
): number {
  let monthly = amount * qty;
  if (interval === "year") monthly = Math.round((amount * qty) / 12);
  else if (interval === "week") monthly = Math.round((amount * qty * 52) / 12);
  else if (interval === "day")
    monthly = Math.round((amount * qty * 30) / intervalCount);
  else if (interval === "month" && intervalCount > 1) {
    monthly = Math.round((amount * qty) / intervalCount);
  }
  return monthly;
}

/**
 * Sum active/trialing SMOAC subscription amounts for admin MRR (cents).
 * Only counts subscriptions that resolve to a known SMOAC price / metadata —
 * ignores unrelated Stripe account subscriptions.
 */
export async function fetchStripeMrrCents(): Promise<{
  mrrCents: number;
  membershipCents: number;
  addonCents: number;
  payingCount: number;
  dataSource: "stripe" | "unavailable";
} | null> {
  const { getStripe } = await import("@/lib/stripe/config");
  const {
    isAddonProduct,
    isMembershipProduct,
    resolveProductKeyFromStripe,
  } = await import("@/lib/stripe/products");
  const stripe = getStripe();
  if (!stripe) return null;

  let membershipCents = 0;
  let addonCents = 0;
  let payingCount = 0;
  let startingAfter: string | undefined;

  for (let page = 0; page < 20; page += 1) {
    const list = await stripe.subscriptions.list({
      status: "all",
      limit: 100,
      starting_after: startingAfter,
      expand: ["data.items.data.price"],
    });

    for (const sub of list.data) {
      if (!subscriptionGrantsPremium(sub.status)) continue;

      let subMonthly = 0;
      let subMembership = 0;
      let subAddon = 0;
      let hasSmoacItem = false;

      for (const item of sub.items.data) {
        const price = item.price;
        const priceId = typeof price?.id === "string" ? price.id : null;
        const meta = {
          ...(typeof price?.metadata === "object" && price.metadata
            ? price.metadata
            : {}),
          ...(sub.metadata ?? {}),
        } as Record<string, string>;

        const key = resolveProductKeyFromStripe({ priceId, metadata: meta });
        if (!key) continue;

        hasSmoacItem = true;
        const amount = price?.unit_amount ?? 0;
        const qty = item.quantity ?? 1;
        const interval = price?.recurring?.interval;
        const intervalCount = price?.recurring?.interval_count ?? 1;
        const monthly = monthlyAmountFromPrice(
          amount,
          qty,
          interval,
          intervalCount
        );
        subMonthly += monthly;
        if (isMembershipProduct(key)) subMembership += monthly;
        else if (isAddonProduct(key)) subAddon += monthly;
      }

      if (!hasSmoacItem) continue;
      payingCount += 1;
      membershipCents += subMembership;
      addonCents += subAddon;
      if (subMonthly > subMembership + subAddon) {
        membershipCents += subMonthly - subMembership - subAddon;
      }
    }

    if (!list.has_more) break;
    startingAfter = list.data[list.data.length - 1]?.id;
    if (!startingAfter) break;
  }

  return {
    mrrCents: membershipCents + addonCents,
    membershipCents,
    addonCents,
    payingCount,
    dataSource: "stripe",
  };
}

function invoicePaidAtMs(invoice: Stripe.Invoice): number {
  const paidAt = invoice.status_transitions?.paid_at;
  const created = invoice.created;
  const seconds = typeof paidAt === "number" ? paidAt : created;
  return seconds * 1000;
}

function smoacCentsFromInvoice(
  invoice: Stripe.Invoice,
  resolveProductKeyFromStripe: (input: {
    priceId?: string | null;
    metadata?: Record<string, string> | null;
  }) => string | null
): number {
  let matched = 0;
  const lines = invoice.lines?.data ?? [];
  for (const line of lines) {
    const price =
      "price" in line && line.price && typeof line.price === "object"
        ? line.price
        : null;
    const priceId =
      price && "id" in price && typeof price.id === "string" ? price.id : null;
    const priceMeta =
      price &&
      "metadata" in price &&
      price.metadata &&
      typeof price.metadata === "object"
        ? (price.metadata as Record<string, string>)
        : {};
    const key = resolveProductKeyFromStripe({
      priceId,
      metadata: {
        ...priceMeta,
        ...((invoice.metadata ?? {}) as Record<string, string>),
      },
    });
    if (!key) continue;
    const amount =
      "amount" in line && typeof line.amount === "number" ? line.amount : 0;
    matched += amount;
  }
  if (matched > 0) return matched;
  const invKey = resolveProductKeyFromStripe({
    metadata: (invoice.metadata ?? {}) as Record<string, string>,
  });
  if (invKey) return invoice.amount_paid ?? 0;
  return 0;
}

export interface StripeCollectedWeek {
  thisWeekCents: number;
  prevWeekCents: number;
  /** 7 daily buckets, oldest first */
  seriesCents: number[];
}

/**
 * Paid SMOAC invoices over the last 14 days, bucketed into the current 7-day
 * window vs the prior week. Filters to known SMOAC prices / metadata.
 */
export async function fetchStripeCollectedWeek(
  now = Date.now()
): Promise<StripeCollectedWeek | null> {
  const { getStripe } = await import("@/lib/stripe/config");
  const { resolveProductKeyFromStripe } = await import("@/lib/stripe/products");
  const stripe = getStripe();
  if (!stripe) return null;

  const seriesCents = [0, 0, 0, 0, 0, 0, 0];
  let prevWeekCents = 0;
  let startingAfter: string | undefined;
  const createdGte = Math.floor((now - 2 * WEEK_MS) / 1000);

  try {
    for (let page = 0; page < 10; page += 1) {
      const list = await stripe.invoices.list({
        status: "paid",
        created: { gte: createdGte },
        limit: 100,
        starting_after: startingAfter,
        expand: ["data.lines.data.price"],
      });

      for (const invoice of list.data) {
        const cents = smoacCentsFromInvoice(
          invoice,
          resolveProductKeyFromStripe
        );
        if (cents <= 0) continue;
        const paidAt = invoicePaidAtMs(invoice);
        const age = now - paidAt;
        if (age < 0) continue;
        if (age < WEEK_MS) {
          const bucket = Math.min(6, Math.max(0, 6 - Math.floor(age / DAY_MS)));
          seriesCents[bucket] += cents;
        } else if (age < 2 * WEEK_MS) {
          prevWeekCents += cents;
        }
      }

      if (!list.has_more) break;
      startingAfter = list.data[list.data.length - 1]?.id;
      if (!startingAfter) break;
    }
  } catch (err) {
    console.warn("[SMOAC admin] Stripe collected-week fetch failed:", err);
    return null;
  }

  return {
    thisWeekCents: seriesCents.reduce((sum, value) => sum + value, 0),
    prevWeekCents,
    seriesCents,
  };
}
