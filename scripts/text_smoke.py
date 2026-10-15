"""Exercise the configured real Text API through the local application, without saving records."""
import json
from pathlib import Path
import httpx

with httpx.Client(base_url='http://127.0.0.1:8000', timeout=60) as client:
    bootstrap = client.get('/api/bootstrap').json()
    context = {'plot_id': 'plot-01', 'activity': 'input', 'activity_date': bootstrap['today']}
    cases = [
        ('complete', 'ใส่น้ำหมักหอยเชอรี่ยี่สิบลิตร'),
        ('missing_quantity', 'ใส่น้ำหมักหอยเชอรี่'),
        ('conflicting_context', 'เมื่อวานใส่น้ำหมักหอยเชอรี่ยี่สิบลิตรที่แปลงหนองน้ำ'),
    ]
    results = []
    for name, text in cases:
        response = client.post('/api/drafts', json={'context': context, 'text': text})
        response.raise_for_status()
        draft = response.json()
        assert draft['source']['text'] == text, 'Original text must be preserved'
        assert draft['context'] == context, 'Selected context must not change automatically'
        if name == 'complete':
            assert draft['fields']['item'] == 'น้ำหมักหอยเชอรี่'
            assert draft['fields']['quantity'] == 20
            assert draft['fields']['unit'] == 'ลิตร'
            assert not draft['missing']
        elif name == 'missing_quantity':
            assert draft['fields']['quantity'] is None
            assert 'quantity' in draft['missing']
        else:
            assert draft['conflicts'], 'Conflicting plot/date must require confirmation'
        results.append({'case': name, 'passed': True, 'fields': draft['fields'], 'missing': draft['missing'], 'conflicts': draft['conflicts'], 'text_meta': draft['text_meta']})
    output = Path('data/text-smoke-result.json')
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(results, ensure_ascii=True, indent=2))
