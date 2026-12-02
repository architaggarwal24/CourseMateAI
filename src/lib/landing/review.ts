// The landing page's one review (the product-page pass: one pull-quote, no box, no stars). It stays empty until the
// owner adds a review a real student gave, with their permission: the page never shows a made-up quote. Set it to an
// object to show it, for example:
//   export const REVIEW: Review | null = { quote: "…", name: "Priya S.", detail: "Class 12, Delhi" };

export interface Review {
  /** The student's words, as they gave them. */
  quote: string;
  /** How they asked to be named. */
  name: string;
  /** One short line after the name: their class, course or city. */
  detail?: string;
}

export const REVIEW: Review | null = null;
