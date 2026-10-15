"""List or stop only this checkout's Pukmai uvicorn processes."""
import argparse
import json
import os
from pathlib import Path

import psutil

ROOT = os.path.normcase(str(Path(__file__).resolve().parents[1]))
MODULES = {'web': 'backend.main:app', 'asr': 'backend.asr_service:app'}


def project_processes(service):
    selected = MODULES if service == 'all' else {service: MODULES[service]}
    matches = []
    for process in psutil.process_iter(['pid', 'cmdline']):
        try:
            args = process.info['cmdline'] or []
            name = next((name for name, module in selected.items() if module in args), None)
            if name and os.path.normcase(str(Path(process.cwd()).resolve())) == ROOT:
                matches.append((name, process))
        except (psutil.Error, OSError):
            continue
    return matches


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['status', 'stop'])
    parser.add_argument('--service', choices=['all', 'web', 'asr'], default='all')
    args = parser.parse_args()
    matches = project_processes(args.service)
    if args.action == 'status':
        print(json.dumps([{'service': name, 'pid': process.pid} for name, process in matches]))
        return
    processes = [process for _, process in matches]
    for process in processes:
        try:
            process.terminate()
        except psutil.NoSuchProcess:
            pass
    _, alive = psutil.wait_procs(processes, timeout=5)
    if alive:
        raise SystemExit('Some project services did not stop. Check the service consoles.')
    print(f'Stopped {len(processes)} project service processes. Other Python processes were not selected.')


if __name__ == '__main__':
    main()
