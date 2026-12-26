import React from 'react';
import './StarfieldBackground.css';

// Pure CSS starfield: zero JS timers, zero scroll listeners, zero canvas repaints
const StarfieldBackground = () => <div className="starfield-canvas" aria-hidden="true" />;

export default React.memo(StarfieldBackground);
