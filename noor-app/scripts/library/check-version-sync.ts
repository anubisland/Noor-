// Guard against version drift across package.json, app.json, and APP_CONFIG.version.
// Run: npx tsx scripts/library/check-version-sync.ts
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, '..', '..');

const packagePath = path.join(appRoot, 'package.json');
const appJsonPath = path.join(appRoot, 'app.json');
const configPath = path.join(appRoot, 'constants', 'config.ts');

const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
const configText = fs.readFileSync(configPath, 'utf8');

const appJsonVersion: string = appJson?.expo?.version || '';
const androidVersionCode: number = appJson?.expo?.android?.versionCode || 0;
const configVersionMatch = configText.match(/version:\s*'([^']+)'/);
const configVersion: string = configVersionMatch?.[1] || '';

const errors: string[] = [];
if (pkg.version !== appJsonVersion) {
  errors.push(`package.json version "${pkg.version}" != app.json expo.version "${appJsonVersion}"`);
}
if (pkg.version !== configVersion) {
  errors.push(`package.json version "${pkg.version}" != APP_CONFIG.version "${configVersion}"`);
}
if (!androidVersionCode) {
  errors.push('app.json expo.android.versionCode is missing');
}

const result = {
  packageVersion: pkg.version,
  appJsonVersion,
  appConfigVersion: configVersion,
  androidVersionCode,
  ok: errors.length === 0,
  errors,
};

console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exit(1);
