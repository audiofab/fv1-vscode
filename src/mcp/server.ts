/**
 * Standalone stdio MCP server for FV-1 block-diagram patch building.
 *
 * Exposes the FV-1 block catalog and the graph compiler to AI agents so they can
 * author `.spndiagram` files reliably: discover blocks, fetch their schemas, and
 * (crucially) validate a candidate diagram against the real compiler in a
 * generate → validate → fix loop instead of reasoning about correctness in prose.
 *
 * The tools themselves live in `@audiofab-io/fv1-core/agent`, shared with the
 * Easy Spin web app's AI chat, so both surfaces offer the agent the same
 * catalog, validation, measurement, examples and block authoring. This file is
 * only the Node host: it builds the registry from disk, stores authored blocks
 * in a directory, and speaks MCP over stdio.
 *
 * This is a pure-Node process with **no `vscode` import**, so the exact same bundle
 * is launchable by any MCP client:
 *   - GitHub Copilot, via VS Code's MCP host (see mcpIntegration.ts, Copilot path)
 *   - Claude Code, via a `.mcp.json` entry (see mcpIntegration.ts, Claude Code path)
 *
 * It rebuilds the block registry from the shipped builtin manifest (plus any custom
 * block directories passed with --custom-block-path), exactly as the extension host
 * does in blockLoading.ts.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { BlockRegistry, BUILTIN_BLOCKS } from '@audiofab-io/fv1-core/blockDiagram';
import { loadBlocksFromDirectory } from '@audiofab-io/fv1-core/blockDiagram/node';
import {
    createFv1AgentTools,
    FV1_BUDGETS,
    AGENT_EXAMPLES,
    type CustomBlockEntry,
    type CustomBlockStore,
} from '@audiofab-io/fv1-core/agent';

// The stdio transport owns stdout for JSON-RPC framing. Any stray write to stdout
// (from us or a dependency) corrupts the protocol stream, so funnel every diagnostic
// to stderr. VS Code / Claude Code surface stderr in the MCP server's output log.
console.log = (...args: unknown[]) => console.error(...args);

interface ServerArgs {
    /** Directories to load blocks from (--custom-block-path, repeatable). */
    customPaths: string[];
    /** Single directory the server may write new .atl blocks into (--agent-block-path). */
    writeDir?: string;
}

/** Parse argv: --custom-block-path <dir> (repeatable), --agent-block-path <dir>, + env fallback. */
function parseArgs(argv: string[]): ServerArgs {
    const customPaths: string[] = [];
    let writeDir: string | undefined;
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--custom-block-path' && argv[i + 1]) {
            customPaths.push(argv[++i]);
        } else if (argv[i] === '--agent-block-path' && argv[i + 1]) {
            writeDir = argv[++i];
        }
    }
    if (process.env.FV1_CUSTOM_BLOCK_PATHS) {
        customPaths.push(...process.env.FV1_CUSTOM_BLOCK_PATHS.split(path.delimiter).filter(Boolean));
    }
    return { customPaths, writeDir };
}

const ARGS = parseArgs(process.argv.slice(2));

// Every directory the registry loads from: the custom paths + the write dir (deduped), so a block
// the server authors is always loadable even if only --agent-block-path was passed.
const LOAD_DIRS = [...new Set([...ARGS.customPaths, ...(ARGS.writeDir ? [ARGS.writeDir] : [])])];

// ---------------------------------------------------------------------------
// Registry (mirrors blockLoading.ts reloadBlocks()).
// ---------------------------------------------------------------------------
const registry = new BlockRegistry();

/** Rebuild the registry from the manifest + every load dir. Called after create/delete so the
 *  in-process registry reflects exactly what's on disk, including a block that was overwritten. */
function rebuildRegistry(): void {
    registry.clear();
    registry.loadManifest(BUILTIN_BLOCKS);
    for (const dir of LOAD_DIRS) {
        try {
            loadBlocksFromDirectory(registry, dir);
        } catch (err) {
            console.error(`[fv1-mcp] failed to load custom blocks from ${dir}:`, err);
        }
    }
}
rebuildRegistry();

// ---------------------------------------------------------------------------
// Custom block store: .atl files in the write dir. Only files there are ever
// listed or deleted — never built-ins, never other load dirs.
// ---------------------------------------------------------------------------
function directoryStore(dir: string): CustomBlockStore {
    return {
        location: dir,
        async list(): Promise<CustomBlockEntry[]> {
            if (!fs.existsSync(dir)) return [];
            const out: CustomBlockEntry[] = [];
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                if (!entry.isFile() || !entry.name.endsWith('.atl')) continue;
                const full = path.join(dir, entry.name);
                try {
                    const def = BlockRegistry.parseAtl(fs.readFileSync(full, 'utf8'));
                    out.push({ filename: entry.name, location: full, type: def.type, name: def.name });
                } catch (err) {
                    out.push({ filename: entry.name, location: full, error: String(err) });
                }
            }
            return out;
        },
        async write(filename: string, atl: string): Promise<string> {
            fs.mkdirSync(dir, { recursive: true });
            const full = path.join(dir, filename);
            fs.writeFileSync(full, atl, 'utf8');
            rebuildRegistry();
            return full;
        },
        async remove(entry: CustomBlockEntry): Promise<void> {
            fs.unlinkSync(path.join(dir, entry.filename));
            rebuildRegistry();
        },
    };
}

const tools = createFv1AgentTools({
    getRegistry: () => registry,
    customBlocks: ARGS.writeDir ? directoryStore(ARGS.writeDir) : undefined,
    noStoreMessage:
        'No writable block directory. Open a folder in VS Code, or set fv1.customBlockPaths, so ' +
        'authored blocks have somewhere to live.',
});
const toolsByName = new Map(tools.map(t => [t.name, t]));

// ---------------------------------------------------------------------------
// MCP plumbing. The low-level Server takes the tools' JSON Schemas as-is.
// ---------------------------------------------------------------------------
const server = new Server(
    { name: 'audiofab-fv1', version: '2.0.0' },
    { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map(t => ({
        name: t.name,
        title: t.title,
        description: t.description,
        inputSchema: t.inputSchema,
    })),
}));

server.setRequestHandler(CallToolRequestSchema, async request => {
    const tool = toolsByName.get(request.params.name);
    if (!tool) {
        return {
            content: [{ type: 'text', text: `Unknown tool "${request.params.name}".` }],
            isError: true,
        };
    }
    try {
        const result = await tool.run((request.params.arguments ?? {}) as Record<string, unknown>);
        return {
            content: [{ type: 'text', text: result.text }],
            ...(result.isError ? { isError: true } : {}),
        };
    } catch (err) {
        return {
            content: [{ type: 'text', text: `Tool "${tool.name}" failed: ${err instanceof Error ? err.message : String(err)}` }],
            isError: true,
        };
    }
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error(
        `[fv1-mcp] ready — ${registry.getAllTypes().length} blocks, ${tools.length} tools, ` +
            `${AGENT_EXAMPLES.length} examples, budgets ${FV1_BUDGETS.progSize} instr / ` +
            `${FV1_BUDGETS.regCount} reg / ${FV1_BUDGETS.delaySize} words` +
            (ARGS.writeDir ? `, writing new blocks to ${ARGS.writeDir}` : ', no writable block dir'),
    );
}

main().catch(err => {
    console.error('[fv1-mcp] fatal:', err);
    process.exit(1);
});
