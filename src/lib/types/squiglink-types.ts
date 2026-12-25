/** squig.link commercial integration: shop links and sponsors. */

// ── Shop Links (from shoplinks.json) ─────────────────────────────────────────

export interface ShopLinkEntry {
	model: string;
	hfg_com: string;
}

// ── Sponsor Detail (from sponsorDetails in shoplinks.js) ─────────────────────
export interface SponsorDetail {
	sponsorName: string;
	utmParams: string;
}

// ── Sponsor Content (from contentSponsor in squiglink-intro.js) ──────────────

export interface SponsorContent {
	sponsorId: string;
	heading: string;
	sponsorshipName: string;
	sponsorMessage: string;
	creative: string;
	creativeBgColor: string;
	ctaText: string;
	cta2Text?: string;
	ctaLink: string;
	cta2Link?: string;
}

// ── Sponsor Product Data ─────────────────────────────────────────────────────
export interface SponsorProductData {
	currentPrice: string;
	originalPrice: string | null;
	onSale: boolean;
}
