import { App, PluginSettingTab, Setting, TextComponent } from 'obsidian';
import {
	DEFAULT_SETTINGS,
	formatMappingPreview,
	isValidPrefix,
} from './macron';
import type HepburnMacronsPlugin from './main';

/** Settings tab for configuring the Hepburn Macrons trigger prefix. */
export class HepburnMacronsSettingTab extends PluginSettingTab {
	private readonly plugin: HepburnMacronsPlugin;

	constructor(app: App, plugin: HepburnMacronsPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		let prefixInput: TextComponent | null = null;
		let previewSetting: Setting | null = null;

		const refreshPreview = (candidate: string, invalid: boolean): void => {
			if (previewSetting === null) {
				return;
			}
			const { lowercase, uppercase } = formatMappingPreview(this.plugin.settings.prefix);
			if (invalid) {
				const reason = candidate.length === 0
					? 'Prefix cannot be empty.'
					: 'Prefix must be 1–2 non-whitespace characters without ASCII letters.';
				previewSetting.setDesc(`${reason} Keeping "${this.plugin.settings.prefix}": ${lowercase} | ${uppercase}`);
				return;
			}
			previewSetting.setDesc(`Lowercase: ${lowercase} | Uppercase: ${uppercase}`);
		};

		new Setting(containerEl)
			.setName('Trigger prefix')
			.setDesc('One or two characters placed directly before a vowel (a, e, i, o, u), for example -o → ō.')
			.addText((text) => {
				prefixInput = text;
				text
					.setPlaceholder(DEFAULT_SETTINGS.prefix)
					.setValue(this.plugin.settings.prefix)
					.onChange(async (value) => {
						if (!isValidPrefix(value)) {
							refreshPreview(value, true);
							return;
						}
						this.plugin.settings.prefix = value;
						await this.plugin.saveSettings();
						refreshPreview(value, false);
					});
			})
			.addExtraButton((button) => {
				button
					.setIcon('reset')
					.setTooltip('Reset to default prefix')
					.onClick(async () => {
						this.plugin.settings.prefix = DEFAULT_SETTINGS.prefix;
						await this.plugin.saveSettings();
						if (prefixInput !== null) {
							prefixInput.setValue(DEFAULT_SETTINGS.prefix);
						}
						refreshPreview(DEFAULT_SETTINGS.prefix, false);
					});
			});

		previewSetting = new Setting(containerEl)
			.setName('Active mappings');
		refreshPreview(this.plugin.settings.prefix, false);

		new Setting(containerEl)
			.setName('Hotkey')
			.setDesc('Default shortcut is Ctrl+Space. You can customize or remove it in Settings → Hotkeys.');
	}
}
