// The railbird theme. `astryx experimental theme editor` wrote this file once and never changes it again.
// The checked settings live in railbird.settings.json and the generated railbird.settings.ts;
// change them with `astryx experimental theme editor set railbird ...`. Add your own changes below: they win over the settings.
import {defineTheme} from '@astryxdesign/core/theme';
import {railbirdSettings} from './railbird.settings';

export const railbirdTheme = defineTheme({
  extends: railbirdSettings,
  name: 'railbird',
});
