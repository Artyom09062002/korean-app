"""Build local Korean MP3s from an existing Supertonic 3 directory. No API or downloads."""
import argparse
import json
import multiprocessing as mp
from pathlib import Path
import re
import time

import lameenc
import numpy as np
from supertonic import TTS

ROOT = Path(__file__).resolve().parents[1]
# Selected retakes: seed offset, style and speed, keyed by clip name.
TAKES = json.loads((ROOT / 'scripts/course-takes.json').read_text(encoding='utf-8'))


def prepare(path):
    global model, voices
    model = TTS(model_dir=path, auto_download=False, intra_op_num_threads=1, inter_op_num_threads=1)
    voices = {name: model.get_voice_style(name) for name in ['F1', 'F2', 'F3', 'M1']}


def master(wave, rate):
    """Trim only outside the voiced region, leaving room for unvoiced consonants."""
    width = rate // 100
    samples = wave[:len(wave) // width * width]
    levels = np.sqrt(np.mean(samples.reshape(-1, width) ** 2, axis=1))
    active = np.flatnonzero(levels > max(0.00024, levels.max() * 0.008))
    if not np.isfinite(wave).all() or len(active) < 7:
        raise ValueError('Empty recording')
    audio = wave[max(0, active[0] - 9) * width : (active[-1] + 15) * width].copy()
    rms = np.sqrt(np.mean(levels[active] ** 2))
    audio *= min(0.087 / rms, 0.86 / np.max(np.abs(audio)))
    fade = np.linspace(0, 1, width)
    audio[:width] *= fade
    audio[-width:] *= fade[::-1]
    return np.round(audio * 32767).astype('<i2').tobytes()


def record(item):
    row, output, seed = item
    path = output / row['file']
    text = row.get('readAs', row['text'])
    style = 'M1' if row.get('speaker') == 'me' else 'F3'
    count = len(re.findall('[가-힣]', text))
    if not re.fullmatch(r'[가-힣 .,!?]+', text) or not count:
        raise ValueError(f'Check Korean pronunciation for {text}')
    rate = model.sample_rate
    speed = 0.90 if count <= 3 else 0.96
    if seed is None:
        seed, style, speed = TAKES.get(path.stem, (0, style, speed))
    np.random.seed((int(path.stem[:8], 16) + seed) & 0xffffffff)
    wav, duration = model.synthesize(text, voices[style], lang='ko', speed=speed, total_steps=8)
    data = master(wav[0, :int(rate * duration[0])], rate)
    encoder = lameenc.Encoder()
    encoder.set_channels(1)
    encoder.set_in_sample_rate(rate)
    encoder.set_out_sample_rate(24000)
    encoder.set_bit_rate(64)
    encoder.set_quality(2)
    buffer = bytes(encoder.encode(data)) + bytes(encoder.flush())
    temp = path.with_suffix('.part')
    temp.write_bytes(buffer)
    temp.replace(path)
    return len(data) / (2 * rate)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('assets', type=Path)
    parser.add_argument('--jobs', type=int, default=2)
    parser.add_argument('--output', type=Path, default=ROOT / 'public')
    parser.add_argument('--limit', type=int)
    parser.add_argument('--seed', type=int, help='override selected takes')
    parser.add_argument('--manifest', type=Path, default=ROOT / 'handoff/assets-manifest.json')
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text(encoding='utf-8'))
    rows = manifest['audio'] + manifest.get('variants', [])
    if not all(re.fullmatch(r'audio/[a-f0-9]{14}(-(partner|me))?\.mp3', x['file']) for x in rows):
        raise ValueError('Unexpected output path')
    (args.output / 'audio').mkdir(parents=True, exist_ok=True)
    jobs = [(r, args.output, args.seed) for r in rows if not (args.output / r['file']).exists()][:args.limit]
    print(f'Pending: {len(jobs)}', flush=True)
    if not jobs:
        return
    start = time.monotonic()
    ctx = mp.get_context('fork' if 'fork' in mp.get_all_start_methods() else 'spawn')
    if ctx.get_start_method() == 'fork':
        prepare(args.assets)
    init = None if ctx.get_start_method() == 'fork' else prepare
    with ctx.Pool(args.jobs, initializer=init, initargs=(args.assets,)) as pool:
        total = 0
        for n, seconds in enumerate(pool.imap_unordered(record, jobs), 1):
            total += seconds
            if n % 50 == 0 or n in (1, 10, len(jobs)):
                print(f'{n}/{len(jobs)} · audio {total:.1f}s · elapsed {time.monotonic()-start:.1f}s', flush=True)


if __name__ == '__main__':
    main()
