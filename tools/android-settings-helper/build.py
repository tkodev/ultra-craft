#!/usr/bin/env python3
"""Build a local diagnostic APK with the existing Android SDK and JDK."""
import os
from pathlib import Path
import subprocess
import zipfile

source = Path(__file__).resolve().parent
repo = source.parent.parent
output = repo / "artifacts/android-settings-helper"
sdk = Path(os.environ.get("ANDROID_SDK_ROOT", str(Path.home() / "Library/Android/sdk")))
jdk = Path(os.environ.get("JAVA_HOME", "/Applications/Android Studio.app/Contents/jbr/Contents/Home"))
build_tools = sdk / "build-tools/37.0.0"
android = sdk / "platforms/android-36.1/android.jar"
env = {**os.environ, "JAVA_HOME": str(jdk)}


def run(*args):
    subprocess.run([str(arg) for arg in args], check=True, env=env)


for directory in (output, output / "classes", output / "dex"):
    directory.mkdir(parents=True, exist_ok=True)
run(jdk / "bin/javac", "--release", "8", "-cp", android, "-d", output / "classes",
    source / "MainActivity.java")
run(build_tools / "d8", "--lib", android, "--min-api", "29", "--output", output / "dex",
    *sorted((output / "classes").rglob("*.class")))
run(build_tools / "aapt2", "link", "-I", android, "--manifest", source / "AndroidManifest.xml",
    "-o", output / "unsigned.apk")
with zipfile.ZipFile(output / "unsigned.apk", "a") as apk:
    apk.write(output / "dex/classes.dex", "classes.dex")
run(build_tools / "zipalign", "-f", "4", output / "unsigned.apk", output / "aligned.apk")
keystore = output / "local-debug.p12"
if not keystore.exists():
    run(jdk / "bin/keytool", "-genkeypair", "-keystore", keystore,
        "-storepass", "android", "-keypass", "android", "-alias", "ultracraft-local",
        "-keyalg", "RSA", "-keysize", "2048", "-validity", "3650",
        "-dname", "CN=Ultra Craft local diagnostic")
    keystore.chmod(0o600)
target = output / "ultra-craft-access.apk"
run(build_tools / "apksigner", "sign", "--ks", keystore, "--ks-key-alias", "ultracraft-local",
    "--ks-pass", "pass:android", "--key-pass", "pass:android", "--out", target, output / "aligned.apk")
run(build_tools / "apksigner", "verify", "--verbose", target)
run(build_tools / "aapt", "dump", "badging", target)
print(target)
