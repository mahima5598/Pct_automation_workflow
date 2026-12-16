import { readFile, writeFile } from 'node:fs/promises';
import { importForms } from './forms-import.js';

const [csvPath, configPath, outputPath, ...extra] = process.argv.slice(2);
if (!csvPath || !configPath || !outputPath || extra.length) {
  console.error('Usage: npm run import-forms -- responses.csv import-config.json applications.json');
  process.exitCode = 1;
} else {
  try {
    const [csv, config] = await Promise.all([
      readFile(csvPath, 'utf8'), readFile(configPath, 'utf8'),
    ]);
    const result = importForms(csv, JSON.parse(config));
    await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    const corrections = result.intakeReview.filter((row) => row.status === 'needs-correction').length;
    console.log(`Imported ${result.applications.length} staff-approved applications; ${corrections} responses need correction. Review ${outputPath} before the draw.`);
  } catch (error) {
    console.error(`Import failed: ${error.message}`);
    process.exitCode = 1;
  }
}
