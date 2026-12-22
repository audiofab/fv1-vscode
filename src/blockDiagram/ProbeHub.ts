/**
 * ProbeHub: wire probes between the block-diagram editor and the Pedal
 * Simulator, which live in two different webviews.
 *
 *   diagram webview --setProbes--> provider --setTargets--> hub
 *   hub --onTargetsChange--> PedalSimulatorView recompiles a probed build
 *   PedalSimulatorView --setPlaying(uri, keys)--> hub --onPlaying--> provider
 *   simulator webview --probeData--> PedalSimulatorView --publishData--> hub
 *   hub --onData--> provider --> the diagram webview of THAT document only
 *
 * Probe keys (`blockId:portId`) are only unique within one diagram, so data
 * is always routed by the document URI the simulator is playing.
 */
import * as vscode from 'vscode';
import type { WireProbe } from '@audiofab-io/fv1-core/blockDiagram';

/** One batch of recorded buckets, as the simulator webview relays it. */
export interface ProbeDataMessage {
    keys: string[];
    buckets: number;
    probes: number;
    data: number[];
}

export class ProbeHub implements vscode.Disposable {
    private readonly targets = new Map<string, WireProbe[]>();
    private playing: { uri: string; keys: string[] } | null = null;

    private readonly targetsEmitter = new vscode.EventEmitter<vscode.Uri>();
    private readonly playingEmitter = new vscode.EventEmitter<{ uri: string; keys: string[] } | null>();
    private readonly dataEmitter = new vscode.EventEmitter<{ uri: string; message: ProbeDataMessage }>();

    /** A document's probed outputs changed. */
    readonly onTargetsChange = this.targetsEmitter.event;
    /** The simulator started playing a document (with these probe keys), or stopped tracking one. */
    readonly onPlaying = this.playingEmitter.event;
    /** A batch of probe data arrived for a document. */
    readonly onData = this.dataEmitter.event;

    /** The outputs probed in a document's diagram editor (empty when none). */
    getTargets(uri: vscode.Uri): WireProbe[] {
        return this.targets.get(uri.toString()) ?? [];
    }

    setTargets(uri: vscode.Uri, targets: WireProbe[]): void {
        const key = uri.toString();
        const before = probeKey(this.targets.get(key) ?? []);
        if (targets.length) this.targets.set(key, targets);
        else this.targets.delete(key);
        if (probeKey(targets) !== before) this.targetsEmitter.fire(uri);
    }

    /** What the simulator is playing now, and which probe keys that program records. */
    getPlaying(): { uri: string; keys: string[] } | null {
        return this.playing;
    }

    setPlaying(uri: vscode.Uri | undefined, keys: string[]): void {
        const next = uri ? { uri: uri.toString(), keys } : null;
        // Order matters: the keys name the worklet's columns.
        if (next?.uri === this.playing?.uri && (next?.keys ?? []).join('|') === (this.playing?.keys ?? []).join('|')) return;
        this.playing = next;
        this.playingEmitter.fire(next);
    }

    /**
     * Data from the simulator, for whatever document it is playing. A batch
     * recorded for the previous program (still in flight when the simulator
     * switched) has different keys and is dropped, so it can never be filed
     * under another diagram's outputs.
     */
    publishData(message: ProbeDataMessage): void {
        if (!this.playing || message.keys.join('|') !== this.playing.keys.join('|')) return;
        this.dataEmitter.fire({ uri: this.playing.uri, message });
    }

    dispose(): void {
        this.targetsEmitter.dispose();
        this.playingEmitter.dispose();
        this.dataEmitter.dispose();
    }
}

function probeKey(list: ReadonlyArray<WireProbe | string>): string {
    return list.map(p => (typeof p === 'string' ? p : `${p.blockId}:${p.portId}`)).sort().join('|');
}
