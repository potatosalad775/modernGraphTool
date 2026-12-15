// Cuts a release: runs the checks, bumps the version, pushes main, then starts the Publish workflow,
// which runs CI on that commit and only then the Release and Deploy CDN workflows.
//
// Usage: npm run release -- [patch|minor|major|X.Y.Z] [--yes] [--dry-run]
// With no version, releases the package.json version as it stands, for a bump that is already
// committed but not yet tagged. The changelog section for the version is written by hand first,
// in both languages; uncommitted changelog edits go into the bump commit.
import { execFileSync, execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';

const CHANGELOGS = [
	'docs/src/content/docs/changelog.mdx',
	'docs/src/content/docs/ko/changelog.mdx'
];
const WORKFLOW = 'publish.yml';
// What CI's quality job runs. A failure here stops the release before anything is committed.
const CHECKS = ['lint', 'check', 'test'];
const BRANCH = 'main';

const args = process.argv.slice(2);
const flags = new Set(args.filter((arg) => arg.startsWith('--')));
const [bump, ...extra] = args.filter((arg) => !arg.startsWith('--'));
const dryRun = flags.delete('--dry-run');
const yes = flags.delete('--yes');

const fail = (message) => {
	console.error(`release: ${message}`);
	process.exit(1);
};
const read = (command, ...commandArgs) =>
	execFileSync(command, commandArgs, {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	}).trim();
// A step that changes something or takes minutes: printed always, run unless --dry-run.
const run = (command, ...commandArgs) => {
	console.log(`$ ${command} ${commandArgs.join(' ')}`);
	if (dryRun) return;
	// npm is npm.cmd on Windows, which only a shell can start.
	if (command === 'npm' && process.platform === 'win32') {
		execSync(`npm ${commandArgs.join(' ')}`, { stdio: 'inherit' });
	} else {
		execFileSync(command, commandArgs, { stdio: 'inherit' });
	}
};

if (flags.size || extra.length) {
	fail('usage: npm run release -- [patch|minor|major|X.Y.Z] [--yes] [--dry-run]');
}

const current = JSON.parse(readFileSync('package.json', 'utf8')).version;
const nextVersion = () => {
	if (!bump) return current;
	if (/^\d+\.\d+\.\d+$/.test(bump)) return bump;
	const [major, minor, patch] = current.split('.').map(Number);
	if (bump === 'major') return `${major + 1}.0.0`;
	if (bump === 'minor') return `${major}.${minor + 1}.0`;
	if (bump === 'patch') return `${major}.${minor}.${patch + 1}`;
	return fail(`"${bump}" is not patch, minor, major or a version like 2.5.0.`);
};
const version = nextVersion();
const bumping = version !== current;
const tag = `v${version}`;

try {
	read('gh', 'auth', 'status');
} catch {
	fail('the GitHub CLI is missing or signed out. Install gh and run `gh auth login`.');
}

if (read('git', 'branch', '--show-current') !== BRANCH) {
	fail(`releases are cut from ${BRANCH}. Run \`git switch ${BRANCH}\` first.`);
}

// When bumping, changelog edits may be uncommitted: they belong in the bump commit.
const dirty = read('git', 'status', '--porcelain')
	.split('\n')
	.filter(Boolean)
	.map((line) => line.trimStart().replace(/^\S+\s+/, ''))
	.filter((file) => !(bumping && CHANGELOGS.includes(file)));
if (dirty.length) {
	fail(`commit or stash these first:\n  ${dirty.join('\n  ')}`);
}

read('git', 'fetch', 'origin', BRANCH, '--tags');
if (read('git', 'rev-list', '--count', `HEAD..origin/${BRANCH}`) !== '0') {
	fail(`origin/${BRANCH} has commits you do not. Run \`git pull\` first.`);
}
if (read('git', 'ls-remote', '--tags', 'origin', `refs/tags/${tag}`)) {
	fail(
		bump
			? `${tag} is already released. Pick a higher version.`
			: `${tag} is already released. Name the next one: npm run release -- patch`
	);
}

// The Release workflow copies this section into the release body, and matches the heading exactly.
for (const file of CHANGELOGS) {
	const lines = readFileSync(file, 'utf8').split('\n');
	const start = lines.indexOf(`### ${tag}`);
	const end = lines.findIndex((line, index) => index > start && /^#{2,3} v\d/.test(line));
	const entries = lines
		.slice(start + 1, end === -1 ? undefined : end)
		.filter((line) => line.startsWith('- '));
	if (start === -1 || !entries.length) {
		fail(`${file} has no entries under "### ${tag}". Write that section, then run this again.`);
	}
}

console.log(bumping ? `Release ${tag} (bump from v${current})` : `Release ${tag}`);
console.log(
	`  runs ${CHECKS.join(', ')}, ${bumping ? 'commits the bump, ' : ''}pushes ${BRANCH}, starts ${WORKFLOW}`
);
if (!yes && !dryRun) {
	if (!process.stdin.isTTY) fail('pass --yes to release without a prompt.');
	const prompt = createInterface({ input: process.stdin, output: process.stdout });
	const answer = await prompt.question('Proceed? [y/N] ');
	prompt.close();
	if (!/^y(es)?$/i.test(answer.trim())) fail('cancelled.');
}

for (const check of CHECKS) {
	run('npm', 'run', check);
}
if (bumping) {
	run('npm', 'version', version, '--no-git-tag-version');
	run(
		'git',
		'commit',
		'-m',
		`bump version to ${tag}`,
		'--',
		'package.json',
		'package-lock.json',
		...CHANGELOGS
	);
}
run('git', 'push', 'origin', BRANCH);
run('gh', 'workflow', 'run', WORKFLOW, '--ref', BRANCH);

console.log(
	dryRun
		? '\nDry run: nothing changed.'
		: `\n${tag} is released once CI passes. Watch with: gh run watch`
);
