"""In-memory runtime telemetry. Never retain audio, prompts, responses or keys."""
import os
import threading
import time
from collections import deque
from contextlib import contextmanager
from datetime import datetime, timezone

import psutil


class RuntimeMonitor:
    def __init__(self, resources=False):
        self.started = time.monotonic()
        self.lock = threading.Lock()
        self.total = self.successes = self.failures = 0
        self.active = {}
        self.recent = deque(maxlen=8)
        self.process = psutil.Process() if resources else None
        self.cores = psutil.cpu_count() or 1
        self.sampled_at = self.started
        self.cpu_time = self._cpu_time() if self.process else 0
        self.cpu_percent = None
        self.ram_mb = None

    def _cpu_time(self):
        usage = self.process.cpu_times()
        return usage.user + usage.system

    @contextmanager
    def track(self, operation):
        started = time.monotonic()
        with self.lock:
            self.total += 1
            ident = self.total
            self.active[ident] = (operation, started)
        outcome, error_code = 'success', None
        try:
            yield
        except BaseException as exc:
            outcome = 'error'
            # Store status numbers only, never exception messages or upstream bodies.
            status = getattr(exc, 'status_code', None)
            if status is None:
                status = getattr(getattr(exc, 'response', None), 'status_code', None)
            error_code = status if isinstance(status, int) else None
            raise
        finally:
            event = {
                'operation': operation,
                'outcome': outcome,
                'http_status': error_code,
                'processing_ms': round((time.monotonic() - started) * 1000),
                'finished_at': datetime.now(timezone.utc).isoformat(),
            }
            with self.lock:
                self.active.pop(ident, None)
                if outcome == 'success':
                    self.successes += 1
                else:
                    self.failures += 1
                self.recent.appendleft(event)

    def snapshot(self):
        with self.lock:
            now = time.monotonic()
            if self.process:
                try:
                    self.ram_mb = round(self.process.memory_info().rss / 1024**2, 1)
                    elapsed = now - self.sampled_at
                    if elapsed >= 2:
                        cpu_time = self._cpu_time()
                        self.cpu_percent = round(min(100, max(0, (cpu_time - self.cpu_time) / elapsed / self.cores * 100)), 1)
                        self.cpu_time, self.sampled_at = cpu_time, now
                except (psutil.Error, OSError):
                    self.cpu_percent = self.ram_mb = None
            operation, active_since = next(iter(self.active.values()), (None, None))
            return {
                'pid': os.getpid() if self.process else None,
                'uptime_seconds': round(now - self.started),
                'cpu_percent': self.cpu_percent,
                'cpu_logical_cores': self.cores if self.process else None,
                'ram_mb': self.ram_mb,
                'requests_total': self.total,
                'successes_total': self.successes,
                'failures_total': self.failures,
                'active_requests': len(self.active),
                'current_operation': operation,
                'active_seconds': round(now - active_since, 1) if active_since is not None else None,
                'last_request': self.recent[0] if self.recent else None,
                'recent_requests': list(self.recent),
            }
