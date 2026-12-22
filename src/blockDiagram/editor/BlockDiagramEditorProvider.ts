/**
 * VS Code Custom Editor Provider for .spndiagram files
 */

import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import {
    type BlockGraph,
    type BlockRegistry,
    createEmptyGraph,
    GraphCompiler,
    blockRegistry,
    resolveEmbeddedBlocks,
    embedCustomBlocks,
} from '@audiofab-io/fv1-core/blockDiagram';
import { BlockDiagramDocumentManager } from '../BlockDiagramDocumentManager.js';
import type { ProbeHub } from '../ProbeHub.js';
import { FV1_REG_COUNT, FV1_DELAY_SIZE } from '../../core/hardwareLimits.js';

export class BlockDiagramEditorProvider implements vscode.CustomTextEditorProvider {
    public static readonly viewType = 'fv1.blockDiagramEditor';

    private static readonly webviewScriptUri = 'dist/webview.js';

    // Map from .spndiagram URI to virtual assembly document URI
    private assemblyDocuments = new Map<string, vscode.Uri>();

    constructor(
        private readonly context: vscode.ExtensionContext,
        private readonly documentManager: BlockDiagramDocumentManager,
        private readonly probeHub: ProbeHub,
    ) { }

    /**
     * Register this custom editor provider
     */
    public static register(
        context: vscode.ExtensionContext,
        documentManager: BlockDiagramDocumentManager,
        probeHub: ProbeHub,
    ): vscode.Disposable {
        const provider = new BlockDiagramEditorProvider(context, documentManager, probeHub);
        const providerRegistration = vscode.window.registerCustomEditorProvider(
            BlockDiagramEditorProvider.viewType,
            provider,
            {
                webviewOptions: {
                    retainContextWhenHidden: true,
                },
                supportsMultipleEditorsPerDocument: false,
            }
        );
        return providerRegistration;
    }

