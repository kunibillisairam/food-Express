import React from 'react';
import './LoadingSpinner.css';

export const Spinner = ({ size = 'md', light = false, className = '' }) => (
    <span
        className={`fe-spinner fe-spinner-${size} ${light ? 'fe-spinner-light' : ''} ${className}`}
        role="status"
        aria-label="Loading"
    />
);

export const LoadingBlock = ({ label = 'Loading...', size = 'md' }) => (
    <div className="fe-loading-block">
        <Spinner size={size} />
        {label && <span>{label}</span>}
    </div>
);

export const LoadingOverlay = ({ active, label = 'Loading data...', children }) => (
    <div className="fe-loading-overlay-wrap">
        {children}
        {active && (
            <div className="fe-loading-overlay">
                <div className="fe-loading-pill">
                    <Spinner size="sm" />
                    <span>{label}</span>
                </div>
            </div>
        )}
    </div>
);

export default LoadingBlock;
