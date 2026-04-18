/**
 * Structured SEO result returned by the LLM via Flowise.
 */
export interface SeoResult {
  /** SEO <title> tag (≤ 60 characters) */
  title: string;

  /** <meta name="description"> content (120–160 characters) */
  meta_description: string;

  /** Page H1 heading */
  h1: string;

  /** 2–3 sentence product description for the page body */
  description: string;

  /** 3–5 short USP bullet points */
  bullets: string[];
}