    /**
     * Called when a custom editor is opened
     */
    async resolveCustomTextEditor(
        document: vscode.TextDocument,
        webviewPanel: vscode.WebviewPanel,
        _token: vscode.CancellationToken
    ): Promise<void> {
        // Setup webview options
        webviewPanel.webview.options = {
            enableScripts: true,
        };

        // Set the HTML content
        webviewPanel.webview.html = this.getHtmlForWebview(webviewPanel.webview);

        // Debounce timer for compilation - avoids recompiling during drag operations
        let compileTimeout: NodeJS.Timeout | undefined;

        // The registry this document sees: the installed blocks plus any block
        // the diagram embeds (customBlocks) that isn't installed, so a diagram
        // shared without its blocks still renders, edits and compiles. Cached
        // on the embedded map + registry generation; rebuilt when either moves.
        let docRegistryCache: { key: string; registry: BlockRegistry } | undefined;
        let registryGeneration = 0;
        const docRegistry = (): BlockRegistry => {
            const graph = this.getDocumentAsGraph(document);
            const key = `${registryGeneration}:${JSON.stringify(graph.customBlocks ?? {})}`;
            if (docRegistryCache?.key !== key) {
                docRegistryCache = { key, registry: resolveEmbeddedBlocks(graph, blockRegistry).registry };
            }
            return docRegistryCache.registry;
        };
        const postMetadata = () => {
            webviewPanel.webview.postMessage({
                type: 'blockMetadata',
                metadata: docRegistry().getAllMetadata()
            });
        };

        // Load and send the initial document content
        const updateWebview = () => {
            const graph = this.getDocumentAsGraph(document);
            webviewPanel.webview.postMessage({
                type: 'init',
                graph: graph
            });
        };

        // Hook up event handlers
        let lastEmbeddedKey = JSON.stringify(this.getDocumentAsGraph(document).customBlocks ?? {});
        const changeDocumentSubscription = vscode.workspace.onDidChangeTextDocument(e => {
            if (e.document.uri.toString() === document.uri.toString()) {
                // Embedded blocks changed (undo, external edit): the palette may
                // need types that only exist in the file. Send metadata first so
                // the graph never renders against a registry that lacks its blocks.
                const embeddedKey = JSON.stringify(this.getDocumentAsGraph(document).customBlocks ?? {});
                if (embeddedKey !== lastEmbeddedKey) {
                    lastEmbeddedKey = embeddedKey;
                    postMetadata();
                }
                updateWebview();
            }
        });

        // Wire probes. The Pedal Simulator records them; tell this editor which
        // of its outputs the running program records (none unless the simulator
        // is playing THIS document), and pass on the data for this document only.
        const isThisDocument = (uri: string) => uri === document.uri.toString();
        const postProbeConfig = () => {
            const playing = this.probeHub.getPlaying();
            webviewPanel.webview.postMessage({
                type: 'probeConfig',
                keys: playing && isThisDocument(playing.uri) ? playing.keys : [],
            });
        };
        const probeSubscriptions = [
            this.probeHub.onPlaying(() => postProbeConfig()),
            this.probeHub.onData(({ uri, message }) => {
                if (isThisDocument(uri)) webviewPanel.webview.postMessage({ type: 'probeData', ...message });
            }),
        ];

        const registrySubscription = blockRegistry.onDidChangeBlocks(() => {
            registryGeneration++;
            postMetadata();
            updateWebview();
            // Recompile immediately since blocks changed
            this.documentManager.onDocumentChange(document);
        });

        // Handle messages from the webview
        webviewPanel.webview.onDidReceiveMessage(async e => {
            switch (e.type) {
                case 'ready':
                    // Webview is ready. Saved palette state and panel widths go
                    // first: the editor mounts when the graph arrives and reads
                    // its starting panel widths then. Metadata before the graph,
                    // so the first render already knows every block type in it.
                    webviewPanel.webview.postMessage({
                        type: 'paletteState',
                        expandedCategories: this.context.workspaceState.get<string[]>('blockDiagram.expandedCategories', []),
                        panelWidths: this.context.globalState.get('blockDiagram.panelWidths'),
                    });
                    postMetadata();
                    updateWebview();
                    // Compile once on open. Resource usage is reported by the VS Code
                    // status bar (StatusBarService), which is driven by
                    // onCompilationChange — without this the pills stay empty until
                    // the first edit. This also populates diagnostics.
                    this.documentManager.getCompilationResult(document);
                    postProbeConfig();
                    return;
                case 'setProbes':
                    // The outputs probed in this editor ({ blockId, portId }[]).
                    this.probeHub.setTargets(document.uri, Array.isArray(e.probes) ? e.probes : []);
                    return;

                case 'update':
                    // Keep the file self-contained: embed the .atl source of every
                    // non-built-in block it uses, so it opens and compiles on a
                    // machine (or in the web editor) that lacks those blocks.
                    await this.updateTextDocument(document, embedCustomBlocks(e.graph, docRegistry()));

                    // Don't compile immediately during drag or active connection operations
                    const isInteracting = e.isDragging || e.isCreatingConnection;

                    if (isInteracting) {
                        // Clear any pending compilation
                        if (compileTimeout) {
                            clearTimeout(compileTimeout);
                        }
                    } else {
                        // Not interacting - schedule compilation after a short delay
                        if (compileTimeout) {
                            clearTimeout(compileTimeout);
                        }
                        compileTimeout = setTimeout(() => {
                            // Trigger compilation by notifying the document manager
                            this.documentManager.onDocumentChange(document);
                        }, 300); // 300ms debounce
                    }
                    return;

                case 'dragEnd':
                    // When drag ends, trigger immediate compilation
                    if (compileTimeout) {
                        clearTimeout(compileTimeout);
                    }
                    this.documentManager.onDocumentChange(document);
                    return;

                case 'getBlockMetadata':
                    postMetadata();
                    return;

                case 'convertToDisplay':
                    // Convert code value to display value for a parameter
                    const blockDef = docRegistry().getBlock(e.blockType);
                    if (!blockDef) {
                        webviewPanel.webview.postMessage({
                            type: 'convertToDisplayResponse',
                            requestId: e.requestId,
                            error: `Unknown block type '${e.blockType}'`
                        });
                    } else {
                        try {
                            const displayValue = blockDef.getDisplayValue(e.parameterId, e.codeValue);
                            webviewPanel.webview.postMessage({
                                type: 'convertToDisplayResponse',
                                requestId: e.requestId,
                                displayValue
                            });
                        } catch (error) {
                            webviewPanel.webview.postMessage({
                                type: 'convertToDisplayResponse',
                                requestId: e.requestId,
                                error: error instanceof Error ? error.message : 'Unknown error'
                            });
                        }
                    }
                    return;

                case 'convertToCode':
                    // Convert display value to code value for a parameter
                    const blockDefForCode = docRegistry().getBlock(e.blockType);
                    if (!blockDefForCode) {
                        webviewPanel.webview.postMessage({
                            type: 'convertToCodeResponse',
                            requestId: e.requestId,
                            error: `Unknown block type '${e.blockType}'`
                        });
                    } else {
                        try {
                            const codeValue = blockDefForCode.getCodeValue(e.parameterId, e.displayValue);
                            webviewPanel.webview.postMessage({
                                type: 'convertToCodeResponse',
                                requestId: e.requestId,
                                codeValue
                            });
                        } catch (error) {
                            webviewPanel.webview.postMessage({
                                type: 'convertToCodeResponse',
                                requestId: e.requestId,
                                error: error instanceof Error ? error.message : 'Unknown error'
                            });
                        }
                    }
                    return;

                case 'getCustomLabel': {
                    // Get custom label for a block instance. The webview sends
                    // which of the block's inputs are wired, so the label matches
                    // what is on screen even before the document catches up.
                    const blockDefForLabel = docRegistry().getBlock(e.blockType);
                    let label: string | null = null;
                    if (blockDefForLabel && blockDefForLabel.getCustomLabel) {
                        try {
                            const connected: string[] = Array.isArray(e.connectedInputs) ? e.connectedInputs : [];
                            const uiCtx = {
                                getInputRegister: (blockId: string, portId: string) =>
                                    blockId === e.blockId && connected.includes(portId) ? 'connected' : undefined
                            };
                            label = (blockDefForLabel as any).getCustomLabel(e.parameters, uiCtx, e.blockId);
                        } catch (error) {
                            console.error('Error getting custom label:', error);
                        }
                    }
                    webviewPanel.webview.postMessage({
                        type: 'customLabelResponse',
                        requestId: e.requestId,
                        blockId: e.blockId,
                        label
                    });
                    return;
                }

                case 'savePaletteState':
                    // Save the expanded categories to workspace state
                    await this.context.workspaceState.update('blockDiagram.expandedCategories', e.expandedCategories);
                    return;

                case 'savePanelWidths':
                    // A layout preference, so per user rather than per workspace.
                    await this.context.globalState.update('blockDiagram.panelWidths', e.panelWidths);
                    return;

                case 'copyBlockATL':
                    const blockToCopy = docRegistry().getBlock(e.blockType);
                    if (blockToCopy && blockToCopy.getRawTemplate) {
                        const rawTemplate = blockToCopy.getRawTemplate();
                        if (rawTemplate) {
                            await vscode.env.clipboard.writeText(rawTemplate);
                            vscode.window.showInformationMessage(`Copied ATL for '${blockToCopy.name}' to clipboard!`);
                        } else {
                            vscode.window.showErrorMessage(`No ATL explicitly available for block type '${e.blockType}'.`);
                        }
                    } else {
                        vscode.window.showErrorMessage(`Block type '${e.blockType}' does not support copying raw ATL.`);
                    }
                    return;

                case 'showAssembly':
                    // Open assembly code in a side-by-side editor
                    await this.showAssemblyEditor(document);
                    return;

                case 'error':
                    vscode.window.showErrorMessage(e.message);
                    return;
            }
        });

        // Clean up when the editor is closed
        webviewPanel.onDidDispose(() => {
            if (compileTimeout) {
                clearTimeout(compileTimeout);
            }
            changeDocumentSubscription.dispose();
            registrySubscription.dispose();
            probeSubscriptions.forEach(s => s.dispose());
            // Probes belong to the editor: closing it stops recording them.
            this.probeHub.setTargets(document.uri, []);
        });
    }

