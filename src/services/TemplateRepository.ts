import * as vscode from 'vscode';

/**
 * Where "New block diagram from template" gets its templates.
 *
 * ONE SOURCE: the public easy-spin-effects repository, fetched over HTTPS the
 * same way easy-spin-web does (see its EffectsRepository). Publishing a template
 * is committing a `.spndiagram` and regenerating `effects/index.json` -- no
 * extension release needed.
 *
 * There are deliberately no bundled fallbacks, so the picker shows exactly what
 * the repository publishes and nothing else. Offline, the user still gets the
 * blank diagram.
 *
 * WHY `formats` AND NOT `format`. An effect ported to a block diagram keeps its
 * original `.spn` beside the new `.spndiagram`, sharing a basename. The index's
 * `format` field is the PRIMARY source and resolves first-match-wins in the
 * order spn, hex, spndiagram -- so for a ported effect it always says "spn" and
 * the diagram is invisible. `formats` lists every source present, which is what
 * we filter on. Older indexes predate that field, so fall back to `format`.
 */

/** Source formats an effect can be published in. */
type SourceFormat = 'spn' | 'hex' | 'spndiagram';

interface IndexEntry {
    id: string;
    name: string;
    description?: string;
    category?: string;
    author?: string;
    tags?: string[];
    directoryPath: string;
    file: string;
    format: SourceFormat;
    /** Every format present. Absent on indexes generated before this existed. */
    formats?: SourceFormat[];
}

/**
 * A bank published in the effects library: up to eight library effects, by id,
 * with the bank's own slot and pot names. `slots` are shaped like v3 .spnbank
 * library slots, so they drop straight into a bank.
 */
export interface LibraryBank {
    id: string;
    name: string;
    description: string;
    sourceUrl?: string;
    slots: {
        slot: number;
        library: string;
        name?: string;
        controls?: { pot: number; name: string; description?: string; unit?: string }[];
    }[];
}

interface EffectIndex {
    version?: string;
    categories?: string[];
    effects: IndexEntry[];
    /** Absent on indexes generated before banks were published. */
    banks?: LibraryBank[];
}

export interface DiagramTemplate {
    id: string;
    name: string;
    description: string;
    category: string;
    author?: string;
    /** Absolute https URL of the `.spndiagram`. */
    location: string;
}

/** Thrown when the remote index could not be reached or parsed. */
export class TemplateFetchError extends Error {
    constructor(message: string, readonly cause?: unknown) {
        super(message);
        this.name = 'TemplateFetchError';
    }
}

const DEFAULT_BASE = 'https://raw.githubusercontent.com/audiofab/easy-spin-effects/main';

/** How long a successful index fetch is reused before going back to the network. */
const CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * How long any one request may take. Without a limit, a stalled connection
 * (a proxy, a half-open socket) leaves the caller's progress spinner turning
 * forever, which looks exactly like a hung command.
 */
const FETCH_TIMEOUT_MS = 20 * 1000;

function fetchWithTimeout(url: string): Promise<Response> {
    return fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
}

export class TemplateRepository {
    private cache: { at: number; templates: DiagramTemplate[] } | undefined;

    constructor() { }

    /** Base URL of the effects repository, overridable so a team can host its own. */
    private get baseUrl(): string {
        const configured = vscode.workspace
            .getConfiguration('fv1')
            .get<string>('effectsRepositoryUrl');
        const base = (configured && configured.trim()) || DEFAULT_BASE;
        return base.replace(/\/+$/, '');
    }

    /**
     * Every template on offer.
     *
     * Never throws: a missing network is a normal condition for an editor, and
     * the caller still has the blank diagram to offer. `remoteError` reports what
     * went wrong so it can be mentioned without blocking.
     */
    public async list(options: { refresh?: boolean } = {}): Promise<{
        templates: DiagramTemplate[];
        remoteError?: string;
    }> {
        if (!options.refresh && this.cache && Date.now() - this.cache.at < CACHE_TTL_MS) {
            return { templates: this.cache.templates };
        }

        let templates: DiagramTemplate[] = [];
        let remoteError: string | undefined;
        try {
            templates = await this.listRemote();
        } catch (err) {
            remoteError = err instanceof Error ? err.message : String(err);
        }

        // Only cache a clean result; a failed fetch should be retried promptly.
        if (!remoteError) {
            this.cache = { at: Date.now(), templates };
        }
        return { templates, remoteError };
    }

    /** The remote effect index. */
    private async fetchIndex(): Promise<EffectIndex> {
        const indexUrl = `${this.baseUrl}/effects/index.json`;

        let index: EffectIndex;
        try {
            const response = await fetchWithTimeout(indexUrl);
            if (!response.ok) {
                throw new TemplateFetchError(`${indexUrl} returned ${response.status}`);
            }
            index = (await response.json()) as EffectIndex;
        } catch (err) {
            if (err instanceof TemplateFetchError) throw err;
            throw new TemplateFetchError(
                `Could not reach the effects repository at ${indexUrl}`, err);
        }

        if (!index || !Array.isArray(index.effects)) {
            throw new TemplateFetchError(`${indexUrl} is not a valid effect index`);
        }
        return index;
    }

    /** Effects in the remote index that publish a `.spndiagram` source. */
    private async listRemote(): Promise<DiagramTemplate[]> {
        const base = this.baseUrl;
        const index = await this.fetchIndex();
        return index.effects
            .filter(e => (e.formats ?? [e.format]).includes('spndiagram'))
            .map(e => ({
                id: `remote:${e.id ?? `${e.directoryPath}/${e.file}`}`,
                name: e.name || e.file,
                description: e.description ?? '',
                category: e.category || 'Effects',
                author: e.author,
                location: `${base}/${e.directoryPath}/${e.file}.spndiagram`,
            }))
            .sort((a, b) =>
                a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    }

    /**
     * The banks the effects library publishes, each slot naming a library
     * effect. Throws `TemplateFetchError` when the index can't be reached.
     */
    public async listBanks(): Promise<LibraryBank[]> {
        const index = await this.fetchIndex();
        return (index.banks ?? []).filter(b => b && Array.isArray(b.slots) && b.slots.length > 0);
    }

    /**
     * A library effect's program, by id — what a v3 bank slot's `library`
     * field refers to. Fetches the effect's primary source (`format`).
     */
    public async fetchLibraryEffect(id: string): Promise<{ text: string; format: SourceFormat; name: string }> {
        const index = await this.fetchIndex();
        const entry = index.effects.find(e => e.id === id);
        if (!entry) {
            throw new TemplateFetchError(`The effects library has no effect with id "${id}".`);
        }
        const url = `${this.baseUrl}/${entry.directoryPath}/${entry.file}.${entry.format}`;
        try {
            const response = await fetchWithTimeout(url);
            if (!response.ok) throw new TemplateFetchError(`${url} returned ${response.status}`);
            return { text: await response.text(), format: entry.format, name: entry.name || entry.file };
        } catch (err) {
            if (err instanceof TemplateFetchError) throw err;
            throw new TemplateFetchError(`Could not download library effect "${id}"`, err);
        }
    }

    /** The template's raw `.spndiagram` text. */
    public async fetchSource(template: DiagramTemplate): Promise<string> {
        try {
            const response = await fetchWithTimeout(template.location);
            if (!response.ok) {
                throw new TemplateFetchError(
                    `${template.location} returned ${response.status}`);
            }
            return await response.text();
        } catch (err) {
            if (err instanceof TemplateFetchError) throw err;
            throw new TemplateFetchError(
                `Could not download "${template.name}"`, err);
        }
    }
}
