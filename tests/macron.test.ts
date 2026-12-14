import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	convertMacronsInEditor,
	convertMacronsInText,
	DEFAULT_SETTINGS,
	findMacronChangeAtCursor,
	formatMappingPreview,
	isValidPrefix,
	normalizeSelection,
	planMacronChanges,
	sanitizeSettings,
	type TextChange,
	type TextEditorLike,
	type TextPosition,
	type TextSelection,
} from '../src/macron.ts';

class MockEditor implements TextEditorLike {
	lines: string[];
	selections: TextSelection[];
	transactions: Array<{ changes: TextChange[]; origin?: string }> = [];

	constructor(lines: string[], selections: TextSelection[]) {
		this.lines = [...lines];
		this.selections = selections;
	}

	listSelections(): TextSelection[] {
		return this.selections;
	}

	getLine(line: number): string {
		return this.lines[line] ?? '';
	}

	lineCount(): number {
		return this.lines.length;
	}

	getRange(from: TextPosition, to: TextPosition): string {
		if (from.line === to.line) {
			return this.getLine(from.line).slice(from.ch, to.ch);
		}
		const parts: string[] = [];
		parts.push(this.getLine(from.line).slice(from.ch));
		for (let line = from.line + 1; line < to.line; line += 1) {
			parts.push(this.getLine(line));
		}
		parts.push(this.getLine(to.line).slice(0, to.ch));
		return parts.join('\n');
	}

	transaction(tx: { changes: TextChange[] }, origin?: string): void {
		this.transactions.push({ changes: tx.changes, origin });
		const fullText = this.lines.join('\n');
		const toOffset = (pos: TextPosition): number => {
			let offset = 0;
			for (let line = 0; line < pos.line; line += 1) {
				offset += (this.lines[line]?.length ?? 0) + 1;
			}
			return offset + pos.ch;
		};

		const sortedDesc = [...tx.changes].sort((a, b) => toOffset(b.from) - toOffset(a.from));
		let updated = fullText;
		for (const change of sortedDesc) {
			const start = toOffset(change.from);
			const end = toOffset(change.to);
			updated = updated.slice(0, start) + change.text + updated.slice(end);
		}
		this.lines = updated.split('\n');
	}
}

describe('convertMacronsInText', () => {
	it('converts all lowercase and uppercase Hepburn vowels standalone', () => {
		const pairs: Array<[string, string]> = [
			['-a', 'ā'],
			['-e', 'ē'],
			['-i', 'ī'],
			['-o', 'ō'],
			['-u', 'ū'],
			['-A', 'Ā'],
			['-E', 'Ē'],
			['-I', 'Ī'],
			['-O', 'Ō'],
			['-U', 'Ū'],
		];

		for (const [input, expected] of pairs) {
			assert.equal(convertMacronsInText(input), expected);
		}
	});

	it('converts shortcuts inside words and across full words', () => {
		assert.equal(convertMacronsInText('T-o'), 'Tō');
		assert.equal(convertMacronsInText('T-oky-o'), 'Tōkyō');
		assert.equal(convertMacronsInText('-Osaka'), 'Ōsaka');
		assert.equal(convertMacronsInText('Ky-ush-u'), 'Kyūshū');
		assert.equal(convertMacronsInText('Tokyo--Osaka'), 'Tokyo-Ōsaka');
	});

	it('leaves non-matching sequences unchanged', () => {
		assert.equal(convertMacronsInText(''), '');
		assert.equal(convertMacronsInText('-k'), '-k');
		assert.equal(convertMacronsInText('Tōkyō-shi'), 'Tōkyō-shi');
		assert.equal(convertMacronsInText('a - o'), 'a - o');
	});

	it('supports custom prefixes including regex metacharacters safely', () => {
		for (const prefix of ['^', '.', '$', '\\', '--', '==']) {
			assert.equal(convertMacronsInText(`T${prefix}oky${prefix}o`, prefix), 'Tōkyō');
		}
	});

	it('processes very large strings in linear time without ReDoS', () => {
		const largeInput = '-'.repeat(100_000) + 'o';
		const start = performance.now();
		const output = convertMacronsInText(largeInput);
		const elapsedMs = performance.now() - start;

		assert.equal(output, '-'.repeat(99_999) + 'ō');
		assert.ok(elapsedMs < 250, `Expected linear-time scan < 250ms, got ${elapsedMs}ms`);
	});
});

