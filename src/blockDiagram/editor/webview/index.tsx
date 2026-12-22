/**
 * Block diagram editor webview.
 *
 * The editor itself is shared with the Easy Spin web app and lives in
 * @audiofab-io/easy-spin-ui/diagram-editor. This file is only the adapter:
 * it turns the extension host's postMessage protocol
 * (BlockDiagramEditorProvider) into the editor's props and host interface.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
    BlockDiagramEditor,
    ProbeRecorder,
    type BlockMenuItem,
    type DiagramPanelWidths,
    type DiagramEditorHost,
    type DiagramProbe,
} from '@audiofab-io/easy-spin-ui/diagram-editor';
import type { Block, BlockGraph, BlockMetadata } from '@audiofab-io/fv1-core/blockDiagram';

declare const acquireVsCodeApi: () => { postMessage(message: unknown): void };
const vscode = acquireVsCodeApi();

// ── Request/response over postMessage ────────────────────────────────────

let nextRequestId = 1;
const pending = new Map<string, { resolve: (msg: any) => void; reject: (err: Error) => void }>();

/** Post a request and resolve with the extension's response carrying the same requestId. */
function request<T>(message: Record<string, unknown>, pick: (response: any) => T): Promise<T> {
    const requestId = `r${nextRequestId++}`;
    return new Promise<T>((resolve, reject) => {
        pending.set(requestId, {
            resolve: (msg) => {
                if (msg.error) reject(new Error(msg.error));
                else resolve(pick(msg));
            },
            reject,
        });
        vscode.postMessage({ ...message, requestId });
    });
}

window.addEventListener('message', (event: MessageEvent) => {
    const msg = event.data;
    if (msg && typeof msg.requestId === 'string') {
        const entry = pending.get(msg.requestId);
        if (entry) {
            pending.delete(msg.requestId);
            entry.resolve(msg);
        }
    }
});

const host: DiagramEditorHost = {
    toDisplayValue: (blockType, parameterId, codeValue) =>
        request({ type: 'convertToDisplay', blockType, parameterId, codeValue }, r => r.displayValue as number),
    toCodeValue: (blockType, parameterId, displayValue) =>
        request({ type: 'convertToCode', blockType, parameterId, displayValue }, r => r.codeValue as number),
    getCustomLabel: (block: Block, connectedInputs: string[]) =>
        request({
            type: 'getCustomLabel',
            blockId: block.id,
            blockType: block.type,
            parameters: block.parameters,
            connectedInputs,
        }, r => (r.label ?? null) as string | null),
    showError: (message) => vscode.postMessage({ type: 'error', message }),
};

// ── App ──────────────────────────────────────────────────────────────────

const App: React.FC = () => {
    const [graph, setGraph] = useState<BlockGraph | null>(null);
    const [metadata, setMetadata] = useState<BlockMetadata[]>([]);
    const [paletteExpanded, setPaletteExpanded] = useState<string[] | undefined>(undefined);
    const [panelWidths, setPanelWidths] = useState<Partial<DiagramPanelWidths> | undefined>(undefined);
    // Wire probes. The Pedal Simulator (another webview) records them; the
    // extension host relays its batches here, into this recorder.
    const [probes, setProbes] = useState<DiagramProbe[]>([]);
    const probeFeed = useMemo(() => new ProbeRecorder(), []);

    useEffect(() => {
        const onMessage = (event: MessageEvent) => {
            const msg = event.data;
            switch (msg?.type) {
                case 'init':
                    // Every edit we send comes back as an 'init' once the document
                    // updates (with customBlocks embedded). Always adopt it: skipping
                    // "our own" echoes goes wrong when several edits are in flight.
                    setGraph(msg.graph);
                    break;
                case 'blockMetadata':
                    setMetadata(msg.metadata);
                    break;
                case 'probeConfig':
                    // Which outputs the running program records: none unless
                    // the simulator is playing this document.
                    probeFeed.configure(msg.keys ?? []);
                    break;
                case 'probeData':
                    probeFeed.ingest(msg.keys, msg.buckets, msg.probes, msg.data);
                    break;
                case 'paletteState':
                    setPaletteExpanded(msg.expandedCategories ?? []);
                    if (msg.panelWidths) setPanelWidths(msg.panelWidths);
                    break;
            }
        };
        window.addEventListener('message', onMessage);
        vscode.postMessage({ type: 'ready' });
        return () => window.removeEventListener('message', onMessage);
    }, [probeFeed]);

    // Tell the extension which outputs are probed. Only the set matters (it
    // decides what the simulator compiles), not where the cards sit.
    const probeTargets = useMemo(
        () => probes.map(p => ({ blockId: p.blockId, portId: p.portId })),
        [probes],
    );
    const probeKey = probeTargets.map(t => `${t.blockId}:${t.portId}`).join('|');
    useEffect(() => {
        vscode.postMessage({ type: 'setProbes', probes: probeTargets });
        // probeKey stands in for probeTargets.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [probeKey]);

    const onChange = useCallback((next: BlockGraph, info: { interacting: boolean }) => {
        vscode.postMessage({
            type: 'update',
            graph: next,
            isDragging: false,
            isCreatingConnection: info.interacting,
        });
    }, []);

    const onInteractionEnd = useCallback(() => vscode.postMessage({ type: 'dragEnd' }), []);

    const onPaletteExpandedChange = useCallback((expanded: string[]) => {
        vscode.postMessage({ type: 'savePaletteState', expandedCategories: expanded });
    }, []);

    const onPanelWidthsChange = useCallback((widths: DiagramPanelWidths) => {
        vscode.postMessage({ type: 'savePanelWidths', panelWidths: widths });
    }, []);

    const blockMenuItems = useCallback((block: Block): BlockMenuItem[] => [{
        label: '📋 Copy Original ATL',
        onClick: () => vscode.postMessage({ type: 'copyBlockATL', blockType: block.type }),
    }], []);

    const toolbar = useMemo(() => (
        <button
            className="view-button"
            onClick={() => vscode.postMessage({ type: 'showAssembly' })}
            title="Open generated assembly code in side-by-side editor"
        >
            📝 View Assembly
        </button>
    ), []);

    if (!graph) return <div className="loading">Loading editor...</div>;

    return (
        <BlockDiagramEditor
            graph={graph}
            metadata={metadata}
            host={host}
            onChange={onChange}
            onInteractionEnd={onInteractionEnd}
            toolbar={toolbar}
            blockMenuItems={blockMenuItems}
            paletteExpanded={paletteExpanded}
            onPaletteExpandedChange={onPaletteExpandedChange}
            panelWidths={panelWidths}
            onPanelWidthsChange={onPanelWidthsChange}
            probes={probes}
            onProbesChange={setProbes}
            probeFeed={probeFeed}
        />
    );
};

function initializeApp() {
    const container = document.getElementById('root');
    if (!container) {
        console.error('[Webview] Root container not found!');
        return;
    }
    createRoot(container).render(<App />);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeApp);
} else {
    initializeApp();
}
