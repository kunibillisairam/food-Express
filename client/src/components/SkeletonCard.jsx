import React from 'react';
import './HolographicCard.css';

// Uses GPU-composited opacity pulse instead of non-composited background-position shimmer
const SkeletonCard = () => {
    const pulseStyle = {
        backgroundColor: '#2d3436',
        animation: 'skeletonPulse 1.4s ease-in-out infinite',
    };

    return (
        <div className="holo-card-container" style={{ pointerEvents: 'none' }}>
            <div className="holo-card" style={{ background: '#1e272e', boxShadow: 'none', border: '1px solid #333' }}>
                <div style={{ ...pulseStyle, width: '100%', height: '180px', borderRadius: '12px 12px 0 0' }}></div>
                <div style={{ padding: '1rem' }}>
                    <div style={{ ...pulseStyle, width: '70%', height: '24px', borderRadius: '4px', marginBottom: '10px' }}></div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '15px' }}>
                        <div style={{ ...pulseStyle, width: '30%', height: '16px', borderRadius: '4px' }}></div>
                        <div style={{ ...pulseStyle, width: '20%', height: '16px', borderRadius: '4px' }}></div>
                    </div>
                    <div style={{ ...pulseStyle, width: '100%', height: '40px', borderRadius: '8px' }}></div>
                </div>
            </div>
            <style>{`
                @keyframes skeletonPulse {
                    0%, 100% { opacity: 0.5; }
                    50% { opacity: 0.9; }
                }
            `}</style>
        </div>
    );
};

export default SkeletonCard;
