import * as vscode from 'vscode';
import type { SpnBankSlot, SpnBankSlotSource } from '@audiofab-io/fv1-core/spnbank';

/**
 * Virtual files for bank slots whose program is not a file on disk (v3):
 *
 *   - `source`  — the program is embedded in the .spnbank. Readable and
 *                 writable: editing it (in the block diagram editor, or as
 *                 text) writes straight back into the bank.
 *   - `library` — the program is an easy-spin-effects library effect, by id.
 *                 Read-only; fetched from the effects repository.
 *
 * The pedal simulator is built around URIs (what it tracks, what it compiles,
 * what it opens), so giving these slots a URI lets every existing path —
 * simulate, open in the diagram editor, compile, program, export — work on
 * them unchanged.
 *
 * URI shape: fv1-slot:/<bankToken>/slot-<n>/<name>.<ext>
 * The token identifies one loaded bank; it changes when a different bank is
 * loaded, so an editor left open on a slot of the previous bank can never
 * write into the new one.
 */
export const BANK_SLOT_SCHEME = 'fv1-slot';

export interface BankSlotHost {
    /** The token of the bank currently loaded, if any. */
    currentToken(): string | undefined;
    /** The slot (1-based number) of the current bank. */
    getSlot(slotNumber: number): SpnBankSlot | undefined;
    /** Program text of a library effect. */
    fetchLibrary(id: string): Promise<{ text: string; format: SpnBankSlotSource['format'] }>;
    /** A slot's embedded source was edited (and saved) in an editor. */
    onSourceWritten(slotNumber: number): void;
}

const EXT: Record<SpnBankSlotSource['format'], string> = { spndiagram: 'spndiagram', spn: 'spn', hex: 'hex' };

/** A filename-safe stem. */
function stem(text: string): string {
    const s = text.trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ');
    return s.slice(0, 60) || 'program';
}

/** Text form of an embedded source. */
export function sourceText(source: SpnBankSlotSource): string {
    return source.format === 'spndiagram'
        ? JSON.stringify(source.content, null, 2)
        : source.content;
}

export class BankSlotFileSystem implements vscode.FileSystemProvider {
    private readonly emitter = new vscode.EventEmitter<vscode.FileChangeEvent[]>();
    readonly onDidChangeFile = this.emitter.event;
    /** Bumped per slot on every write, so stat() reports a changing mtime. */
    private readonly mtimes = new Map<string, number>();
    /** Library text cache, by id (a library effect doesn't change under us mid-session). */
    private readonly libraryCache = new Map<string, Promise<{ text: string; format: SpnBankSlotSource['format'] }>>();

    constructor(private readonly host: BankSlotHost) { }

    static register(context: vscode.ExtensionContext, host: BankSlotHost): BankSlotFileSystem {
        const fs = new BankSlotFileSystem(host);
        context.subscriptions.push(
            vscode.workspace.registerFileSystemProvider(BANK_SLOT_SCHEME, fs, { isCaseSensitive: true }),
        );
        return fs;
    }

    /** The virtual URI for a slot that has an embedded or library program. */
    uriFor(token: string, slot: SpnBankSlot): vscode.Uri | undefined {
        let name: string;
        let ext: string;
        if (slot.source) {
            const meta = slot.source.format === 'spndiagram'
                ? (slot.source.content as { metadata?: { name?: unknown } }).metadata
                : undefined;
            name = slot.name || (typeof meta?.name === 'string' ? meta.name : '') || `slot-${slot.slot}`;
            ext = EXT[slot.source.format];
        } else if (slot.library) {
            name = slot.name || slot.library;
            // The library's format isn't known until fetched; every published
            // effect is a diagram, and the fetch reports if one isn't.
            ext = 'spndiagram';
        } else {
            return undefined;
        }
        return vscode.Uri.from({
            scheme: BANK_SLOT_SCHEME,
            path: `/${token}/slot-${slot.slot}/${stem(name)}.${ext}`,
        });
    }

