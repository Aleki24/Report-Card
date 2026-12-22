// The owner selects a caption. Only this local drawing vocabulary can reach the
// XML parser. No URLs, markup or other note content are interpolated into SVG.
const ink = '#13345b',
    blue = '#215de3',
    teal = '#008576',
    gold = '#e8982c';
const sky = '#dceaff',
    mint = '#c1f2e1',
    sand = '#ffebbf',
    white = '#ffffff';
const series = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('');
const box = (x: number, y: number, w: number, h: number, fill = white, r = 7, stroke = ink) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="3"/>`;
const dot = (x: number, y: number, r: number, fill = white, stroke = ink) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="3"/>`;
const path = (d: string, fill = 'none', stroke = ink, width = 4) =>
    `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const label = (x: number, y: number, value: string, size = 23, fill = ink) =>
    `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-weight="600" font-family="sans-serif" text-anchor="middle">${value}</text>`;
const at = (x: number, y: number, s: string) => `<g transform="translate(${x} ${y})">${s}</g>`;
const pins = (x: number, y: number, n: number, step = 12) => series(n, (i) => dot(x + step * i, y, 2, gold, gold));
const panel = box(24, 15, 132, 78, sky, 6);
const screen = panel + path('M90 93v14M58 107h64') + box(34, 26, 112, 55, blue, 2, blue);
const chip =
    series(6, (i) => path(`M${60 + i * 12} 12v94 M42 ${29 + i * 12}h96`, 'none', teal, 3)) +
    box(51, 21, 78, 78, ink) +
    box(65, 35, 50, 50, mint);
const beam = path('M58 28L143 56 58 88Z', sand, gold);
const cable = path('M90 78v31', 'none', ink, 14);
const plug = (d: string, detail: string) => cable + box(50, 51, 80, 42, ink) + path(d, sky) + detail;
const cells = (n: number, m: number, x: number, y: number, dx: number, dy: number) =>
    series(n, (i) => series(m, (j) => box(x + i * dx, y + j * dy, dx - 4, dy - 4, white, 2, blue)));
const keyboard = box(9, 20, 162, 80, sky) + cells(10, 3, 17, 28, 15, 17) + box(44, 80, 92, 11, white, 2, blue);
const mouse = box(54, 8, 72, 103, sky, 35) + path('M90 8v44M55 52h70') + box(84, 22, 12, 22, gold);
const disc = dot(87, 60, 49, mint) + path('M87 60L55 23Q65 12 96 12Z', white, white) + dot(87, 60, 12);
const waves = series(3, (i) =>
    path(`M${111 + i * 16} ${44 - i * 12}q${16 + i * 10} ${16 + i * 12} 0 ${32 + i * 24}`, 'none', teal, 5),
);
const display = screen + path('M46 66l25-22 18 14 19-17 25 25Z', mint, white);
const base = box(22, 69, 136, 32, sky) + dot(42, 85, 4, teal);
const hub = base + series(5, (i) => box(56 + 18 * i, 79, 12, 11, ink, 1));
const aerial = path('M35 69L25 15 M145 69l10-54');
const signal =
    series(3, (i) =>
        path(`M${57 + 11 * i} ${26 + 12 * i}q${33 - 11 * i} ${-28 + 9 * i} ${66 - 22 * i} 0`, 'none', blue, 6),
    ) + dot(90, 60, 3, blue);
type Plate = { height: number; drawing: string; description: string };
type Tile = [string, string];
function gallery(...tiles: Tile[]): Plate {
    const cols = tiles.length % 3 === 0 ? 3 : 2;
    const w = 600 / cols;
    return {
        height: Math.ceil(tiles.length / cols) * 168 + 12,
        description: tiles.map((t) => t[0]).join(', '),
        drawing: tiles
            .map(([name, art], i) =>
                at(
                    (i % cols) * w,
                    12 + 168 * Math.floor(i / cols),
                    box(9, 0, w - 18, 154, white, 16, '#dbe6f5') +
                        at(w / 2 - 90, 0, art) +
                        label(w / 2, 140, name, 22),
                ),
            )
            .join(''),
    };
}
const historical = gallery(
    [
        'Abacus',
        box(28, 12, 124, 96, sand) +
            series(
                4,
                (i) =>
                    path(`M30 ${31 + i * 19}h120`) + series(i + 1, (j) => dot(45 + j * 16, 31 + i * 19, 7, teal)),
            ),
    ],
    [
        'Number rods',
        series(
            4,
            (i) =>
                box(30 + 31 * i, 9, 26, 99, sand, 3) +
                label(43 + 31 * i, 33, String(i + 2), 19) +
                path(`M${30 + i * 31} 42h26l-26 29h26l-26 30`),
        ),
    ],
    [
        'Slide rule',
        box(9, 26, 162, 64, sand) +
            box(22, 47, 155, 22, white, 0) +
            series(14, (i) => path(`M${14 + i * 11} 27v10m0 41v10`, 'none', ink, 2)) +
            box(84, 18, 29, 81, 'none', 2, blue),
    ],
    [
        'Pascaline',
        box(15, 22, 150, 80, sand) +
            series(4, (i) => dot(39 + 34 * i, 68, 14, white) + label(39 + 34 * i, 48, String(i + 1), 20)),
    ],
    [
        'Punch card',
        box(22, 13, 136, 92, sky) +
            series(7, (i) => series(3, (j) => dot(36 + i * 18, 29 + j * 26 + (i % 2) * 9, 4, ink))),
    ],
    [
        'Engine',
        path('M16 103h148M26 19h128') +
            series(
                5,
                (i) =>
                    path(`M${40 + i * 25} 19v84`) +
                    series(4, (j) => box(31 + i * 25, 26 + j * 18, 19, 11, sand, 3)),
            ),
    ],
);
const generations = gallery(
    ['Valve', box(60, 9, 60, 80, sky, 26) + path('M74 105V40l16 31 16-31v65') + box(58, 77, 64, 18, ink)],
    [
        'Transistor',
        path('M72 60l-9 48M90 60v48M108 60l9 48') + box(51, 14, 78, 56, ink, 14) + label(90, 51, 'NPN', 21, white),
    ],
    [
        'Circuit',
        series(6, (i) => path(`M${43 + i * 19} 20v80`)) +
            box(29, 32, 122, 56, ink) +
            dot(43, 46, 4, white) +
            label(90, 68, 'IC', 24, white),
    ],
    ['Processor', chip + label(90, 67, 'CPU', 18)],
    ['Multi-core', chip + cells(2, 2, 69, 39, 23, 23)],
    [
        'AI model',
        series(3, (i) => series(2, (j) => path(`M40 ${23 + i * 37}L90 ${36 + j * 48}L140 60`, 'none', blue, 3))) +
            series(3, (i) => dot(40, 23 + i * 37, 10, sky)) +
            dot(90, 36, 11, mint) +
            dot(90, 84, 11, mint) +
            dot(140, 60, 11, sand),
    ],
);
const inputs = gallery(
    ['Keyboard', keyboard],
    ['Mouse', mouse],
    ['Trackball', box(42, 39, 96, 67, sky, 24) + dot(90, 47, 33, teal) + path('M58 89h64')],
    ['Touchpad', panel + box(38, 25, 104, 40, mint) + path('M25 73h130M90 73v19')],
    ['Joystick', base + path('M90 69l24-43', 'none', ink, 13) + dot(114, 26, 19, teal) + dot(53, 66, 7, gold)],
    ['Light pen', panel + path('M67 70l52-53 14 14-53 52-22 9Z', sand) + path('M68 70l12 13')],
);
const capture = gallery(
    ['Flatbed', base + path('M23 69L55 17h105l-5 52Z', mint) + path('M46 59h94', 'none', teal)],
    [
        'Barcode',
        series(13, (i) => path(`M${32 + 10 * i} 27v68`, 'none', ink, (i % 3) * 2 + 2)) +
            path('M18 57h144', 'none', gold),
    ],
    [
        '3D scan',
        beam +
            box(23, 15, 35, 88, sky) +
            path('M115 36l18-11 26 12v38l-21 14-23-16Z M115 36l23 13 21-12 M138 49v40', mint),
    ],
    [
        'Webcam',
        box(33, 21, 114, 63, ink, 27) + dot(90, 52, 24, sky) + dot(90, 52, 12, blue) + path('M90 84v18M64 102h52'),
    ],
    ['Microphone', box(68, 8, 44, 64, mint, 22) + path('M56 52q0 46 34 38 34 6 34-38M90 90v17M67 107h46')],
    [
        'Camera',
        box(55, 15, 68, 26, ink) +
            box(24, 30, 132, 69, sky) +
            dot(93, 65, 29, white) +
            dot(93, 65, 17, blue) +
            dot(42, 46, 5, gold),
    ],
);
const touch = gallery(
    [
        'Resistive',
        path('M23 70h134M23 48h32q35 0 35 22 0-22 35-22h32') +
            path('M90 12v34m-9-10 9 10 9-10', 'none', gold) +
            box(23, 78, 134, 16, sky),
    ],
    [
        'Capacitive',
        box(23, 65, 134, 29, sky) +
            series(6, (i) => dot(36 + 21 * i, 77, 4, teal)) +
            path('M76 12v33q15 32 30 0V12', sand),
    ],
    [
        'Infrared',
        panel +
            series(5, (i) => path(`M${46 + 22 * i} 20v69 M29 ${27 + 14 * i}h122`, 'none', teal, 2)) +
            dot(92, 56, 14, sand),
    ],
);
const outputs = gallery(
    ['CRT', path('M21 17h80l55 24v36l-55 20H21Z', sky) + box(26, 24, 65, 65, ink) + path('M101 17v80')],
    ['Flat display', display],
    ['Projector', base + dot(127, 82, 21, mint) + beam],
    ['Speaker', path('M24 47h28l42-32v90L52 73H24Z', sky) + waves],
    [
        'Plotter',
        base +
            box(50, 21, 80, 87, white) +
            path('M59 61l22-14 23 12 14-25', 'none', blue) +
            path('M29 30h120') +
            box(95, 14, 24, 28, gold),
    ],
    [
        'Actuator',
        box(23, 32, 81, 62, mint) +
            path('M104 62h52', 'none', ink, 10) +
            path('M138 47l18 15-18 15') +
            label(63, 71, 'M'),
    ],
);
const print = gallery(
    [
        'Inkjet',
        box(24, 86, 132, 13, sky) +
            box(51, 16, 78, 27, ink) +
            series(3, (i) => dot(65 + i * 25, 57 + i * 8, 5, [blue, teal, gold][i])),
    ],
    [
        'Laser',
        box(24, 86, 132, 13, sky) +
            dot(90, 59, 26, mint) +
            path('M27 14h40l20 19', 'none', gold, 6) +
            path('M90 59l13-7-2 10'),
    ],
    [
        'Dot matrix',
        box(24, 86, 132, 13, sky) +
            box(39, 19, 102, 23, ink) +
            series(6, (i) => path(`M${54 + i * 14} 42v${20 + 10 * (i % 2)}`)) +
            path('M29 77h122', 'none', blue),
    ],
);
const memory = gallery(
    [
        'RAM',
        box(14, 29, 152, 62, mint) + series(5, (i) => box(23 + 28 * i, 40, 21, 31, ink, 3)) + pins(26, 83, 12),
    ],
    ['ROM chip', chip + label(90, 67, 'ROM', 18)],
    [
        'Hard disk',
        box(28, 8, 118, 100, sky) +
            dot(80, 55, 39, white) +
            dot(80, 55, 9, teal) +
            path('M130 92L88 74l35 6Z', gold),
    ],
    [
        'SSD',
        box(18, 25, 144, 65, sky) +
            cells(3, 1, 31, 39, 36, 40) +
            pins(149, 43, 1) +
            pins(149, 57, 1) +
            pins(149, 71, 1),
    ],
    ['Optical disc', disc],
    [
        'Flash drive',
        box(106, 38, 56, 44, sky) + box(19, 27, 101, 66, teal, 18) + path('M134 52h8M134 68h8') + dot(39, 60, 8),
    ],
);
const ports = gallery(
    ['USB A', plug('M34 25h112v51H34Z', box(45, 36, 90, 16, blue, 1) + pins(60, 63, 6))],
    ['USB B', plug('M58 33l14-14h36l14 14v46H58Z', box(72, 39, 36, 25, white, 1))],
    ['USB C', cable + box(27, 30, 126, 48, sky, 24) + box(49, 50, 82, 8, ink)],
    ['HDMI', plug('M26 30h128v31l-16 15H42L26 61Z', path('M47 51h86') + pins(51, 62, 8, 11))],
    ['DisplayPort', plug('M27 28h126v45H44L27 56Z', path('M48 52h88'))],
    ['Ethernet', plug('M41 28h98v50H41Z M72 28V18h36v10', pins(55, 55, 8, 10))],
);
const morePorts = gallery(
    [
        'VGA',
        plug(
            'M22 22h136l-12 58H34Z',
            series(3, (i) => pins(53 + (i % 2) * 8, 37 + i * 14, 5, 17)),
        ),
    ],
    ['DVI', plug('M14 23h152v55H14Z', series(3, (i) => pins(29, 37 + i * 14, 8, 11)) + path('M125 51h25'))],
    [
        'Audio jack',
        cable + box(68, 61, 44, 33, ink) + path('M80 60V24l10-14 10 14v36Z', sand) + path('M80 33h20M80 47h20'),
    ],
    ['AC inlet', plug('M40 35l17-16h66l17 16v47H40Z', path('M63 51v13M117 51v13M90 34v13', 'none', ink, 8))],
);
const media = gallery(
    [
        'Twisted pair',
        series(2, (i) =>
            path(
                'M18 ' + (i ? 48 : 72) + 'q18 ' + (i ? 26 : -26) + ' 36 0t36 0t36 0t36 0',
                'none',
                i ? blue : gold,
                7,
            ),
        ),
    ],
    ['Coaxial', box(17, 30, 91, 60, ink) + box(87, 39, 47, 42, sky) + path('M134 60h29', 'none', gold, 9)],
    ['Fibre', box(10, 34, 160, 52, mint) + path('M16 58l28-21 52 46 46-46 22 17', 'none', blue)],
    ['Radio', signal + path('M90 60l-22 45m22-45 22 45M76 88h28')],
    [
        'Satellite',
        path('M18 94q55 0 55-55Z', sky) +
            path('M38 74l26 27M120 13l36 32-15 15-34-34Z', mint) +
            path('M43 54l52-32M80 62l53 19', 'none', teal),
    ],
    ['Infrared', box(18, 36, 60, 46, ink) + waves + dot(79, 59, 7, gold)],
);
const hardware = gallery(
    ['Switch', hub],
    ['Router', hub + aerial],
    ['Access point', base + signal],
    ['Modem', base + path('M30 47q15-45 30 0t30 0h13V29h24v18h19', 'none', blue)],
    [
        'Network card',
        box(22, 25, 136, 71, mint) + box(36, 37, 44, 42, ink) + box(121, 36, 39, 47, white) + pins(45, 87, 8),
    ],
    ['Server', series(3, (i) => at(0, -56 + i * 34, base + path('M69 85h66')))],
);
const nodes = (pairs: number[][]) => pairs.map(([x, y]) => dot(x, y, 10, mint)).join('');
const corners = [
    [36, 20],
    [144, 20],
    [36, 99],
    [144, 99],
];
const layouts = gallery(
    ['Bus', path('M20 60h140M36 20v79M144 20v79') + nodes(corners)],
    ['Star', path('M36 20l108 79M144 20L36 99') + nodes(corners) + dot(90, 60, 14, sand)],
    ['Ring', box(36, 20, 108, 79, 'none') + nodes(corners)],
    ['Full mesh', box(36, 20, 108, 79, 'none') + path('M36 20l108 79M144 20L36 99') + nodes(corners)],
    ['Partial mesh', box(36, 20, 108, 79, 'none') + path('M36 20l108 79') + nodes(corners)],
    [
        'Tree',
        path('M20 99l30-42 30 42m-30-42 40-37 40 37-30 42m30-42 30 42') +
            nodes([
                [20, 99],
                [50, 57],
                [80, 99],
                [90, 20],
                [130, 57],
                [100, 99],
                [160, 99],
            ]),
    ],
);
function plate(height: number, description: string, drawing: string): Plate {
    return { height, description, drawing };
}
function tag(x: number, y: number, w: number, name: string, fill = sky) {
    return box(x, y, w, 54, fill, 13) + label(x + w / 2, y + 35, name);
}
const right = path('M0 0h40m-10-10 10 10-10 10', 'none', blue);
const down = path('M0 0v32m-9-9 9 9 9-9', 'none', blue);
const both = right + path('M10-10L0 0l10 10', 'none', blue);
const architecture = plate(
    290,
    'Input reaches the CPU. The CPU exchanges instructions and data with memory and sends results to output.',
    tag(181, 15, 238, 'Main memory', mint) +
        tag(14, 111, 127, 'Input') +
        at(148, 138, right) +
        tag(198, 111, 204, 'CPU', sand) +
        at(411, 138, right) +
        tag(459, 111, 127, 'Output') +
        tag(181, 211, 238, 'Storage', mint) +
        path('M300 74v31m-8-8 8 8 8-8m-16-15 8-8 8 8M300 172v32m-8-8 8 8 8-8m-16-15 8-8 8 8', 'none', blue),
);
const cpu = plate(
    277,
    'Program counter to memory address register. Memory data register to instruction register. Control unit directs the ALU.',
    tag(15, 18, 126, 'PC') +
        at(153, 46, right) +
        tag(206, 18, 145, 'MAR') +
        at(367, 46, right) +
        tag(420, 18, 165, 'Memory', mint) +
        at(500, 78, down) +
        tag(420, 116, 165, 'MDR') +
        at(408, 143, '<g transform="rotate(180)">' + right + '</g>') +
        tag(206, 116, 145, 'IR') +
        at(193, 143, '<g transform="rotate(180)">' + right + '</g>') +
        tag(15, 116, 126, 'Control', sand) +
        at(78, 176, down) +
        tag(15, 214, 126, 'ALU', sand) +
        at(152, 241, both) +
        tag(206, 214, 245, 'Accumulator', mint),
);
function stack(names: string[]) {
    return plate(
        14 + names.length * 66,
        'From the top down, ' + names.join(', '),
        names.map((s, i) => tag(40, 12 + 66 * i, 520, s, [sky, mint, sand][i % 3])).join(''),
    );
}
const os = stack(['User action', 'Application', 'Operating system', 'Device driver', 'Hardware']);
const layers = plate(
    432,
    'OSI application, presentation and session map to application. Transport maps to transport. Network maps to internet. Data link and physical map to link.',
    label(158, 32, 'OSI') +
        label(445, 32, 'TCP/IP') +
        ['Application', 'Presentation', 'Session', 'Transport', 'Network', 'Data link', 'Physical']
            .map(
                (s, i) =>
                    box(22, 46 + i * 54, 270, 49, [sky, sky, sky, mint, sand, white, white][i]) +
                    label(157, 79 + i * 54, s),
            )
            .join('') +
        box(308, 46, 270, 157, sky) +
        label(443, 132, 'Application') +
        box(308, 208, 270, 49, mint) +
        label(443, 241, 'Transport') +
        box(308, 262, 270, 49, sand) +
        label(443, 295, 'Internet') +
        box(308, 316, 270, 103, white) +
        label(443, 374, 'Link'),
);
const signals = plate(
    224,
    'An analogue signal varies continuously. A digital signal encodes symbols in discrete levels.',
    label(100, 62, 'Analogue') +
        label(100, 172, 'Digital') +
        path('M195 56h375M195 166h375', 'none', '#bdd1e7', 2) +
        path('M195 56q31-72 62 0t62 0t62 0t62 0t62 0t62 0', 'none', teal, 6) +
        path('M195 193h62v-54h124v54h62v-54h62v54h62', 'none', blue, 6) +
        [0, 1, 1, 0, 1, 0].map((s, i) => label(226 + i * 62, 124, String(s), 20)).join(''),
);
const duplex = plate(
    241,
    'Simplex goes one way. Half duplex takes turns. Full duplex carries both directions together.',
    ['Simplex', 'Half duplex', 'Full duplex']
        .map((s, i) =>
            at(
                0,
                16 + i * 77,
                tag(220, 0, 82, 'A') +
                    label(108, 36, s) +
                    tag(489, 0, 82, 'B') +
                    path('M316 18h160m-10-9 10 9-10 9', 'none', blue) +
                    (i ? path('M476 39H316m10-9-10 9 10 9', 'none', teal) : '') +
                    (i === 1 ? box(367, 2, 58, 51, white) + label(396, 35, 'or', 19) : ''),
            ),
        )
        .join(''),
);
const flow = plate(
    484,
    'Read number n. If n is less than zero output Invalid, otherwise output OK. Both branches stop.',
    box(197, 12, 206, 51, mint, 25) +
        label(300, 46, 'Start') +
        at(300, 68, down) +
        path('M196 106h230l-22 52H174Z', sky) +
        label(300, 141, 'Read n') +
        at(300, 164, down) +
        path('M300 201l116 55-116 55-116-55Z', sand) +
        label(300, 264, 'Negative?') +
        path('M184 256H117v66m-9-9 9 9 9-9M416 256h67v66m-9-9 9 9 9-9', 'none', blue) +
        label(124, 243, 'Yes') +
        label(471, 243, 'No') +
        path('M40 328h181l-22 51H18Z M401 328h181l-22 51H379Z', sky) +
        label(120, 362, 'Show Invalid') +
        label(483, 362, 'Show OK') +
        path('M117 379v24h366v-24M300 403v20m-9-9 9 9 9-9', 'none', blue) +
        box(197, 428, 206, 46, mint, 23) +
        label(300, 460, 'Stop'),
);
const bits = plate(
    192,
    '16 plus 8 plus 4 plus 1 gives 29. Bits from left to right are 0 0 0 1 1 1 0 1.',
    [0, 0, 0, 1, 1, 1, 0, 1]
        .map((v, i) =>
            at(
                13 + i * 72,
                0,
                label(34, 40, String(2 ** (7 - i))) +
                    box(0, 56, 66, 60, v ? mint : white) +
                    label(33, 97, String(v), 32),
            ),
        )
        .join('') + label(300, 165, '16 + 8 + 4 + 1 = 29'),
);
const queues = plate(
    224,
    'A queue removes the first item received. A stack removes the most recent item first.',
    label(91, 67, 'Queue') +
        label(91, 173, 'Stack') +
        label(206, 66, 'Out', 20) +
        label(549, 66, 'In', 20) +
        label(548, 173, 'In / out', 20) +
        at(272, 58, '<g transform="rotate(180)">' + right + '</g>') +
        at(521, 58, '<g transform="rotate(180)">' + right + '</g>') +
        at(460, 165, both) +
        series(
            3,
            (i) =>
                tag(278 + 66 * i, 32, 60, String(i + 1), i === 0 ? mint : sky) +
                tag(270 + 66 * i, 138, 60, String(i + 1), i === 2 ? sand : sky),
        ),
);
const controls = plate(
    324,
    'Keyboard groups include function, letter, navigation and number keys. A mouse has left and right buttons and a scroll wheel.',
    box(16, 13, 568, 144, white) +
        box(29, 24, 343, 40, sky) +
        label(200, 52, 'Function keys', 21) +
        box(29, 73, 343, 71, mint) +
        label(201, 116, 'Letters and space') +
        box(381, 24, 84, 120, sky) +
        path('M401 84h43m-8-8 8 8-8 8M423 47v72m-8-8 8 8 8-8') +
        box(474, 24, 97, 120, sand) +
        label(523, 92, '0–9') +
        at(210, 185, mouse) +
        path('M276 224H186M324 224h88M300 218v-40h99', 'none', blue, 3) +
        label(119, 230, 'Left button') +
        label(492, 230, 'Right button') +
        label(446, 184, 'Wheel'),
);
const interfaces = plate(
    221,
    'The same folder shown in a window with icons and as lines of text in a terminal.',
    box(12, 14, 280, 153, white) +
        box(12, 14, 280, 40, sky) +
        label(148, 41, 'Grade10', 21) +
        [0, 1]
            .map((i) =>
                at(
                    42 + i * 126,
                    76,
                    path('M0 0h23l9 10h51v37H0Z', sand) + label(41, 73, i ? 'Final' : 'Drafts', 20),
                ),
            )
            .join('') +
        box(308, 14, 280, 153, ink) +
        label(440, 55, 'Grade10 / dir', 22, white) +
        label(440, 95, 'Drafts', 22, mint) +
        label(440, 135, 'Final', 22, mint) +
        label(151, 202, 'Graphical interface') +
        label(447, 202, 'Command line'),
);
const routing = plate(
    278,
    'Workstations connect through a switch. A router links the school network to the provider. A second branch connects a wireless device.',
    tag(17, 19, 140, 'PC 1') +
        tag(17, 119, 140, 'PC 2') +
        path('M157 46h28v100h-28m28-49h34', 'none', blue) +
        tag(220, 70, 145, 'Switch', mint) +
        at(372, 97, both) +
        tag(419, 70, 163, 'Router', sand) +
        path('M500 124v42M292 124v42', 'none', blue) +
        tag(200, 166, 184, 'Access point', mint) +
        tag(419, 166, 163, 'Provider', sand) +
        at(26, 135, signal) +
        label(115, 239, 'Tablet') +
        path('M170 201h25', 'none', teal),
);
const combine = plate(
    228,
    'Two senders share one link between a multiplexer and a demultiplexer, then data is separated.',
    tag(12, 25, 80, 'A') +
        tag(12, 145, 80, 'B', mint) +
        tag(507, 25, 80, 'A') +
        tag(507, 145, 80, 'B', mint) +
        path('M92 52l47 42m-47 78 47-42M461 94l46-42m-46 78 46 42', 'none', blue) +
        box(139, 45, 76, 131, sand) +
        label(177, 118, 'MUX', 20) +
        box(385, 45, 76, 131, sand) +
        label(423, 105, 'DE', 20) +
        label(423, 130, 'MUX', 20) +
        series(
            4,
            (i) =>
                box(220 + i * 40, 91, 40, 40, i % 2 ? mint : sky, 1) +
                label(240 + i * 40, 119, i % 2 ? 'B' : 'A', 19),
        ) +
        label(300, 69, 'Link'),
);
const trace = plate(
    246,
    'After each pass the largest remaining value moves to the right. First 8, then 5, are fixed in position.',
    [
        [5, 8, 2, 4],
        [5, 2, 4, 8],
        [2, 4, 5, 8],
    ]
        .map((row, i) =>
            at(
                0,
                18 + i * 77,
                label(98, 36, i ? 'Pass ' + i : 'Start') +
                    row.map((n, j) => tag(192 + 96 * j, 0, 85, String(n), j >= 4 - i ? mint : sky)).join(''),
            ),
        )
        .join(''),
);
const decision = plate(
    245,
    'Two numbers enter a function. The function adds them and returns one total.',
    tag(10, 28, 122, 'a = 18') +
        tag(10, 157, 122, 'b = 7') +
        path('M132 55h26v129h-26') +
        at(158, 120, right) +
        box(204, 52, 181, 137, mint) +
        label(294, 100, 'add(a, b)') +
        label(294, 150, '18 + 7') +
        at(391, 120, right) +
        tag(438, 93, 149, '25', sand),
);
const figures: Record<string, Plate> = {
    'Keyboard and mouse controls': controls,
    'Two user interfaces': interfaces,
    'A school network': routing,
    'Sharing a link': combine,
    'Bubble sort passes': trace,
    'Inputs and return value': decision,
    'Early calculating machines': historical,
    'From valves to AI': generations,
    'A stored-program computer': architecture,
    'Eight binary places': bits,
    'Keys and pointing devices': inputs,
    'Capturing real-world data': capture,
    'How touch is detected': touch,
    'Output devices': outputs,
    'Printing methods': print,
    'Memory and storage': memory,
    'Registers in action': cpu,
    'From user to device': os,
    'Digital connectors': ports,
    'More workstation connectors': morePorts,
    'Two signal types': signals,
    'Direction of communication': duplex,
    'Network layers': layers,
    'Transmission media': media,
    'Connecting a network': hardware,
    'Network layouts': layouts,
    'A decision with two paths': flow,
    'Queue and stack': queues,
};
export const figureNames = Object.keys(figures);
export function studyFigure(caption: string) {
    if (!caption.startsWith('Figure · ')) return null;
    const name = caption.slice('Figure · '.length);
    if (!Object.prototype.hasOwnProperty.call(figures, name)) return null;
    const { height, description, drawing } = figures[name];
    return {
        height,
        description,
        svg: `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="${height}" viewBox="0 0 600 ${height}">${box(0, 0, 600, height, '#f1f6fd', 18, 'none')}${drawing}</svg>`,
    };
}

export function insertFigure(body: string, cursor: number, name: string) {
    if (!figureNames.includes(name)) return null;
    const end = body.indexOf('\n', Math.max(0, cursor));
    const at = end === -1 ? body.length : end;
    const before = body.slice(0, at);
    const prefix = before + (before && !before.endsWith('\n') ? '\n' : '') + '### Figure · ' + name;
    const result = prefix + body.slice(at);
    return result.length > 40000 ? null : { body: result, cursor: prefix.length };
}
