import { readFile, writeFile } from 'node:fs/promises';
import { scheduleSeason } from './scheduler.js';

const [inputPath, outputPath, ...extra] = process.argv.slice(2);
if (!inputPath || !outputPath || extra.length) {
  console.error('Usage: npm run schedule -- input.json output.json');
  process.exitCode = 1;
} else {
  try {
    const result = scheduleSeason(JSON.parse(await readFile(inputPath, 'utf8')));
    // Never overwrite an existing lottery result, or the original applications.
    await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    console.log(`Assigned ${result.summary.assigned}; waitlisted ${result.summary.waitlisted}. Saved ${outputPath}`);
  } catch (error) {
    console.error(`Scheduling failed: ${error.message}`);
    process.exitCode = 1;
  }
}
