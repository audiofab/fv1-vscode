import type { SpnBankSlot } from '@audiofab-io/fv1-core/spnbank';

/**
 * A slot's `controls` with one pot renamed. An empty / null name clears the
 * pot's name; an entry that also carries a description or unit keeps them.
 * Returns undefined when nothing worth keeping is left, so the bank drops the
 * field rather than carrying an empty skeleton.
 */
export function withPotName(
    controls: SpnBankSlot['controls'],
    pot: 0 | 1 | 2,
    name: string | null,
): SpnBankSlot['controls'] {
    const next = [...(controls ?? [])];
    const trimmed = name?.trim() ?? '';
    const at = next.findIndex(c => c.pot === pot);
    if (trimmed) {
        if (at >= 0) next[at] = { ...next[at], name: trimmed };
        else next.push({ pot, name: trimmed });
    } else if (at >= 0) {
        const { description, unit } = next[at];
        if (description || unit) next[at] = { ...next[at], name: '' };
        else next.splice(at, 1);
    }
    next.sort((a, b) => a.pot - b.pot);
    return next.some(c => c.name?.trim() || c.description || c.unit) ? next : undefined;
}
