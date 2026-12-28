import { isAgentTool } from './graph.js';

// Which section of the “+ Nodes” drawer a node belongs to (the rest stay in the section where AddMenu declares them).
// Shared with the canvas, so the small label on a node always says the section it was added from.
export const MOVE = { planner: 'agents', slidegen: 'agents', screencast: 'agents', vdesktop: 'agents', setvalue: 'logic', randomnumber: 'logic', arithmetic: 'logic', scriptwriter: 'agents', research: 'agents', webcontext: 'agents', templategen: 'agents', glbmaker: 'agents', autocut: 'agents', transcriptsplit: 'agents', mediainject: 'agents', startup: 'logic', delay: 'logic', variable: 'logic', compare: 'logic', shellcmd: 'logic', inwebhook: 'mcp', webapp: 'mcp', outwebhook: 'mcp', mcpserver: 'mcp', mcptool: 'mcp', fishprofile: 'fish', fishclone: 'fish', fishpatch: 'fish', fishscript: 'fish', agentnode: 'agents', strtransform: 'logic', fishhealth: 'fish', listiter: 'logic', mapiter: 'logic', truevalue: 'logic', falsevalue: 'logic', repeat: 'logic', strsplit: 'logic' };

const LABEL = { logic: 'Logic', fish: 'Fish Audio', mcp: 'MCP / HTTP', agents: 'Agent' };
export const sectionLabel = (type) => (isAgentTool(type) ? 'Agent' : LABEL[MOVE[type]] || 'ToolBox');