    /**
     * Show assembly code in a side-by-side editor
     */
    private async showAssemblyEditor(diagramDocument: vscode.TextDocument): Promise<void> {
        const result = this.documentManager.getCompilationResult(diagramDocument);
        const assembly = result.success && result.assembly
            ? result.assembly
            : `; Compilation ${result.success ? 'produced no output' : 'failed'}\n${result.errors?.map(e => `; ${e}`).join('\n') || ''}`;

        // Create a virtual document URI
        const assemblyUri = vscode.Uri.from({
            scheme: 'fv1-assembly',
            path: diagramDocument.uri.fsPath + '.spn'
        });
        this.assemblyDocuments.set(diagramDocument.uri.toString(), assemblyUri);

        // Check if assembly document is already open
        const existingEditor = vscode.window.visibleTextEditors.find(
            editor => editor.document.uri.toString() === assemblyUri.toString()
        );

        if (existingEditor) {
            // Already open, just show it
            await vscode.window.showTextDocument(existingEditor.document, existingEditor.viewColumn);
        } else {
            // Find the diagram editor's view column
            const diagramEditor = vscode.window.visibleTextEditors.find(
                editor => editor.document.uri.toString() === diagramDocument.uri.toString()
            );

            // Open in the SAME editor group as the diagram
            const targetColumn = diagramEditor?.viewColumn ?? vscode.ViewColumn.Active;

            // Open the assembly document in the same editor group
            const doc = await vscode.workspace.openTextDocument(assemblyUri);
            await vscode.window.showTextDocument(doc, {
                viewColumn: targetColumn,
                preserveFocus: true,  // Keep focus on diagram
                preview: false
            });
        }
    }

