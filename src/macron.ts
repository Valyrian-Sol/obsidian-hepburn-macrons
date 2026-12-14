/**
 * Mapping from plain ASCII vowels to Hepburn romanization macron characters.
 * Using a Map avoids prototype-chain lookups on arbitrary user input.
 */
export const MACRON_MAP: ReadonlyMap<string, string> = new Map<string, string>([
	['a', 'ā'],
	['e', 'ē'],
	['i', 'ī'],
	['o', 'ō'],
	['u', 'ū'],
	['A', 'Ā'],
	['E', 'Ē'],
	['I', 'Ī'],
	['O', 'Ō'],
	['U', 'Ū'],
]);

/** Ordered vowels used to render human-readable mapping previews. */
export const MACRON_VOWELS: readonly string[] = ['a', 'e', 'i', 'o', 'u', 'A', 'E', 'I', 'O', 'U'];

/** Plugin settings persisted in Obsidian's local data store. */
export interface HepburnMacronsSettings {
	prefix: string;
}

/** Default settings for the Hepburn Macrons plugin. */
export const DEFAULT_SETTINGS: Readonly<HepburnMacronsSettings> = {
	prefix: '-',
};

/** Line and character offset in an editor document (0-based). */
export interface TextPosition {
	line: number;
	ch: number;
}

/** Selection range with anchor and head positions. */
export interface TextSelection {
	anchor: TextPosition;
	head: TextPosition;
}

/** Single atomic text replacement inside an editor transaction. */
export interface TextChange {
	from: TextPosition;
	to: TextPosition;
	text: string;
}

/** Minimal editor interface compatible with Obsidian's Editor API. */
export interface TextEditorLike {
	listSelections(): TextSelection[];
	getLine(line: number): string;
	lineCount(): number;
	getRange(from: TextPosition, to: TextPosition): string;
	transaction(tx: { changes: TextChange[] }, origin?: string): void;
}

/**
 * Validate a trigger prefix.
 * Must be 1 to 2 non-whitespace, non-control, non-ASCII-letter characters so
 * normal word typing and multi-vowel combinations are never intercepted.
 */
export function isValidPrefix(value: string): boolean {
	if (value.length < 1 || value.length > 2) {
		return false;
	}
	for (let i = 0; i < value.length; i += 1) {
		const code = value.charCodeAt(i);
		const isControl = code <= 0x20 || code === 0x7f;
		const isAsciiLetter = (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
		const isWhitespace = /\s/.test(value.charAt(i));
		if (isControl || isAsciiLetter || isWhitespace) {
			return false;
		}
	}
	return true;
}

/**
 * Sanitize untrusted persisted settings into a fresh validated settings object.
 */
export function sanitizeSettings(raw: unknown): HepburnMacronsSettings {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
		return { prefix: DEFAULT_SETTINGS.prefix };
	}
	const record = raw as Record<string, unknown>;
	const rawPrefix = Object.prototype.hasOwnProperty.call(record, 'prefix') ? record.prefix : undefined;
	const prefix = typeof rawPrefix === 'string' && isValidPrefix(rawPrefix)
		? rawPrefix
		: DEFAULT_SETTINGS.prefix;
	return { prefix };
}

/**
 * Compare two editor positions chronologically.
 * Returns negative if `a < b`, 0 if equal, positive if `a > b`.
 */
export function comparePositions(a: TextPosition, b: TextPosition): number {
	if (a.line !== b.line) {
		return a.line - b.line;
	}
	return a.ch - b.ch;
}

/**
 * Normalize a selection into ordered `[from, to]` bounds and an emptiness flag.
 */
export function normalizeSelection(selection: TextSelection): {
	from: TextPosition;
	to: TextPosition;
	isEmpty: boolean;
} {
	const cmp = comparePositions(selection.anchor, selection.head);
	if (cmp === 0) {
		return { from: selection.anchor, to: selection.head, isEmpty: true };
	}
	if (cmp < 0) {
		return { from: selection.anchor, to: selection.head, isEmpty: false };
	}
	return { from: selection.head, to: selection.anchor, isEmpty: false };
}

/**
 * Convert all `<prefix><vowel>` sequences in `text` in a single linear O(n) pass.
 * Works both standalone (e.g. `-o` -> `ō`) and inside words (e.g. `T-o` -> `Tō`).
 */
