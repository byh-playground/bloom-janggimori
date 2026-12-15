import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const base = process.env.BASE_SHA;
if (!base || !/^[0-9a-f]{40}$/.test(base)) {
    throw new Error('BASE_SHA must be a commit SHA');
}

const output = execFileSync(
    'git',
    ['diff', '--name-only', '-z', '--diff-filter=ACMR', base + '...HEAD'],
    { encoding: 'utf8' },
);
const changed = output
    .split('\0')
    .filter(Boolean)
    .filter((file) => existsSync(file));
const prettier = changed.filter((file) => /\.(js|mjs|cjs|html?|css|json|md|markdown)$/i.test(file));
const eslint = changed.filter((file) => /\.(js|mjs|cjs|html?)$/i.test(file));

function check(command, args) {
    if (args.length === 0) return;
    execFileSync('npm', ['exec', '--', command, ...args], { stdio: 'inherit' });
}
const formatted = execFileSync('npm', ['exec', '--', 'prettier', 'tools/browser.e2e.mjs'], {
    encoding: 'utf8',
});
const start = formatted.indexOf('    const showcaseFrame');
const end = formatted.indexOf("    await page.locator('#menuStart').click();", start);
console.log('FTUE_FORMAT_BEGIN');
console.log(formatted.slice(start, end));
console.log('FTUE_FORMAT_END');
if (prettier.length) check('prettier', ['--check', '--ignore-unknown', ...prettier]);
if (eslint.length) check('eslint', ['--no-warn-ignored', ...eslint]);
console.log('Changed files: ' + changed.length);
