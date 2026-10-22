from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator

BKK = ZoneInfo('Asia/Bangkok')
PLOTS = [
    {'id': 'plot-01', 'name': 'แปลงหน้าบ้าน', 'crop': 'ถั่วเหลือง', 'area': 3, 'cycle_id': 'cycle-01', 'cycle': 'รอบปลูกฤดูฝน 2569', 'aliases': ['หน้าบ้าน']},
    {'id': 'plot-02', 'name': 'แปลงหนองน้ำ', 'crop': 'ข้าวหอมมะลิ', 'area': 5, 'cycle_id': 'cycle-02', 'cycle': 'นาปี 2569', 'aliases': ['หนองน้ำ']},
    {'id': 'plot-03', 'name': 'แปลงท้ายหมู่บ้าน', 'crop': 'ถั่วเหลือง', 'area': 2, 'cycle_id': 'cycle-03', 'cycle': 'รอบปลูกฤดูฝน 2569', 'aliases': ['ท้ายหมู่บ้าน']},
]
INPUTS = ['น้ำหมักหอยเชอรี่', 'ปุ๋ยหมัก', 'ปุ๋ยคอก', 'น้ำหมักปลา']
CROPS = ['ถั่วเหลือง', 'ข้าวหอมมะลิ']
DESTINATIONS = ['จุดรับผักไหม', 'สหกรณ์ชุมชน']
ACTIVITIES = {'plant': 'ปลูก', 'input': 'ใส่ปุ๋ย / ใช้น้ำหมัก', 'harvest': 'เก็บเกี่ยว', 'deliver': 'ส่งผลผลิต'}
UNITS = ['กิโลกรัม', 'กรัม', 'ตัน', 'ลิตร', 'มิลลิลิตร']

def input_categories(activity, input_kind=None):
    if activity == 'plant': return ['seed']
    if activity == 'input': return [input_kind] if input_kind in ('fertilizer', 'ferment') else ['fertilizer', 'ferment', 'other']
    if activity == 'deliver': return ['receiving_point']
    return []

def activity_label(activity):
    if activity['context']['activity']=='input':
        kind=activity.get('input_kind') or (activity.get('registry_snapshot') or {}).get('category')
        if kind in ('fertilizer','ferment'):return {'fertilizer':'ใส่ปุ๋ย','ferment':'ใช้น้ำหมัก'}[kind]
    return ACTIVITIES[activity['context']['activity']]

class StrictModel(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)

class Context(StrictModel):
    plot_id: str
    cycle_id: str | None = None
    activity: Literal['plant', 'input', 'harvest', 'deliver']
    activity_date: date

    @field_validator('plot_id')
    @classmethod
    def valid_plot(cls, v):
        import re
        if not re.fullmatch(r'plot-[A-Za-z0-9-]{2,80}', v):
            raise ValueError('ไม่พบแปลงนี้')
        return v

    @field_validator('activity_date')
    @classmethod
    def valid_date(cls, v):
        if v > datetime.now(BKK).date():
            raise ValueError('วันที่ต้องไม่อยู่ในอนาคต')
        return v

class Fields(StrictModel):
    item: str | None = Field(default=None, max_length=150)
    quantity: float | None = Field(default=None, gt=0)
    unit: str | None = None
    sacks: int | None = Field(default=None, gt=0, strict=True)
    destination: str | None = Field(default=None, max_length=150)

    @field_validator('quantity', mode='before')
    @classmethod
    def numeric_quantity(cls, v):
        if isinstance(v, bool):
            raise ValueError('ปริมาณต้องเป็นตัวเลข')
        return v

    @field_validator('item', 'destination', mode='before')
    @classmethod
    def trim(cls, v):
        return v.strip() or None if isinstance(v, str) else v

    @field_validator('unit')
    @classmethod
    def unit_name(cls, v):
        aliases = {'กิโล': 'กิโลกรัม', 'โล': 'กิโลกรัม', 'กก.': 'กิโลกรัม', 'กก': 'กิโลกรัม', 'kg': 'กิโลกรัม', 'ล.': 'ลิตร'}
        v = aliases.get(v, v)
        if v is not None and v not in UNITS:
            raise ValueError('หน่วยไม่ถูกต้อง')
        return v

class Extraction(Fields):
    mentioned_plot: str | None = None
    mentioned_date: date | None = None
    mentioned_activity: Literal['plant', 'input', 'harvest', 'deliver'] | None = None
    conflicts: list[str] = Field(default_factory=list, max_length=8)
    item_candidates: list[str] = Field(default_factory=list, max_length=8)
    sacks_mentioned: bool = False

    @field_validator('conflicts', 'item_candidates', mode='before')
    @classmethod
    def empty_optional_lists(cls, value):
        # Hosted models sometimes use null for an empty optional collection.
        # This creates no field values or conflict resolutions.
        return [] if value is None else value

def missing_fields(fields: Fields, activity: str, sacks_mentioned=False):
    missing = []
    if not fields.item:
        missing.append('item')
    if fields.quantity is None:
        missing.append('quantity')
    if fields.unit is None:
        missing.append('unit')
    if activity in ('plant', 'harvest', 'deliver') and fields.unit not in (None, 'กิโลกรัม', 'กรัม', 'ตัน'):
        missing.append('weight_unit')
    if activity == 'deliver' and not fields.destination:
        missing.append('destination')
    if activity == 'deliver' and sacks_mentioned and fields.sacks is None:
        missing.append('sacks')
    return missing

def conflict_checks(raw: str, context: Context, extraction: Extraction, registered_plots=None):
    plots = registered_plots or PLOTS
    conflicts = list(extraction.conflicts)
    for plot in plots:
        if plot['id'] != context.plot_id and any(x in raw for x in [plot['name'], *plot['aliases']]):
            conflicts.append('คำพูดกล่าวถึง' + plot['name'] + ' ซึ่งต่างจากแปลงที่เลือก')
    chosen = next((p for p in plots if p['id'] == context.plot_id), None)
    if extraction.mentioned_plot and extraction.mentioned_plot not in [context.plot_id, chosen['name'] if chosen else None, *(chosen.get('aliases',[]) if chosen else [])]:
        conflicts.append('แปลงในคำพูดต่างจากแปลงที่เลือก')
    if extraction.mentioned_activity and extraction.mentioned_activity != context.activity:
        conflicts.append('งานในคำพูดต่างจากงานที่เลือก')
    if extraction.mentioned_date and extraction.mentioned_date != context.activity_date:
        conflicts.append('วันที่ในคำพูดต่างจากวันที่เลือก')
    today = datetime.now(BKK).date()
    for words, day in [(['วันนี้', 'มื้อนี้'], today), (['เมื่อวาน', 'มื้อวาน'], today - timedelta(days=1))]:
        if any(w in raw for w in words) and context.activity_date != day:
            conflicts.append('คำบอกวันในคำพูดต่างจากวันที่เลือก')
    for activity, words in {'plant':['ปลูก'], 'input':['ใส่ปุ๋ย','ใส่น้ำหมัก'], 'harvest':['เก็บเกี่ยว','เก็บถั่ว'], 'deliver':['ส่งถั่ว','ส่งผลผลิต']}.items():
        if context.activity != activity and any(w in raw for w in words):
            conflicts.append('คำพูดอาจกล่าวถึงงาน' + ACTIVITIES[activity])
    return list(dict.fromkeys(conflicts))
