import React, { useEffect } from 'react';
import Icon from './Icon.jsx';
import { createPortal } from 'react-dom';
import AboutPanel from './AboutPanel.jsx';

// Opened from the crab on the Home page: what the app is and who made it.
export default function AboutStudio({ onClose }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return createPortal(<div className="about-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div className="about" role="dialog" aria-label="About SceneClaw Studio">
      <div className="about-top">
        <div className="about-title"><img src="/logo.svg" width="22" height="22" alt="" /><b>SceneClaw <em>Studio</em></b></div>
        <button className="about-x" onClick={onClose} aria-label="Close" title="Close (Esc)"><Icon name="x" /></button>
      </div>
      <div className="about-stage about-stage-text"><AboutPanel /></div>
    </div>
  </div>, document.body);
}
