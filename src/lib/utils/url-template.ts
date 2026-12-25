export interface RankingUrlContext {
	type: string;
	brand: string;
	model: string;
	/**
	 * Anchor to use for `{slug}` instead of deriving one from `brand`/`model`.
	 *
	 * Set when a ranking sheet matched this device, because the sheet and the
	 * phone book spell devices differently — and it is the sheet's spelling the
	 * ranking page built its card anchor from.
	 */
	slug?: string;
}

export function buildRankingUrl(
	template: string | null | undefined,
	ctx: RankingUrlContext
): string | null {
	if (!template) return null;
	const { brand, model } = ctx;
	const slug = ctx.slug ?? (brand + '-' + model).toLowerCase().replace(/\s+/g, '-');
	const fullName = brand + ' ' + model;
	const values: Partial<Record<string, string>> = {
		type: encodeURIComponent(ctx.type),
		brand: encodeURIComponent(brand),
		model: encodeURIComponent(model),
		slug: encodeURIComponent(slug),
		fullName: encodeURIComponent(fullName)
	};
	return template.replace(/\{([a-zA-Z]+)\}/g, (_, k: string) => values[k] ?? '');
}
