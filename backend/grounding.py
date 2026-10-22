"""Conservative item-name evidence from speech; never infer a registry identity."""
import re
import unicodedata


def normalized_name(value):
    return ''.join(unicodedata.normalize('NFKC', value).replace('ํา', 'ำ').casefold().split())


def spoken_input_name(text):
    # Keep the speaker's spelling, including ASR mistakes. Stop only at clear
    # quantity/unit or sentence context, so a new ingredient is not lost to a
    # shorter registry alias (e.g. น้ำหมักหอยแครง vs น้ำหมักหอยเชอรี่).
    start = re.search(r'ปุ๋ย|น[้ํำา]+(?:หมัก|มัก)|เชื้อ|เมล็ด|ขี้|หมัก', text)
    if not start:
        return None
    phrase = text[start.start():]
    number = r'(?:[0-9๐-๙]+(?:[.,][0-9๐-๙]+)*|(?:ศูนย์|หนึ่ง|สอง|ยี่|สาม|สี่|ห้า|หก|เจ็ด|แปด|เก้า|สิบ|ร้อย|พัน|หมื่น|แสน|ล้าน|เอ็ด)+)'
    end = re.search(
        number + r'\s*(?:กิโลกรัม|กิโล|กก\.?|โล|กรัม|ตัน|มิลลิลิตร|ลิตร|กระสอบ)'
        r'|(?:จำนวน|ปริมาณ|ที่แปลง|ในแปลง|วันนี้|เมื่อวาน|มื้อนี้|มื้อวาน|ไปแล้ว|ครับ|ค่ะ)',
        phrase,
    )
    if end:
        phrase = phrase[:end.start()]
    phrase = phrase.strip(' \t\n,.:;')
    return phrase if 1 < len(phrase) <= 150 else None