describe('findMacronChangeAtCursor', () => {
	it('converts standalone and in-word sequences immediately before cursor', () => {
		assert.deepEqual(findMacronChangeAtCursor('-o', { line: 0, ch: 2 }), {
			from: { line: 0, ch: 0 },
			to: { line: 0, ch: 2 },
			text: 'ō',
		});

		assert.deepEqual(findMacronChangeAtCursor('T-o', { line: 0, ch: 3 }), {
			from: { line: 0, ch: 1 },
			to: { line: 0, ch: 3 },
			text: 'ō',
		});

		assert.deepEqual(findMacronChangeAtCursor('T-okyo', { line: 2, ch: 3 }), {
			from: { line: 2, ch: 1 },
			to: { line: 2, ch: 3 },
			text: 'ō',
		});
	});

	it('handles double hyphens and unicode characters before sequence', () => {
		assert.deepEqual(findMacronChangeAtCursor('--o', { line: 0, ch: 3 }), {
			from: { line: 0, ch: 1 },
			to: { line: 0, ch: 3 },
			text: 'ō',
		});

		assert.deepEqual(findMacronChangeAtCursor('東京T-o', { line: 0, ch: 5 }), {
			from: { line: 0, ch: 3 },
			to: { line: 0, ch: 5 },
			text: 'ō',
		});

		assert.deepEqual(findMacronChangeAtCursor('🚀-o', { line: 0, ch: 4 }), {
			from: { line: 0, ch: 2 },
			to: { line: 0, ch: 4 },
			text: 'ō',
		});
	});

	it('returns null for non-matching sequences or out-of-bounds cursors', () => {
		assert.equal(findMacronChangeAtCursor('T-k', { line: 0, ch: 3 }), null);
		assert.equal(findMacronChangeAtCursor('o', { line: 0, ch: 1 }), null);
		assert.equal(findMacronChangeAtCursor('', { line: 0, ch: 0 }), null);
		assert.equal(findMacronChangeAtCursor('-o', { line: 0, ch: 1 }), null);
		assert.equal(findMacronChangeAtCursor('-o', { line: 0, ch: 99 }), null);
		assert.equal(findMacronChangeAtCursor('-o', { line: -1, ch: 2 }), null);
	});
});

