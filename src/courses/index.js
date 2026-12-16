// All course specs in this folder, bundled into the page (they are tiny). See registry.js.
import { buildRegistry } from './registry.js';

const mods = import.meta.glob('./*.json', { eager: true, import: 'default' });
export const REG = buildRegistry(Object.values(mods));
