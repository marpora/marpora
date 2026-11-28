"""Exercise the shipped installer/app, rather than the build-directory executable."""
import json, os, pathlib, subprocess, sys, tempfile, time

platform_id = sys.argv[1]
config = next(p for p in json.loads(pathlib.Path('release/platforms.json').read_text()) if p['id'] == platform_id)
version = json.loads(pathlib.Path('package.json').read_text())['version']
bundle = pathlib.Path('src-tauri/target') / config['target'] / 'release/bundle'
installer = config['installer'].replace('{version}', version)
process = None
with tempfile.TemporaryDirectory(prefix='marpora-smoke-') as temporary:
    temporary = pathlib.Path(temporary)
    if config['smoke'] == 'windows':
        destination = temporary / 'installed'
        subprocess.run([str((bundle / 'nsis' / installer).resolve()), '/S', f'/D={destination}'], check=True, timeout=180)
        executables = [p for p in destination.rglob('*.exe') if p.name.lower() == 'marpora.exe']
        assert len(executables) == 1, f'Installed app not found: {list(destination.rglob("*"))}'
        process = subprocess.Popen([str(executables[0])])
    elif config['smoke'] == 'linux':
        image = (bundle / 'appimage' / installer).resolve()
        image.chmod(0o755)
        process = subprocess.Popen([str(image)], env={**os.environ, 'APPIMAGE_EXTRACT_AND_RUN': '1', 'WEBKIT_DISABLE_DMABUF_RENDERER': '1'})
    else:
        app = bundle / 'macos/Marpora.app'
        subprocess.run(['codesign', '--verify', '--deep', '--strict', str(app)], check=True)
        subprocess.run(['hdiutil', 'verify', str(bundle / 'dmg' / installer)], check=True)
        process = subprocess.Popen([str(app / 'Contents/MacOS/marpora')])
    try:
        loaded = False
        for _ in range(45):
            time.sleep(1)
            if process.poll() is not None:
                raise RuntimeError(f'Installed app exited early: {process.returncode}')
            if config['smoke'] == 'linux':
                result = subprocess.run(['xdotool','search','--name','Welcome.md'], capture_output=True, text=True)
                loaded = result.returncode == 0
            elif config['smoke'] == 'windows':
                script = f'$p=Get-Process -Id {process.pid}; if ($p.Responding -and $p.MainWindowTitle -like "*Welcome.md*") {{ exit 0 }}; exit 1'
                loaded = subprocess.run(['powershell','-NoProfile','-Command',script], capture_output=True).returncode == 0
            else:
                # The macOS WebKit interaction suite runs separately; verify the signed app remains alive.
                loaded = _ >= 9
            if loaded: break
        assert loaded, 'Installed app did not reach its welcome window'
        print(f'{platform_id}: installed package launched successfully', flush=True)
    finally:
        process.terminate()
        try: process.wait(timeout=10)
        except subprocess.TimeoutExpired: process.kill(); process.wait()
