import { Editor, Plugin } from 'obsidian';
import {
	convertMacronsInEditor,
	DEFAULT_SETTINGS,
	HepburnMacronsSettings,
	sanitizeSettings,
} from './macron';
import { HepburnMacronsSettingTab } from './settings';

/**
 * Obsidian plugin that converts Hepburn romanization macron shortcuts
 * (e.g. `-o` to `ō`, including inside words like `T-o` to `Tō`).
 */
export default class HepburnMacronsPlugin extends Plugin {
	settings: HepburnMacronsSettings = { ...DEFAULT_SETTINGS };

	async onload(): Promise<void> {
		await this.loadSettings();

		this.addCommand({
			id: 'convert-macron',
			name: 'Convert macron at cursor or selection',
			hotkeys: [{ modifiers: ['Ctrl'], key: ' ' }],
			editorCallback: (editor: Editor) => {
				convertMacronsInEditor(editor, this.settings.prefix);
			},
		});

		this.addSettingTab(new HepburnMacronsSettingTab(this.app, this));
	}

	async loadSettings(): Promise<void> {
		const raw: unknown = await this.loadData();
		this.settings = sanitizeSettings(raw);
	}

	async saveSettings(): Promise<void> {
		this.settings = sanitizeSettings(this.settings);
		await this.saveData(this.settings);
	}
}
