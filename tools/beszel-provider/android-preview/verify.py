"""Verify the prototype on an explicitly selected emulator, never physical CoreBAR."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import time

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--serial', required=True)
parser.add_argument('--out', type=Path, required=True)
args = parser.parse_args()
if not re.fullmatch(r'emulator-\d+', args.serial):
    parser.error('This harness only accepts an emulator serial')
args.out.mkdir(parents=True, exist_ok=True)
package = 'ca.htko.ultracraft.a2uipreview'

def adb(*command, check=True):
    return subprocess.run(['adb', '-s', args.serial, *command], capture_output=True, check=check)

for mode in ['live', 'updates', 'unavailable']:
    adb('shell', 'am', 'force-stop', package)
    adb('shell', 'run-as', package, 'rm', '-f', 'files/report.json')
    adb('shell', 'am', 'start', '-n', package + '/.PreviewActivity', '--es', 'mode', mode)
    deadline = time.monotonic() + 45
    while True:
        response = adb('shell', 'run-as', package, 'cat', 'files/report.json', check=False)
        if response.returncode == 0:
            try:
                report = json.loads(response.stdout)
                break
            except json.JSONDecodeError:
                pass
        if time.monotonic() >= deadline:
            raise RuntimeError('Timed out waiting for native renderer report: ' + mode)
        time.sleep(1)
    (args.out / f'native-{mode}.json').write_text(json.dumps(report, indent=2) + '\n')
    (args.out / f'native-{mode}.png').write_bytes(adb('exec-out', 'screencap', '-p').stdout)
    assert report['rendererErrors'] == 0, report
    texts = report['texts']
    assert len(texts) == 33, f'{mode}: expected 11 text views per host'
    assert all(text['fullyVisible'] and text['lines'] == 1 for text in texts), f'{mode}: clipped or wrapped text'
    for index, name in enumerate(['Arcturus', 'Regulus', 'Sirius']):
        values = [text['text'] for text in texts[index * 11:(index + 1) * 11]]
        assert values[0] == name
        assert values[5] == ('DISK' if index == 0 else 'COREHDD')
        if mode == 'updates':
            assert values[2] == '0%' and values[8] == '0°C', values
            assert values[9] == 'LIVE'
        elif mode == 'unavailable':
            assert [values[i] for i in [2, 4, 6, 8]] == ['—'] * 4, values
            assert values[9] == 'UNAVAILABLE'
        else:
            assert values[9] == 'LIVE'
            assert values[2] == ['12%', '24%', '7%'][index]
    print(f'{mode}: three native cards, no renderer errors, all readings visible', flush=True)
