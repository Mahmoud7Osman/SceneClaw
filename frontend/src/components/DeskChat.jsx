import React, { useEffect } from 'react';

// The chat with a Virtual Desktop Agent while it records: under its live preview and in its panel. The chat itself is the backend's
// (lib/vdesktop/chat-client.js), the same one the page “Watch large” opens has. A backend without it (not restarted) shows nothing.
let loading = null; let failed = 0;
const load = () => { loading ||= import(/* @vite-ignore */ `${location.origin}/vnc/chat.js${failed ? `?${failed}` : ''}`).catch(() => { loading = null; failed = Date.now(); }); };
export default function DeskChat({ projectId, node, live }) {
  useEffect(load, [live]);
  return <desk-chat class="nodrag nowheel" hidden project={projectId} node={node} live={live ? 'true' : 'false'} />;
}
