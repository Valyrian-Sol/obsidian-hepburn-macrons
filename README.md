# Hepburn Macrons
> **🤖 Note (AI Project):** This project was conceived and created with the help of artificial intelligence (AI-assisted development).


An Obsidian plugin to insert Hepburn romanization macrons (`ā, ē, ī, ō, ū` / `Ā, Ē, Ī, Ō, Ū`) quickly while typing, using `Ctrl+Space` (`Strg+Leerzeichen`).

## Features

- **Cursor conversion**: Place the cursor right after a shortcut like `-o` and press `Ctrl+Space` to convert it to `ō`.
- **In-word conversion**: Works seamlessly inside words without spaces, e.g. `T-o` → `Tō`, `Tōky-o` → `Tōkyō`, or mid-word `T-o|kyo` → `Tō|kyo`.
- **Selection conversion**: Select a whole word or paragraph (e.g. `T-oky-o` or `-Osaka`) and press `Ctrl+Space` to convert every shortcut inside the selection at once.
- **Multi-cursor & Undo support**: Dispatches a single atomic editor transaction, so multi-cursor edits and `Ctrl+Z` undo work cleanly.
- **Configurable prefix**: Customize the trigger prefix (default `-`) in the plugin settings.
- **Desktop & mobile compatible**: Pure TypeScript with zero Node.js/Electron dependencies.

## Mappings

| Input | Output | Input | Output |
| :--- | :--- | :--- | :--- |
| `-a` | `ā` | `-A` | `Ā` |
| `-e` | `ē` | `-E` | `Ē` |
| `-i` | `ī` | `-I` | `Ī` |
| `-o` | `ō` | `-O` | `Ō` |
| `-u` | `ū` | `-U` | `Ū` |

## Hotkey

- Default shortcut: **`Ctrl+Space`** (`Strg+Leerzeichen`).
- You can customize or reassign this shortcut at any time in **Settings → Hotkeys** under **Hepburn Macrons: Convert macron at cursor or selection**.
- *Note*: On some systems or input method editors (IMEs), `Ctrl+Space` may be intercepted at the OS level (for example, to switch keyboard layouts). If `Ctrl+Space` does not reach Obsidian, either adjust your OS/IME shortcut or assign an alternative hotkey in Obsidian's Hotkeys settings.

## Settings

Open **Settings → Hepburn Macrons** to:

- Change the **Trigger prefix** (1–2 non-whitespace, non-ASCII-letter characters, e.g. `-`, `^`, `--`).
- Preview all active lowercase and uppercase mappings.
- Reset to the default `-` prefix.

## Installation

### Manual Installation

1. Build the plugin (`npm install && npm run build`) or download `main.js` and `manifest.json` from a release.
2. Copy `main.js` and `manifest.json` into `<YourVault>/.obsidian/plugins/hepburn-macrons/`.
3. Restart Obsidian (or reload plugins) and enable **Hepburn Macrons** in **Settings → Community plugins**.

### Development

```bash
npm install
npm run lint
npm test
npm run build
```

## Security & Privacy

- Runs 100% locally and offline inside Obsidian.
- Zero runtime dependencies (`dependencies` is empty; only build/lint tooling is in `devDependencies`).
- Zero network requests, telemetry, or external API calls.
- Persists only the configured trigger prefix locally via Obsidian's `loadData`/`saveData` API with strict input sanitization.
- Uses linear-time `O(n)` string scanning instead of dynamic regular expressions (no ReDoS surface) and never injects HTML into the DOM.

## License

[MIT](LICENSE)
