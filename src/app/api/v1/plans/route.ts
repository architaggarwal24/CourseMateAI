// Every plan (prices in INR, limits, features) and how sign-up works here. No login needed.
import { provider } from "@/server/account/billing";
import { plansCatalog } from "@/server/plans";
import { api } from "@/server/route";

export const dynamic = "force-dynamic";

export const GET = api(async () => ({
  plans: plansCatalog(),
  payments_enabled: provider() !== null, currency: "INR",
}));
