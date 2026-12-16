<script lang="ts">
	import * as m from '#lib/paraglide/messages.js';
	import { toast } from '#lib/services/toast.js';
	import { graphEngine } from '#lib/graph/GraphEngine.svelte.js';
	import { analyticsService } from '#lib/services/analytics-service.svelte.js';
	import Button from '../atoms/Button.svelte';
	import { Camera } from '@lucide/svelte';

	import { exportBackgroundFills, resolveLightTheme } from '#lib/utils/light-theme.js';
	import { fetchAsDataUrl, rasterizeSvg } from '#lib/utils/export-fonts.js';
	import { saveImage } from '#lib/utils/save-image.js';

	async function inlineImageHref(image: SVGImageElement): Promise<void> {
		const href =
			image.getAttribute('href') ?? image.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
		if (!href || href.startsWith('data:')) return;
		const dataUrl = await fetchAsDataUrl(href);
		if (!dataUrl) return; // the image will simply be missing from the PNG
		image.setAttribute('href', dataUrl);
		image.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
	}

	async function drawScreenshot(): Promise<Blob> {
		const svgNode = graphEngine.svg.node();
		if (!svgNode) throw new Error('The graph has no SVG');

		const clone = svgNode.cloneNode(true) as SVGSVGElement;

		clone.querySelectorAll('.y-scaler-handle').forEach((el) => el.remove());

		await Promise.all(Array.from(clone.querySelectorAll('image')).map((el) => inlineImageHref(el)));

		// Get dimensions from viewBox
		const viewBox = svgNode.getAttribute('viewBox');
		const [, , vbWidth, vbHeight] = (viewBox ?? '0 0 800 450').split(' ').map(Number);
		clone.setAttribute('width', String(vbWidth));
		clone.setAttribute('height', String(vbHeight));

		// Mount the clone in a hidden container that carries the light palette inline, so
		// var(--color-*) references resolve to light values regardless of the active theme
		// (`.dark` on <html> would otherwise win by inheritance). The palette is read from the
		// loaded theme.css, so an operator's own light theme is what gets exported.
		const lightVars = resolveLightTheme();
		const lightContainer = document.createElement('div');
		lightContainer.style.cssText =
			'position:absolute;left:-9999px;top:0;visibility:hidden;pointer-events:none;';
		for (const [name, value] of Object.entries(lightVars)) {
			lightContainer.style.setProperty(name, value);
		}
		lightContainer.appendChild(clone);
		document.body.appendChild(lightContainer);

		try {
			// Apply computed styles to all elements in the clone (read from the
			// clone so styles resolve under the forced light-theme container).
			const cloneElements = clone.querySelectorAll('*');
			const styleProps = [
				'fill',
				'stroke',
				'font-size',
				'font-family',
				'font-weight',
				'opacity',
				'stroke-width',
				'stroke-dasharray'
			];
			cloneElements.forEach((el) => {
				const computed = getComputedStyle(el);
				const cloneEl = el as HTMLElement;
				for (const prop of styleProps) {
					const val = computed.getPropertyValue(prop);
					if (val) cloneEl.style.setProperty(prop, val);
				}
			});

			// Pure white, plus the light theme's own graph background when it sets one.
			const bgRects = exportBackgroundFills(lightVars).map((fill) => {
				const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
				rect.setAttribute('width', String(vbWidth));
				rect.setAttribute('height', String(vbHeight));
				rect.setAttribute('fill', fill);
				return rect;
			});
			clone.prepend(...bgRects);
		} finally {
			lightContainer.remove();
		}

		const canvas = await rasterizeSvg(clone, vbWidth, vbHeight, 2);
		return new Promise((resolve, reject) => {
			canvas.toBlob(
				(png) => (png ? resolve(png) : reject(new Error('The PNG could not be encoded'))),
				'image/png'
			);
		});
	}

	async function save(png: Blob, onTapExpired?: () => void) {
		const saved = await saveImage(png, 'graph.png', onTapExpired);
		if (saved) toast.success(m.screenshot_button_label());
	}

	/** iOS no longer counts the tap on the button, so this asks for another one. */
	function offerShare(png: Blob) {
		toast.message(m.screenshot_button_ready(), {
			id: 'screenshot-ready',
			duration: Infinity,
			action: { label: m.share_button_label(), onClick: () => void save(png) }
		});
	}

	let exporting = $state(false);

	async function onclick() {
		analyticsService.trackGeneralEvent('clicked_download');
		// `svg` is only set by `init()`, whatever its type says.
		if (!graphEngine.isInitialized) return;
		exporting = true;
		try {
			const png = await drawScreenshot();
			await save(png, () => offerShare(png));
		} catch (error) {
			console.error('Screenshot failed:', error);
			toast.error(m.screenshot_button_failed());
		} finally {
			exporting = false;
		}
	}
</script>

<Button
	label={m.screenshot_button_label()}
	{onclick}
	blocked={exporting}
	variant="muted"
	size="toolbar"
>
	{#snippet icon()}<Camera class="h-4 w-4" aria-hidden="true" />{/snippet}
</Button>
