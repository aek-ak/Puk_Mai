import httpx
import pytest
from fastapi import HTTPException
from backend.monitoring import RuntimeMonitor


def test_running_completed_and_failed_jobs_without_recording_private_content():
    monitor = RuntimeMonitor()
    with monitor.track('transcribe'):
        running = monitor.snapshot()
        assert running['active_requests'] == 1
        assert running['requests_total'] == 1
        assert running['successes_total'] == 0
        assert running['last_request'] is None
    with pytest.raises(HTTPException):
        with monitor.track('transcribe'):
            raise HTTPException(503, 'private audio or key must not enter telemetry')
    finished = monitor.snapshot()
    assert finished['active_requests'] == 0
    assert finished['successes_total'] == 1
    assert finished['failures_total'] == 1
    assert finished['requests_total'] == 2
    assert finished['last_request']['http_status'] == 503
    assert finished['last_request']['outcome'] == 'error'
    assert 'private' not in str(finished)


def test_overlapping_jobs_remain_active_until_both_finish_and_history_is_bounded():
    monitor = RuntimeMonitor()
    with monitor.track('chat_completion'):
        with monitor.track('chat_completion'):
            assert monitor.snapshot()['active_requests'] == 2
        assert monitor.snapshot()['active_requests'] == 1
    for _ in range(10):
        with monitor.track('chat_completion'):
            pass
    state = monitor.snapshot()
    assert state['active_requests'] == 0
    assert state['requests_total'] == 12
    assert len(state['recent_requests']) == 8


def test_upstream_error_keeps_only_http_code():
    monitor = RuntimeMonitor()
    response = httpx.Response(401, request=httpx.Request('POST', 'https://example.test'))
    with pytest.raises(httpx.HTTPStatusError):
        with monitor.track('chat_completion'):
            response.raise_for_status()
    assert monitor.snapshot()['last_request']['http_status'] == 401
    assert 'example.test' not in str(monitor.snapshot())


def test_resource_snapshot_belongs_to_current_process_and_remote_monitor_has_no_ram():
    monitor = RuntimeMonitor(resources=True)
    state = monitor.snapshot()
    assert state['pid'] > 0
    assert state['ram_mb'] > 0
    remote = RuntimeMonitor().snapshot()
    assert remote['ram_mb'] is None
    assert remote['pid'] is None
