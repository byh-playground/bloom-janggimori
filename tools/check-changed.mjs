import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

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
if (prettier.length) {
    try {
        check('prettier', ['--check', '--ignore-unknown', ...prettier]);
    } catch (error) {
        // Temporary format preview in the runner's disposable working tree. Never push.
        check('prettier', ['--write', '--ignore-unknown', ...prettier]);
        const formatted = execFileSync('git', ['diff', '--name-only', '-z'], {
            encoding: 'utf8',
        }).split('\0').filter(Boolean);
        for (const file of formatted) {
            if (!['src/render.js', 'src/sprite-world.js', 'tools/browser.e2e.mjs'].includes(file)) continue;
            const content = readFileSync(file, 'utf8');
            for (let offset = 0; offset < content.length; offset += 3000) {
                console.log(
                    'BLOOM_FORMAT_PREVIEW ' +
                        JSON.stringify([file, offset, content.slice(offset, offset + 3000)]),
                );
            }
        }
        throw error;
    }
}
if (eslint.length) check('eslint', ['--no-warn-ignored', ...eslint]);
console.log('Changed files: ' + changed.length);