export function convertMacronsInText(text: string, prefix: string = DEFAULT_SETTINGS.prefix): string {
	if (!isValidPrefix(prefix) || text.length < prefix.length + 1) {
		return text;
	}

	const prefixLen = prefix.length;
	let result = '';
	let lastCopied = 0;
	let i = 0;

	while (i <= text.length - (prefixLen + 1)) {
		if (text.startsWith(prefix, i)) {
			const vowel = text.charAt(i + prefixLen);
			const macron = MACRON_MAP.get(vowel);
			if (macron !== undefined) {
				if (i > lastCopied) {
					result += text.slice(lastCopied, i);
				}
				result += macron;
				i += prefixLen + 1;
				lastCopied = i;
				continue;
			}
		}
		i += 1;
	}

	if (lastCopied === 0) {
		return text;
	}

	if (lastCopied < text.length) {
		result += text.slice(lastCopied);
	}
	return result;
}

/**
 * Inspect the characters immediately before `cursor` on `lineText` and return
 * a replacement change if they form `<prefix><vowel>`, or `null` otherwise.
 */
export function findMacronChangeAtCursor(
	lineText: string,
	cursor: TextPosition,
	prefix: string = DEFAULT_SETTINGS.prefix,
): TextChange | null {
	if (!isValidPrefix(prefix)) {
		return null;
	}

	const seqLen = prefix.length + 1;
	if (cursor.line < 0 || cursor.ch < seqLen || cursor.ch > lineText.length) {
		return null;
	}

	const startCh = cursor.ch - seqLen;
	const slice = lineText.slice(startCh, cursor.ch);
	if (!slice.startsWith(prefix)) {
		return null;
	}

	const vowel = slice.charAt(prefix.length);
	const macron = MACRON_MAP.get(vowel);
	if (macron === undefined) {
		return null;
	}

	return {
		from: { line: cursor.line, ch: startCh },
		to: { line: cursor.line, ch: cursor.ch },
		text: macron,
	};
}

/**
 * Compute sorted, non-overlapping macron replacement changes for all active
 * cursors and selections in an editor.
 */
export function planMacronChanges(
	editor: Pick<TextEditorLike, 'listSelections' | 'getLine' | 'lineCount' | 'getRange'>,
	prefix: string = DEFAULT_SETTINGS.prefix,
): TextChange[] {
	if (!isValidPrefix(prefix)) {
		return [];
	}

	const totalLines = editor.lineCount();
	const rawChanges: TextChange[] = [];

	for (const selection of editor.listSelections()) {
		const { from, to, isEmpty } = normalizeSelection(selection);
		if (isEmpty) {
			if (from.line < 0 || from.line >= totalLines) {
				continue;
			}
			const lineText = editor.getLine(from.line);
			const change = findMacronChangeAtCursor(lineText, from, prefix);
			if (change !== null) {
				rawChanges.push(change);
			}
			continue;
		}

		const selectedText = editor.getRange(from, to);
		const convertedText = convertMacronsInText(selectedText, prefix);
		if (convertedText !== selectedText) {
			rawChanges.push({ from, to, text: convertedText });
		}
	}

	if (rawChanges.length <= 1) {
		return rawChanges;
	}

	rawChanges.sort((a, b) => {
		const fromCmp = comparePositions(a.from, b.from);
		return fromCmp !== 0 ? fromCmp : comparePositions(a.to, b.to);
	});

	const nonOverlapping: TextChange[] = [];
	for (const change of rawChanges) {
		const previous = nonOverlapping[nonOverlapping.length - 1];
		if (previous !== undefined && comparePositions(change.from, previous.to) < 0) {
			continue;
		}
		nonOverlapping.push(change);
	}

	return nonOverlapping;
}

/**
 * Apply all planned macron conversions to the editor in a single atomic transaction.
 * Returns `true` if at least one replacement was performed.
 */
export function convertMacronsInEditor(
	editor: TextEditorLike,
	prefix: string = DEFAULT_SETTINGS.prefix,
): boolean {
	const changes = planMacronChanges(editor, prefix);
	if (changes.length === 0) {
		return false;
	}
	editor.transaction({ changes }, 'hepburn-macrons');
	return true;
}

/**
 * Format lowercase and uppercase mapping previews for the settings tab.
 */
export function formatMappingPreview(prefix: string): { lowercase: string; uppercase: string } {
	const safePrefix = isValidPrefix(prefix) ? prefix : DEFAULT_SETTINGS.prefix;
	const lower = MACRON_VOWELS
		.filter((vowel) => vowel === vowel.toLowerCase())
		.map((vowel) => `${safePrefix}${vowel} → ${MACRON_MAP.get(vowel) ?? vowel}`)
		.join(', ');
	const upper = MACRON_VOWELS
		.filter((vowel) => vowel === vowel.toUpperCase())
		.map((vowel) => `${safePrefix}${vowel} → ${MACRON_MAP.get(vowel) ?? vowel}`)
		.join(', ');

	return { lowercase: lower, uppercase: upper };
}
