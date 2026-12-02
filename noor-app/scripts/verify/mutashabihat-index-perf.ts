import { getGroups, groupType, groupsByType, TYPE_LABELS } from '../../services/mutashabihatIndex';
import { MutashabihType } from '../../services/mutashabihatDiff';

const t0 = Date.now();
const groups = getGroups();
const buildMs = Date.now() - t0;
console.log(`مجموعات: ${groups.length} (بناء ${buildMs}ms)`);
console.log(`أكبر ٥ مجموعات:`);
for (const g of groups.slice(0, 5)) console.log(`  ${g.refs.length} مواضع: ${g.refs.map((r) => r.surahId + ':' + r.ayahNumber).join(', ')}`);

const t1 = Date.now();
const types: MutashabihType[] = ['identical', 'addition', 'reorder', 'substitution', 'ending', 'similar'];
const counts = types.map((t) => [TYPE_LABELS[t], groupsByType(t).length] as const);
console.log(`تصنيف كل المجموعات: ${Date.now() - t1}ms`);
for (const [label, n] of counts) console.log(`  ${label}: ${n}`);
