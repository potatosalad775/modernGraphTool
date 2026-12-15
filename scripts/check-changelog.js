// Fails when a change appends entries to a changelog section that has already shipped.
// A section ships with the release that sets package.json to its version, so a heading at or below
// the base's package.json version is closed. A release commit bumps the version and so may fill its
// own section; an edit to an existing line (a typo fix) is allowed, but not a new line beside it.
//
// Also fails when an entry of a section that has not shipped is longer than MAX_ENTRY characters,
// link targets not counted. An entry says what changed; the guide page it links holds the detail.
//
// Usage: node scripts/check-changelog.js [base]
// The base defaults to the merge base with origin/main, else HEAD. The working tree is compared,
// so uncommitted edits count.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const FILES = ['docs/src/content/docs/changelog.mdx', 'docs/src/content/docs/ko/changelog.mdx'];
const HEADING = /^#{2,3} v(\d+)\.(\d+)\.(\d+)\b/;
const MAX_ENTRY = 300;
// A link to the guide is what a short entry leans on, so its target is free.
const entryLength = (line) => line.trimEnd().replace(/\]\([^)]*\)/g, ']').length;

const git = (...args) =>
	execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const tryGit = (...args) => {
	try {
		return git(...args).trim();
	} catch {
		return '';
	}
};

const base = process.argv[2] ?? (tryGit('merge-base', 'HEAD', 'origin/main') || 'HEAD');
const parse = (version) => version.split('.').map(Number);
const released = parse(JSON.parse(git('show', `${base}:package.json`)).version);
const isReleased = ([a, b, c]) =>
	a < released[0] ||
	(a === released[0] && (b < released[1] || (b === released[1] && c <= released[2])));

const problems = [];
const tooLong = [];
for (const file of FILES) {
	const lines = readFileSync(file, 'utf8').split('\n');
	const sectionAt = (lineNumber) => {
		for (let index = lineNumber - 1; index >= 0; index--) {
			const match = HEADING.exec(lines[index]);
			if (match) return match.slice(1, 4).map(Number);
		}
		return null;
	};
	for (const [index, line] of lines.entries()) {
		if (!line.startsWith('- ') || entryLength(line) <= MAX_ENTRY) continue;
		const section = sectionAt(index);
		if (!section || isReleased(section)) continue;
		tooLong.push(`${file}:${index + 1} is ${entryLength(line)} characters, over ${MAX_ENTRY}`);
	}
	const diff = git('diff', '--no-color', '--no-ext-diff', '--unified=0', base, '--', file);
	for (const hunk of diff.split('\n@@').slice(1)) {
		const [header, ...body] = hunk.split('\n');
		const start = Number(/\+(\d+)/.exec(header)[1]);
		// Each removed line pays for one added line, as an edit. The lines past that are new,
		// and a new heading is its own section, so one for a shipped version is caught too.
		let edits = body.filter((line) => line.startsWith('-') && line.trim() !== '-').length;
		const added = body.filter((line) => line.startsWith('+'));
		for (const [offset, line] of added.entries()) {
			if (line.trim() === '+' || edits-- > 0) continue;
			const section = sectionAt(start + offset);
			if (!section || !isReleased(section)) continue;
			problems.push(`${file}:${start + offset} adds to v${section.join('.')}, which has shipped`);
			break;
		}
	}
}

if (problems.length) {
	console.error(problems.join('\n'));
	console.error(
		`package.json at ${base} is v${released.join('.')}, so that section is closed. Leave the changelog out ` +
			'of the change and say in the PR that an entry is owed; the release adds the next section.'
	);
}
if (tooLong.length) {
	console.error(tooLong.join('\n'));
	console.error(
		'Say what changed for a visitor or a site admin in a sentence or two and link the guide page. ' +
			'Move the detail there if it is not there yet, or to the PR description.'
	);
}
if (problems.length || tooLong.length) process.exit(1);