    /** Tell open editors that a slot's content changed underneath them (bank reloaded). */
    notifyChanged(uris: vscode.Uri[]): void {
        if (uris.length === 0) return;
        this.emitter.fire(uris.map(uri => ({ type: vscode.FileChangeType.Changed, uri })));
    }

    private resolve(uri: vscode.Uri): { slot: SpnBankSlot; key: string } {
        const m = /^\/([^/]+)\/slot-(\d+)\/[^/]+$/.exec(uri.path);
        if (!m) throw vscode.FileSystemError.FileNotFound(uri);
        const [, token, n] = m;
        if (token !== this.host.currentToken()) {
            // The bank this editor belonged to is no longer loaded.
            throw vscode.FileSystemError.Unavailable(
                'This slot belongs to a bank that is no longer open in the Pedal Simulator.');
        }
        const slot = this.host.getSlot(Number(n));
        if (!slot || (!slot.source && !slot.library)) throw vscode.FileSystemError.FileNotFound(uri);
        return { slot, key: `${token}/${n}` };
    }

    private library(id: string) {
        let p = this.libraryCache.get(id);
        if (!p) {
            p = this.host.fetchLibrary(id);
            p.catch(() => this.libraryCache.delete(id));   // retry after a failure
            this.libraryCache.set(id, p);
        }
        return p;
    }

    // ── FileSystemProvider ──────────────────────────────────────────────

    watch(): vscode.Disposable {
        return new vscode.Disposable(() => { });
    }

    async stat(uri: vscode.Uri): Promise<vscode.FileStat> {
        const { slot, key } = this.resolve(uri);
        const mtime = this.mtimes.get(key) ?? 0;
        if (slot.source) {
            return {
                type: vscode.FileType.File,
                ctime: 0,
                mtime,
                size: Buffer.byteLength(sourceText(slot.source)),
            };
        }
        return {
            type: vscode.FileType.File,
            ctime: 0,
            mtime,
            size: 0,
            permissions: vscode.FilePermission.Readonly,
        };
    }

    async readFile(uri: vscode.Uri): Promise<Uint8Array> {
        const { slot } = this.resolve(uri);
        if (slot.source) return Buffer.from(sourceText(slot.source), 'utf8');
        const lib = await this.library(slot.library!);
        return Buffer.from(lib.text, 'utf8');
    }

    async writeFile(uri: vscode.Uri, content: Uint8Array): Promise<void> {
        const { slot, key } = this.resolve(uri);
        if (!slot.source) {
            throw vscode.FileSystemError.NoPermissions(
                'Library effects are read-only. Use "FV-1: Extract Bank Slots to Files" to get an editable copy.');
        }
        const text = Buffer.from(content).toString('utf8');
        if (slot.source.format === 'spndiagram') {
            let parsed: unknown;
            try {
                parsed = JSON.parse(text);
            } catch (err) {
                throw vscode.FileSystemError.NoPermissions(
                    `Not saved: the diagram is not valid JSON (${err instanceof Error ? err.message : err}).`);
            }
            slot.source = { format: 'spndiagram', content: parsed as Record<string, unknown> };
        } else {
            slot.source = { format: slot.source.format, content: text };
        }
        this.mtimes.set(key, Date.now());
        this.emitter.fire([{ type: vscode.FileChangeType.Changed, uri }]);
        this.host.onSourceWritten(slot.slot);
    }

    readDirectory(): [string, vscode.FileType][] {
        return [];
    }
    createDirectory(): void {
        throw vscode.FileSystemError.NoPermissions('Bank slots cannot hold folders.');
    }
    delete(): void {
        throw vscode.FileSystemError.NoPermissions('Unassign the slot in the Pedal Simulator instead.');
    }
    rename(): void {
        throw vscode.FileSystemError.NoPermissions('Bank slot files cannot be renamed.');
    }
}