describe('convertMacronsInEditor', () => {
	it('converts in-word at cursor and updates editor atomically', () => {
		const editor = new MockEditor(
			['T-o'],
			[{ anchor: { line: 0, ch: 3 }, head: { line: 0, ch: 3 } }],
		);
		const changed = convertMacronsInEditor(editor);
		assert.equal(changed, true);
		assert.deepEqual(editor.lines, ['Tō']);
		assert.equal(editor.transactions.length, 1);
		assert.equal(editor.transactions[0]?.origin, 'hepburn-macrons');
	});

	it('converts mid-word cursor without altering trailing text', () => {
		const editor = new MockEditor(
			['T-okyo'],
			[{ anchor: { line: 0, ch: 3 }, head: { line: 0, ch: 3 } }],
		);
		assert.equal(convertMacronsInEditor(editor), true);
		assert.deepEqual(editor.lines, ['Tōkyo']);
	});

	it('converts forward, reversed, and multi-line selections', () => {
		const forward = new MockEditor(
			['T-oky-o'],
			[{ anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 7 } }],
		);
		assert.equal(convertMacronsInEditor(forward), true);
		assert.deepEqual(forward.lines, ['Tōkyō']);

		const reversed = new MockEditor(
			['Ky-ush-u', '-Osaka'],
			[{ anchor: { line: 1, ch: 6 }, head: { line: 0, ch: 0 } }],
		);
		assert.equal(convertMacronsInEditor(reversed), true);
		assert.deepEqual(reversed.lines, ['Kyūshū', 'Ōsaka']);
	});

	it('handles multiple cursors in a single atomic transaction', () => {
		const editor = new MockEditor(
			['T-o and Ky-o'],
			[
				{ anchor: { line: 0, ch: 12 }, head: { line: 0, ch: 12 } },
				{ anchor: { line: 0, ch: 3 }, head: { line: 0, ch: 3 } },
			],
		);
		assert.equal(convertMacronsInEditor(editor), true);
		assert.deepEqual(editor.lines, ['Tō and Kyō']);
		assert.equal(editor.transactions.length, 1);
		assert.equal(editor.transactions[0]?.changes.length, 2);
	});

	it('filters overlapping changes cleanly', () => {
		const editor = new MockEditor(
			['T-oky-o'],
			[
				{ anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 7 } },
				{ anchor: { line: 0, ch: 3 }, head: { line: 0, ch: 3 } },
			],
		);
		const planned = planMacronChanges(editor);
		assert.equal(planned.length, 1);
		assert.equal(convertMacronsInEditor(editor), true);
		assert.deepEqual(editor.lines, ['Tōkyō']);
	});

	it('does not dispatch a transaction when nothing matches', () => {
		const editor = new MockEditor(
			['Tōkyō-eki'],
			[{ anchor: { line: 0, ch: 9 }, head: { line: 0, ch: 9 } }],
		);
		assert.equal(convertMacronsInEditor(editor), false);
		assert.equal(editor.transactions.length, 0);
	});
});

describe('selection normalization and settings validation', () => {
	it('normalizes forward, backward, and collapsed selections', () => {
		assert.deepEqual(
			normalizeSelection({ anchor: { line: 1, ch: 5 }, head: { line: 0, ch: 2 } }),
			{ from: { line: 0, ch: 2 }, to: { line: 1, ch: 5 }, isEmpty: false },
		);
		assert.deepEqual(
			normalizeSelection({ anchor: { line: 0, ch: 4 }, head: { line: 0, ch: 4 } }),
			{ from: { line: 0, ch: 4 }, to: { line: 0, ch: 4 }, isEmpty: true },
		);
	});

	it('validates trigger prefixes strictly', () => {
		for (const valid of ['-', '--', '^', ':', '==', '~']) {
			assert.equal(isValidPrefix(valid), true);
		}
		for (const invalid of ['', ' ', ' -', 'a', 'O', '-o', '---', '\n', '\t', '\u0000', '\u007F']) {
			assert.equal(isValidPrefix(invalid), false);
		}
	});

	it('sanitizes persisted settings safely without prototype pollution', () => {
		const defaultSnapshot = { ...DEFAULT_SETTINGS };

		assert.deepEqual(sanitizeSettings(null), { prefix: '-' });
		assert.deepEqual(sanitizeSettings(undefined), { prefix: '-' });
		assert.deepEqual(sanitizeSettings([]), { prefix: '-' });
		assert.deepEqual(sanitizeSettings('invalid'), { prefix: '-' });
		assert.deepEqual(sanitizeSettings({ prefix: '' }), { prefix: '-' });
		assert.deepEqual(sanitizeSettings({ prefix: 'a' }), { prefix: '-' });
		assert.deepEqual(sanitizeSettings({ prefix: '--' }), { prefix: '--' });

		const payload: unknown = JSON.parse('{"__proto__":{"polluted":true},"prefix":"^"}');
		const sanitized = sanitizeSettings(payload);
		assert.deepEqual(sanitized, { prefix: '^' });
		assert.equal(({} as Record<string, unknown>).polluted, undefined);
		assert.deepEqual(DEFAULT_SETTINGS, defaultSnapshot);
	});

	it('formats mapping previews cleanly', () => {
		const preview = formatMappingPreview('-');
		assert.equal(preview.lowercase, '-a → ā, -e → ē, -i → ī, -o → ō, -u → ū');
		assert.equal(preview.uppercase, '-A → Ā, -E → Ē, -I → Ī, -O → Ō, -U → Ū');
	});
});
