# -*- coding: utf-8 -*-
# 序章配音：读 web/assets/voice/prologue.lines.json（外加代码里拼出来的分支台词），
# 用 Fish Audio 生成 mp3，把 voice_file / voice_id / spoken / voice_sec 写回清单。
# 用法: python tools/fish_tts_prologue.py [--force]
#   --force：已有 mp3 也重新生成（换了音色之后用）
import hashlib, json, os, re, sys, time
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import fish_tts  # 复用会话配置（代理 / 请求头）

MANIFEST = os.path.join(ROOT, 'web', 'assets', 'voice', 'prologue.lines.json')
OUT = os.path.join(ROOT, 'web', 'assets', 'voice')

# 说话人 -> Fish Audio reference_id。十一 / 布伦纳 是候选音色，试听后在这里换。
V = fish_tts.VOICE
VOICE = {
    '十一': '1bb449f4ca6e4fbfb6305ebc3e2ebce9',      # Once Stranger Things（625 赞）
    '布伦纳': '262eb9c25498444c8ae865d91549d068',    # Stranger Things (Dr. Brenner)
    '值班技师': V['值班副手'],
    '押送员': V['霍普'],
    '清运员': V['霍普'],
    '电台': V['警局接线员'],
}

# 代码里拼出来的分支台词（prologue.js 约 664-668 行、1505 行），voice_lines.js 抓不到
EXTRA = [
    ('值班技师（内线）', '她把布伦纳博士举起来了！镇静剂！快！'),
    ('电台', '观察室出事了！封锁 A 区！'),
    ('电台', '服务走廊有情况！十一失控了，封锁所有门！'),
    ('电台', '洗衣间那边——是她！别让她出去！'),
    ('电台', '封锁所有出口！'),
    ('电台', '看到她了！西南角！'),
]

NAMES = [('布伦纳', 'Brenner'), ('十一', 'Eleven')]


def lid(who, zh):
    return hashlib.sha1((who + '|' + zh).encode('utf-8')).hexdigest()[:10]


def speaker_key(who):
    return re.sub(r'（.*）', '', who)


def spoken_text(zh):
    t = re.sub(r'（[^）]*）', '', zh).strip()      # 去掉舞台说明
    if not re.search('[\u4e00-\u9fffA-Za-z0-9]', t):  # 只剩标点（比如 ……）就不配音
        return ''
    for a, b in NAMES:
        t = t.replace(a, b)
    return t


BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
SR1 = [44100, 48000, 32000]


def mp3_seconds(b):
    i = 0
    if b[:3] == b'ID3':
        i = 10 + ((b[6] & 127) << 21 | (b[7] & 127) << 14 | (b[8] & 127) << 7 | (b[9] & 127))
    t = 0.0
    while i + 4 <= len(b):
        if b[i] == 0xFF and (b[i + 1] & 0xFE) == 0xFA:   # MPEG1 Layer III
            bi, si = b[i + 2] >> 4, (b[i + 2] >> 2) & 3
            if 0 < bi < 15 and si < 3:
                sr = SR1[si]
                t += 1152.0 / sr
                i += 144 * BR1[bi] * 1000 // sr + ((b[i + 2] >> 1) & 1)
                continue
        i += 1
    return round(t, 2) if t > 0 else round(len(b) * 8 / 128000.0, 2)


def gen(line):
    ref = VOICE.get(speaker_key(line['who']), fish_tts.FALLBACK)
    sess = fish_tts.make_session()
    last = ''
    for attempt in range(3):
        try:
            r = sess.post(fish_tts.BASE + '/v1/tts', json={
                'text': line['spoken'], 'reference_id': ref, 'format': 'mp3'}, timeout=60)
            if r.status_code == 200 and (r.content[:2] == b'\xff\xfb' or r.content[:3] == b'ID3'):
                name = 'prologue_%s.mp3' % line['id']
                with open(os.path.join(OUT, name), 'wb') as f:
                    f.write(r.content)
                return {'ok': True, 'file': name, 'voice': ref, 'sec': mp3_seconds(r.content)}
            last = '%d %s' % (r.status_code, r.text[:150])
        except Exception as e:
            last = str(e)[:150]
        time.sleep(1.5 * (attempt + 1))
        sess = fish_tts.make_session()
    return {'ok': False, 'err': last}


def main():
    force = '--force' in sys.argv
    data = json.load(open(MANIFEST, encoding='utf-8'))
    have = {l['zh'] for l in data['lines']}
    for who, zh in EXTRA:
        if zh not in have:
            data['lines'].append({'id': lid(who, zh), 'who': who, 'zh': zh, 'en': '', 'line': 0, 'bg': True})
            have.add(zh)
    todo = []
    for l in data['lines']:
        l['spoken'] = spoken_text(l['zh'])
        if not l['spoken']:
            l['voice_file'] = ''
            continue
        f = l.get('voice_file') or ''
        if f and not force and os.path.exists(os.path.join(OUT, f)):
            continue
        todo.append(l)
    print('lines %d, to generate %d' % (len(data['lines']), len(todo)), flush=True)
    with ThreadPoolExecutor(max_workers=3) as ex:
        futs = {ex.submit(gen, l): l for l in todo}
        for fut in as_completed(futs):
            l, r = futs[fut], fut.result()
            if r['ok']:
                l['voice_file'], l['voice_id'], l['voice_sec'] = r['file'], r['voice'], r['sec']
                print('OK   %s %s %.2fs' % (l['id'], l['who'], r['sec']), flush=True)
            else:
                l['voice_file'] = ''
                print('FAIL %s %s %s' % (l['id'], l['who'], r['err']), flush=True)
    with open(MANIFEST, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print('DONE', sum(1 for l in data['lines'] if l.get('voice_file')), '/', len(data['lines']))


if __name__ == '__main__':
    main()
