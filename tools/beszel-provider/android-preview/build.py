"""Build an emulator-only harness from an explicitly supplied vendor APK and cards JSON."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import zipfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--renderer-apk', required=True, type=Path)
parser.add_argument('--cards', required=True, type=Path)
parser.add_argument('--out', required=True, type=Path)
parser.add_argument('--sdk', type=Path, default=Path.home() / 'Library/Android/sdk')
parser.add_argument('--java-home', type=Path, default=Path('/Applications/Android Studio.app/Contents/jbr/Contents/Home'))
parser.add_argument('--build-tools', default='36.1.0')
parser.add_argument('--platform', default='android-36.1')
args = parser.parse_args()
out = args.out.resolve()
out.mkdir(parents=True, exist_ok=True)
source = Path(__file__).resolve().parent
sdk = args.sdk.resolve()
bin = sdk / 'build-tools' / args.build_tools
android = sdk / 'platforms' / args.platform / 'android.jar'
env = dict(os.environ, JAVA_HOME=str(args.java_home), PATH=str(args.java_home / 'bin') + os.pathsep + os.environ['PATH'])

def run(*command):
    subprocess.run([str(value) for value in command], check=True, env=env)

for folder in ['assets', 'classes', 'dex']:
    (out / folder).mkdir(exist_ok=True)
shutil.copyfile(args.renderer_apk, out / 'assets/renderer.apk')
shutil.copyfile(args.cards, out / 'assets/cards.json')
run(args.java_home / 'bin/javac', '--release', '8', '-classpath', android, '-d', out / 'classes', source / 'PreviewActivity.java')
run(bin / 'd8', '--min-api', '29', '--lib', android, '--output', out / 'dex', *sorted((out / 'classes').rglob('*.class')))
run(bin / 'aapt', 'package', '-f', '-M', source / 'AndroidManifest.xml', '-I', android, '-A', out / 'assets', '-F', out / 'unsigned.apk')
with zipfile.ZipFile(out / 'unsigned.apk', 'a') as apk:
    apk.write(out / 'dex/classes.dex', 'classes.dex')
run(bin / 'zipalign', '-f', '4', out / 'unsigned.apk', out / 'aligned.apk')
key = out / 'preview-debug.jks'
if not key.exists():
    run(args.java_home / 'bin/keytool', '-genkeypair', '-keystore', key, '-storepass', 'android', '-keypass', 'android',
        '-alias', 'androiddebugkey', '-dname', 'CN=Android Debug,O=Android,C=US', '-keyalg', 'RSA', '-validity', '3650')
run(bin / 'apksigner', 'sign', '--ks', key, '--ks-pass', 'pass:android', '--out', out / 'preview.apk', out / 'aligned.apk')
print(out / 'preview.apk')
