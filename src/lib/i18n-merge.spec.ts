/**
 * The key-by-key merge behind `scripts/merge-translations.js` and the `/tidy` workflow. It lives
 * here because the test run only looks under `src/`.
 */
import { describe, it, expect } from 'vitest';

type Messages = Record<string, unknown>;
type Files = Record<string, Messages>;
type Merged = { merged: Messages | null; conflicts: string[]; dropped: string[] };

// By URL, so svelte-check doesn't follow the import into the untyped build scripts.
const { mergeAll }: { mergeAll: (sides: Record<string, Files>) => Map<string, Merged> } =
	await import(/* @vite-ignore */ new URL('../../scripts/i18n-merge.js', import.meta.url).href);

const merge = (base: Files, main: Files, pr: Files) => mergeAll({ base, main, pr });

describe('the translation merge', () => {
	it('takes keys the PR added next to ones main removed, in main order', () => {
		// PR #184: a fork behind main, where a line merge conflicts.
		const result = merge(
			{ 'en.json': { a: 'A', old: 'Old', z: 'Z' }, 'ru.json': { a: 'а', old: 'ст', z: 'я' } },
			{ 'en.json': { a: 'A', style: 'Style', z: 'Z' }, 'ru.json': { a: 'а', z: 'я' } },
			{
				'en.json': { a: 'A', old: 'Old', z: 'Z', style: 'Style' },
				'ru.json': { a: 'а', old: 'ст', style: 'стиль', z: 'я' }
			}
		);

		expect(Object.entries(result.get('en.json')!.merged!)).toEqual([
			['a', 'A'],
			['style', 'Style'],
			['z', 'Z']
		]);
		expect({ ...result.get('ru.json')!.merged }).toEqual({ a: 'а', style: 'стиль', z: 'я' });
		expect([...result.values()].flatMap((f) => f.conflicts)).toEqual([]);
	});

	it('reports a key both sides changed to different values', () => {
		const en = { 'en.json': { a: 'A' } };
		const result = merge(
			{ ...en, 'ru.json': { a: '1' } },
			{ ...en, 'ru.json': { a: '2' } },
			{ ...en, 'ru.json': { a: '3' } }
		);
		expect(result.get('ru.json')!.conflicts).toEqual(['a']);
	});

	it('keeps what only one side changed, deletions included', () => {
		const en = { 'en.json': { a: 'A', b: 'B', c: 'C' } };
		const result = merge(
			{ ...en, 'ru.json': { a: '1', b: '1', c: '1' } },
			{ ...en, 'ru.json': { a: '2', b: '1', c: '1' } },
			{ ...en, 'ru.json': { a: '1', b: '3' } }
		);
		expect({ ...result.get('ru.json')!.merged }).toEqual({ a: '2', b: '3' });
	});

	it('drops a translation of a key main removed, and says so', () => {
		const result = merge(
			{ 'en.json': { a: 'A', old: 'Old' }, 'ru.json': { a: 'а' } },
			{ 'en.json': { a: 'A' }, 'ru.json': { a: 'а' } },
			{ 'en.json': { a: 'A', old: 'Old' }, 'ru.json': { a: 'а', old: 'старый' } }
		);
		expect({ ...result.get('ru.json')!.merged }).toEqual({ a: 'а' });
		expect(result.get('ru.json')!.dropped).toEqual(['old']);
	});

	it("keeps the PR's text in a staging entry main changed or removed", () => {
		const staging = '_missing_translations_ru.json';
		const en = { 'en.json': { a: 'A', b: 'B' } };
		const result = merge(
			{ ...en, [staging]: { '@@info': ['1'], a: 'A', b: 'B' } },
			{ ...en, [staging]: { '@@info': ['2'], b: 'B!' } },
			{ ...en, [staging]: { '@@info': ['3'], a: 'а', b: 'б' } }
		);
		expect({ ...result.get(staging)!.merged }).toEqual({ '@@info': ['2'], a: 'а', b: 'б' });
		expect(result.get(staging)!.conflicts).toEqual([]);
	});

	it('gives an untranslated staging entry its current English', () => {
		// Left in the old wording, i18n:apply would take it for a translation.
		const staging = '_missing_translations_ru.json';
		const result = merge(
			{ 'en.json': { a: 'A', b: 'B' }, [staging]: { a: 'A', b: 'B' } },
			{ 'en.json': { a: 'A', b: 'B, reworded' }, [staging]: { a: 'A', b: 'B' } },
			{ 'en.json': { a: 'A', b: 'B' }, [staging]: { a: 'а', b: 'B' } }
		);
		expect({ ...result.get(staging)!.merged }).toEqual({ a: 'а', b: 'B, reworded' });
	});

	it('removes a staging file the PR finished, and keeps files the PR never had', () => {
		const staging = '_missing_translations_ru.json';
		const en = { 'en.json': { a: 'A' } };
		const result = merge(
			{ ...en, [staging]: { '@@info': ['1'], a: 'A' } },
			{ ...en, [staging]: { '@@info': ['1'], a: 'A' }, 'cs.json': { a: 'Á' } },
			en
		);
		expect(result.get(staging)!.merged).toBeNull();
		expect({ ...result.get('cs.json')!.merged }).toEqual({ a: 'Á' });
	});
});
