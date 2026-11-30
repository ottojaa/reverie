#!/usr/bin/env node
// A stand-in for LibreOffice (used as LIBREOFFICE_BIN), taking the same arguments. What it does is set by the input
// file's content:
//   "crash"     exits 1 with a message
//   "silent"    exits 0 and writes nothing, as LibreOffice does with a file it cannot load
//   "hang:<f>"  starts a child of its own, as the launcher starts the converter, writes that child's pid to <f>, and waits
//   anything else is written out as the converted PDF
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const input = process.argv.at(-1);
const outDir = process.argv[process.argv.indexOf('--outdir') + 1];
const content = readFileSync(input);
const text = content.toString('latin1');

if (text === 'crash') {
    process.stderr.write('source file could not be loaded');
    process.exit(1);
}

if (text.startsWith('hang:')) {
    const converter = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)'], { stdio: 'ignore' });

    writeFileSync(text.slice('hang:'.length), String(converter.pid));
    setTimeout(() => {}, 60_000);
} else if (text !== 'silent') {
    writeFileSync(join(outDir, 'input.pdf'), content);
}
