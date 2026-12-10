"""Render the Monetra mark to PNG at every size the manifest needs.

The mark is "Minimal M + Flow": one continuous stroke that rises up the left
leg, dips through a soft valley instead of a sharp V, and comes down the
right leg. The stroke runs from deep mint to bright mint, so the money reads
as moving left to right through the letter. Flat fills on a near-black plate.

Pure stdlib: 4x supersampled distance rendering and a minimal PNG writer,
so the build needs no image dependency.
Run from the project root:  python3 scripts/make_icons.py
"""
import math, struct, zlib, pathlib

OUT = pathlib.Path("icons")
SS = 4

PLATE = (0x0B, 0x0B, 0x0B)
MINT_DEEP = (0x1F, 0x9E, 0x74)
MINT = (0x6F, 0xF0, 0xC0)


def seg_dist(px, py, x1, y1, x2, y2):
    """Distance to a segment, and how far along it the closest point is."""
    dx, dy = x2 - x1, y2 - y1
    if dx == 0 and dy == 0:
        return math.hypot(px - x1, py - y1), 0.0
    t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)), t


def rounded_rect_sdf(px, py, half, radius):
    qx = abs(px) - (half - radius)
    qy = abs(py) - (half - radius)
    return math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - radius


def mix(c, over, a):
    return tuple(round(c[i] * (1 - a) + over[i] * a) for i in range(3))


def bezier(p0, p1, p2, p3, steps):
    out = []
    for i in range(steps + 1):
        t = i / steps
        u = 1 - t
        out.append((
            u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0],
            u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1],
        ))
    return out


def m_path():
    """The M as a polyline: left leg, a flowing valley, right leg."""
    x, top, bot, valley = 0.46, -0.42, 0.44, 0.16
    pts = [(-x, bot), (-x, top + 0.06)]
    # over the left shoulder and down into the valley
    pts += bezier((-x, top + 0.06), (-x, top - 0.10), (-0.16, top - 0.04), (0.0, valley), 24)[1:]
    # and back up over the right shoulder
    pts += bezier((0.0, valley), (0.16, top - 0.04), (x, top - 0.10), (x, top + 0.06), 24)[1:]
    pts.append((x, bot))
    segs = list(zip(pts, pts[1:]))
    lengths = [math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in segs]
    total = sum(lengths)
    starts, acc = [], 0.0
    for L in lengths:
        starts.append(acc)
        acc += L
    return segs, lengths, starts, total


def render(size):
    n = size * SS
    segs, lengths, starts, total = m_path()
    w = 0.105 if size > 20 else 0.15

    aa = 1.2 / (n / 2.0)
    rows = []
    for y in range(n):
        row = bytearray()
        vy = (y + 0.5) / n * 2 - 1
        for x in range(n):
            vx = (x + 0.5) / n * 2 - 1
            plate_a = max(0.0, min(1.0, 0.5 - rounded_rect_sdf(vx, vy, 0.97, 0.30) / aa))
            c = PLATE
            best, along = 9.0, 0.0
            for i, ((x1, y1), (x2, y2)) in enumerate(segs):
                d, t = seg_dist(vx, vy, x1, y1, x2, y2)
                if d < best:
                    best, along = d, (starts[i] + t * lengths[i]) / total
            ink = mix(MINT_DEEP, MINT, min(1.0, along * 1.4))
            c = mix(c, ink, max(0.0, min(1.0, 0.5 - (best - w) / aa)))
            row += bytes((*c, round(255 * plate_a)))
        rows.append(bytes(row))

    out = bytearray()
    for y in range(size):
        out.append(0)
        for x in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(SS):
                src = rows[y * SS + sy]
                for sx in range(SS):
                    i = (x * SS + sx) * 4
                    for k in range(4):
                        acc[k] += src[i + k]
            out += bytes(v // (SS * SS) for v in acc)
    return bytes(out)


def write_png(path, size, raw):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


OUT.mkdir(exist_ok=True)
for s in (16, 32, 48, 128):
    write_png(OUT / f"icon{s}.png", s, render(s))
    print("wrote", OUT / f"icon{s}.png")
