// Fails when a change appends entries to a changelog section that has already shipped.
// A section ships with the release that sets package.json to its version, so a heading at or below
// the base's package.json version is closed. A release commit bumps the version and so may fill its
// own section; an edit to an existing line (a typo fix) is allowed.
//
// Usage: node scripts/check-changelog.js [base]
// The base defaults to the merge base with origin/main, else HEAD. The working tree is compared,
// so uncommitted edits count.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const FILES = ['docs/src/content/docs/changelog.mdx', 'docs/src/content/docs/ko/changelog.mdx'];
const HEADING = /^#{2,3} v(\d+)\.(\d+)\.(\d+)\b/;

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
for (const file of FILES) {
	const lines = readFileSync(file, 'utf8').split('\n');
	const sectionAt = (lineNumber) => {
		for (let index = lineNumber - 1; index >= 0; index--) {
			const match = HEADING.exec(lines[index]);
			if (match) return match.slice(1, 4).map(Number);
		}
		return null;
	};
	const diff = git('diff', '--unified=0', base, '--', file);
	for (const hunk of diff.split('\n@@').slice(1)) {
		const [header, ...body] = hunk.split('\n');
		const removes = body.some((line) => line.startsWith('-'));
		const added = body.filter((line) => line.startsWith('+') && line.trim() !== '+');
		const start = Number(/\+(\d+)/.exec(header)[1]);
		if (removes || added.length === 0 || added.some((line) => HEADING.test(line.slice(1))))
			continue;
		const section = sectionAt(start);
		if (section && isReleased(section))
			problems.push(`${file}:${start} adds to v${section.join('.')}, which has shipped`);
	}
}

if (problems.length) {
	console.error(problems.join('\n'));
	console.error(
		`package.json at ${base} is v${released.join('.')}, so that section is closed. Leave the changelog out ` +
			'of the change and say in the PR that an entry is owed; the release adds the next section.'
	);
	process.exit(1);
}
