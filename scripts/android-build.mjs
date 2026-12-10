// Android app: Gradle build of the Capacitor project (android/) after
// `vite build --mode android`, the icons and `cap sync`. Writes
// release-android/RetroFootball-<version>.apk, a debug-signed APK that
// installs directly on a phone (no store).
//
// Needs JDK 21 and the Android SDK: JAVA_HOME / ANDROID_HOME, or by
// default the folders this project's setup installed them to
// (%USERPROFILE%\Android\jdk-21 and \sdk).
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const env = { ...process.env };
env.JAVA_HOME ??= join(homedir(), 'Android', 'jdk-21');
env.ANDROID_HOME ??= join(homedir(), 'Android', 'sdk');
for (const [name, dir] of [['JAVA_HOME', env.JAVA_HOME], ['ANDROID_HOME', env.ANDROID_HOME]]) {
  if (!existsSync(dir)) {
    console.error(`${name} not found: ${dir}`);
    process.exit(1);
  }
}
// Gradle finds the SDK through local.properties (git-ignored)
writeFileSync('android/local.properties', `sdk.dir=${env.ANDROID_HOME.replace(/\\/g, '/')}\n`);

const windows = process.platform === 'win32';
const gradlew = resolve('android', windows ? 'gradlew.bat' : 'gradlew');
// (gradlew.bat needs cmd.exe on Windows)
const [cmd, args] = windows
  ? ['cmd.exe', ['/d', '/c', gradlew, 'assembleDebug', '--console=plain']]
  : [gradlew, ['assembleDebug', '--console=plain']];
const run = spawnSync(cmd, args, { cwd: 'android', env, stdio: 'inherit' });
if (run.status !== 0) process.exit(run.status ?? 1);

mkdirSync('release-android', { recursive: true });
const out = `release-android/RetroFootball-${version}.apk`;
copyFileSync('android/app/build/outputs/apk/debug/app-debug.apk', out);
console.log(`\n${out}`);
