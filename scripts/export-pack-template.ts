// Regenerates docs/templates/pack-template.json (every generic zone + an example build) and
// docs/templates/pack-example.json (the small example). Run after changing genericRoute.json:
//   node scripts/export-pack-template.ts
import {readFileSync, writeFileSync} from 'node:fs';
import {examplePack, fullTemplate} from '../shared/guide/pack.ts';

const route = JSON.parse(readFileSync(new URL('../shared/guideData/genericRoute.json', import.meta.url), 'utf8'));
writeFileSync(new URL('../docs/templates/pack-template.json', import.meta.url), JSON.stringify(fullTemplate(route), null, 2) + '\n');
writeFileSync(new URL('../docs/templates/pack-example.json', import.meta.url), JSON.stringify(examplePack(route.patch), null, 2) + '\n');
console.log('docs/templates/pack-template.json, pack-example.json written');
