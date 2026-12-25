/** squig.link commercial integration: shop links and sponsors. */

// ── Shop Links (from shoplinks.json) ─────────────────────────────────────────

export interface ShopLinkEntry {
	model: string;
	squiglink_url: string;
	embed_code: string;
	type: string;
	hfg_com: string;
	hfg_amzus: string;
	hfg_amzjp: string;
	hfg_ali: string;
}

// ── Sponsor Detail (from sponsorDetails in shoplinks.js) ─────────────────────
export interface SponsorDetail {
	sponsorName: string;
	sponsorLogo: string;
	utmParams: string;
}

// ── Sponsor Content (from contentSponsor in squiglink-intro.js) ──────────────

export interface SponsorContent {
	sponsorId: string;
	heading: string;
	sponsorshipName: string;
	sponsorLogo: string;
	sponsorMessage: string;
	type: string;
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
