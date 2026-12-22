import test from 'node:test';
import assert from 'node:assert/strict';
import { figureNames, insertFigure, studyFigure } from '../src/lib/study-figures.ts';
import { noteBlocks } from '../src/lib/study-resources.ts';
test('Owner inserts a local illustration without replacing any lesson text', () => {
    for (const name of figureNames) {
        const { body, cursor } = insertFigure('Before\nAfter', 2, name);
        assert.equal(body.slice(cursor), '\nAfter');
        const [first, caption, last] = noteBlocks(body);
        assert.equal(first.text, 'Before');
        assert.equal(last.text, 'After');
        assert.equal(caption.kind, 'subheading');
        const plate = studyFigure(caption.text);
        assert.ok(plate.height > 0 && plate.description);
        assert.match(plate.svg, /^<svg /);
        assert.doesNotMatch(plate.svg, /NaN|undefined|href=|<script|<foreignObject|<image|onload/i);
    }
});
test('No arbitrary SVG, broken captions or prototype properties', () => {
    for (const unsafe of ['toString', '__proto__', '<svg onload="alert(1)">', 'Other topic']) {
        assert.equal(studyFigure('Figure · ' + unsafe), null);
        assert.equal(insertFigure('', 0, unsafe), null);
    }
    assert.equal(insertFigure('a'.repeat(39999), 0, figureNames[0]), null);
    assert.equal(insertFigure('', 0, figureNames[0]).body, '### Figure · ' + figureNames[0]);
});
test('Preserve indentation and render code literally', () => {
    assert.deepEqual(noteBlocks('## Topic\r\n| if x:\r\n|     print(2**3)\n\n> Check'), [
        { kind: 'heading', text: 'Topic' },
        { kind: 'code', text: 'if x:\n    print(2**3)' },
        { kind: 'key', text: 'Check' },
    ]);
});