    /**
     * Get the HTML content for the webview
     */
    private getHtmlForWebview(webview: vscode.Webview): string {
        // Get the path to the webview script
        const scriptUri = webview.asWebviewUri(
            vscode.Uri.file(path.join(this.context.extensionPath, 'dist', 'webview.js'))
        );

        // Use a nonce to whitelist which scripts can be run
        const nonce = getNonce();

        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
    <title>FV-1 Block Diagram Editor</title>
    <style>
        html, body, #root { width: 100%; height: 100%; margin: 0; padding: 0; overflow: hidden; }
        body { background-color: var(--vscode-editor-background); color: var(--vscode-foreground); font-family: var(--vscode-font-family); }
        .loading { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); color: var(--vscode-descriptionForeground); }
    </style>
</head>
<body>
    <div id="root">
        <div class="loading">Loading editor...</div>
    </div>
    <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
    }

    /**
     * Parse document text as BlockGraph
     */
    private getDocumentAsGraph(document: vscode.TextDocument): BlockGraph {
        const text = document.getText();
        if (!text.trim()) {
            return createEmptyGraph('New Program');
        }

        try {
            return JSON.parse(text) as BlockGraph;
        } catch {
            return createEmptyGraph('New Program');
        }
    }

    /**
     * Update the document with new graph data
     */
    private updateTextDocument(document: vscode.TextDocument, graph: BlockGraph) {
        const edit = new vscode.WorkspaceEdit();

        // Replace entire document
        edit.replace(
            document.uri,
            new vscode.Range(0, 0, document.lineCount, 0),
            JSON.stringify(graph, null, 2)
        );

        return vscode.workspace.applyEdit(edit);
    }

    /**
     * Compile the graph to FV-1 assembly
     */
    private async compileGraph(document: vscode.TextDocument, graph: BlockGraph) {
        const compiler = new GraphCompiler(blockRegistry);
        const config = vscode.workspace.getConfiguration('fv1');
        const hardwareOptions = {
            progSize: config.get<number>('hardware.progSize') ?? 128,
        };
        const result = compiler.compile(graph, hardwareOptions);

        if (result.success && result.assembly) {
            // Create .spn file path
            const spnPath = document.uri.fsPath.replace('.spndiagram', '.spn');

            // Write assembly to .spn file
            fs.writeFileSync(spnPath, result.assembly, 'utf8');

            // Show success message with statistics
            const stats = result.statistics!;
            const config = vscode.workspace.getConfiguration('fv1');
            const progSize = config.get<number>('hardware.progSize') ?? 128;
            const regCount = FV1_REG_COUNT;
            const delaySize = FV1_DELAY_SIZE;

            vscode.window.showInformationMessage(
                `✅ Compiled successfully! ` +
                `Instructions: ${stats.instructionsUsed}/${progSize}, ` +
                `Registers: ${stats.registersUsed}/${regCount}, ` +
                `Memory: ${stats.memoryUsed}/${delaySize}`
            );

            // Open the .spn file (or bring existing editor to front)
            const doc = await vscode.workspace.openTextDocument(spnPath);

            // Check if file is already open in an editor
            const existingEditor = vscode.window.visibleTextEditors.find(
                editor => editor.document.uri.toString() === doc.uri.toString()
            );

            if (existingEditor) {
                // File already open - bring that editor to the front
                await vscode.window.showTextDocument(doc, {
                    preview: false,
                    viewColumn: existingEditor.viewColumn
                });
            } else {
                // File not open - open beside current editor
                await vscode.window.showTextDocument(doc, {
                    preview: false,
                    viewColumn: vscode.ViewColumn.Beside
                });
            }

            // Show warnings if any
            if (result.warnings && result.warnings.length > 0) {
                vscode.window.showWarningMessage(`Warnings: ${result.warnings.join(', ')}`);
            }
        } else {
            // Show errors
            const errors = result.errors || ['Unknown compilation error'];
            vscode.window.showErrorMessage(`Compilation failed: ${errors[0]}`);

            // Show all errors in output channel
            const outputChannel = vscode.window.createOutputChannel('FV-1 Block Diagram');
            outputChannel.clear();
            outputChannel.appendLine('Compilation Errors:');
            errors.forEach(err => outputChannel.appendLine(`  • ${err}`));
            outputChannel.show();
        }
    }
}

function getNonce() {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
        text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
}
