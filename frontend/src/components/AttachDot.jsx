import React, { createContext, useContext, useState } from 'react';
import { Handle, Position } from '@xyflow/react';
import SubNodePicker from './SubNodePicker.jsx';

// App provides { addAttachment(type, parentId) }; nodes use it to offer one-click attachments.
export const NodeActions = createContext({ addAttachment: () => {} });

// The "attach" dot (+) at the bottom of a node. Hovering shows a hint; DOUBLE-clicking opens a searchable window of the sub-nodes it supports. A single press-and-drag
// is free for connecting: pull from the + to an existing sub-node, or from a sub-node to the +. The window closes on Escape, on a click elsewhere and while connecting.
export default function AttachDot({ id, node }) {
  const { addAttachment } = useContext(NodeActions);
  const [open, setOpen] = useState(false); const [tipOn, setTipOn] = useState(false);
  const extra = { start: 'What you attach to Start is shared with EVERY node.', filter: 'It takes the Media (video) node to filter.', mcpserver: 'It takes only MCP Tool nodes.' }[node.type];
  const tip = `Double-click to list supported sub-nodes\nor drag from here to an existing sub-node to connect it${extra ? `\n${extra}` : ''}`;
  return (<>
    <Handle type="target" position={Position.Bottom} id="attach" className={`attach-handle${open ? ' open' : ''}`} onMouseEnter={() => setTipOn(true)} onMouseLeave={() => setTipOn(false)} onMouseDown={() => setTipOn(false)} onDoubleClick={(e) => { e.stopPropagation(); setTipOn(false); setOpen(true); }} />
    {tipOn && !open && <div className="attach-tip nodrag nopan" role="tooltip">{tip}</div>}
    {open && <SubNodePicker node={node} onClose={() => setOpen(false)} onAdd={(types) => { setOpen(false); types.forEach((t) => addAttachment(t, id)); }} />}
  </>);
}
