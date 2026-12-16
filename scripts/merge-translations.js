/**
 * Merges a translation PR's messages/*.json into the checked-out branch key by key, and leaves the
 * result in the working tree. Nothing is committed.
 *
 * Why not `git merge`: it goes by line. It conflicts when main removed the lines next to the ones
 * the PR added, and it silently keeps both copies of a key the two sides added in different
 * places. By key, neither is a problem. Only a key both sides changed to different values is left
 * for a person; then nothing is written and the script exits 1.
 *
 * Usage, on an up-to-date main:
 *   git fetch origin pull/<number>/head
 *   node scripts/merge-translations.js FETCH_HEAD
 *
 * The i18n-tidy.yml workflow runs this and then i18n:tidy, and pushes the result to the PR.
 */

import { execFileSync } from 'child_process';
import { unlinkSync } from 'fs';
import { join } from 'path';
import {
	MESSAGES_DIR,
	MISSING_PREFIX,
	has,
	parseMessages,
	same,
	writeJson
} from './i18n-shared.js';
import { mergeAll } from './i18n-merge.js';

/** `en.json`, `pt-BR.json`, `_missing_translations_uk.json`; i18n-tidy.yml uses the same rule. */
const MESSAGES_FILE = /^(_missing_translations_)?[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*\.json$/;

const prRef = process.argv[2];
if (!prRef || prRef.startsWith('-')) {
	console.error('Usage: node scripts/merge-translations.js <ref of the PR branch>');
	process.exit(2);
}

const git = (...args) =>
	execFileSync('git', args, {
		cwd: join(MESSAGES_DIR, '..'),
		encoding: 'utf-8',
		maxBuffer: 64 * 1024 * 1024
	});

let failed = false;

/** Parsed messages files of a commit, by name. Regular files only: a PR could hold a symlink. */
const readCommit = (commit) => {
	const files = Object.create(null);
	for (const line of git('ls-tree', '-z', commit, 'messages/').split('\0')) {
		const [, mode, oid, name] = /^(\d+) blob (\w+)\tmessages\/(.+)$/.exec(line) ?? [];
		if (!mode?.startsWith('100') || !MESSAGES_FILE.test(name)) continue;
		const { obj, conflicts } = parseMessages(git('cat-file', 'blob', oid));
		files[name] = obj;
		if (commit !== pr) continue;
		for (const { key, line: at, firstLine } of conflicts) {
			failed = true;
			console.log(
				`${name}: '${key}' is on lines ${firstLine} and ${at} of the PR's file with different values. Remove one.`
			);
		}
	}
	return files;
};

const main = git('rev-parse', '--verify', 'HEAD^{commit}').trim();
const pr = git('rev-parse', '--verify', `${prRef}^{commit}`).trim();
const base = git('merge-base', main, pr).trim();

const files = { base: readCommit(base), main: readCommit(main), pr: readCommit(pr) };
const result = mergeAll(files);

// Merged by name, a renamed locale would lose what main changed under the old name.
// Rare enough to leave to a person, and harmless when main didn't touch the file.
const renames = git(
	...['diff', '-z', '-M', '--diff-filter=R', '--name-status', base, pr, '--', 'messages/']
).split('\0');
for (let i = 0; i + 2 < renames.length; i += 3) {
	const [from, to] = renames.slice(i + 1, i + 3).map((path) => path.slice('messages/'.length));
	if (from.startsWith(MISSING_PREFIX) || !files.base[from]) continue;
	if (same(files.base[from], files.main[from])) continue;
	failed = true;
	console.log(
		`${from}: the PR renames it to ${to}, and main changed it since. Merge main into the branch by hand.`
	);
}

for (const [name, { conflicts }] of result) {
	for (const key of conflicts) {
		failed = true;
		const show = (side) =>
			has(files[side][name] ?? {}, key) ? JSON.stringify(files[side][name][key]) : '(removed)';
		console.log(
			`${name}: '${key}' changed on both sides.\n  main: ${show('main')}\n  PR:   ${show('pr')}`
		);
	}
}
if (failed) process.exit(1);

for (const [name, { merged, dropped }] of result) {
	if (dropped.length > 0) {
		console.log(`${name}: dropped ${dropped.join(', ')} (main no longer has the key)`);
	}
	const before = files.main[name];
	if (merged === null) {
		if (before) unlinkSync(join(MESSAGES_DIR, name));
		continue;
	}
	// An unchanged file keeps main's bytes.
	if (before && same(Object.entries(before), Object.entries(merged))) continue;
	await writeJson(name, merged);
	const changes = Object.keys(merged).filter((k) => !before || !same(before[k], merged[k])).length;
	const removed = Object.keys(before ?? {}).filter((k) => !has(merged, k)).length;
	console.log(`${name}: ${changes} key(s) from the PR${removed ? `, ${removed} removed` : ''}`);
}
