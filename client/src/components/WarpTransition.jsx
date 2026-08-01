import React, { useEffect, useRef, useState } from 'react';
import './WarpTransition.css';

const WarpTransition = ({ isActive, onTransitionPeak }) => {
    const canvasRef = useRef(null);
    const animationRef = useRef(null);
    const starsRef = useRef([]);
    const speedRef = useRef(2);
    const [shouldRender, setShouldRender] = useState(false);

    // Handle render state with a delay for exit animation
    useEffect(() => {
        let timer;
        if (isActive) {
            setShouldRender(true);
        } else {
            // Keep rendering for 500ms to allow CSS opacity transition to complete
            timer = setTimeout(() => {
                setShouldRender(false);
            }, 500);
        }
        return () => clearTimeout(timer);
    }, [isActive]);

    useEffect(() => {
        if (!shouldRender) return;

        const canvas = canvasRef.current;
        if (!canvas) return;

        const ctx = canvas.getContext('2d');

        let width = canvas.width = window.innerWidth;
        let height = canvas.height = window.innerHeight;

        const centerX = width / 2;
        const centerY = height / 2;

        const initStars = () => {
            const stars = [];
            for (let i = 0; i < 1000; i++) {
                stars.push({
                    x: Math.random() * width - centerX,
                    y: Math.random() * height - centerY,
                    z: Math.random() * width
                });
            }
            starsRef.current = stars;
        };

        initStars();

        const draw = () => {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
            ctx.fillRect(0, 0, width, height);

            if (isActive) {
                speedRef.current = speedRef.current < 50 ? speedRef.current * 1.1 : 50;
            } else {
                speedRef.current = 2;
            }

            const stars = starsRef.current;
            ctx.fillStyle = '#fff';

            for (let i = 0; i < stars.length; i++) {
                const star = stars[i];
                star.z -= speedRef.current;

                if (star.z <= 0) {
                    star.z = width;
                    star.x = Math.random() * width - centerX;
                    star.y = Math.random() * height - centerY;
                }

                const k = 128.0 / star.z;
                const px = star.x * k + centerX;
                const py = star.y * k + centerY;

                if (px >= 0 && px <= width && py >= 0 && py <= height) {
                    const size = (1 - star.z / width) * 4;

                    if (speedRef.current > 10) {
                        const prevK = 128.0 / (star.z + speedRef.current * 2);
                        const prevPx = star.x * prevK + centerX;
                        const prevPy = star.y * prevK + centerY;

                        ctx.beginPath();
                        ctx.strokeStyle = `rgba(255, 255, 255, ${1 - star.z / width})`;
                        ctx.lineWidth = size;
                        ctx.moveTo(prevPx, prevPy);
                        ctx.lineTo(px, py);
                        ctx.stroke();
                    } else {
                        ctx.beginPath();
                        ctx.arc(px, py, size / 2, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }

            animationRef.current = requestAnimationFrame(draw);
        };

        const handleResize = () => {
            width = canvas.width = window.innerWidth;
            height = canvas.height = window.innerHeight;
            initStars();
        };

        window.addEventListener('resize', handleResize);
        draw();

        return () => {
            cancelAnimationFrame(animationRef.current);
            window.removeEventListener('resize', handleResize);
        };
    }, [shouldRender, isActive]);

    useEffect(() => {
        let timer;
        if (isActive) {
            timer = setTimeout(() => {
                if (onTransitionPeak) onTransitionPeak();
            }, 500);
        }
        return () => clearTimeout(timer);
    }, [isActive, onTransitionPeak]);

    if (!shouldRender) return null;

    return (
        <div className={`warp-container ${isActive ? 'active' : ''}`} style={{ opacity: isActive ? 1 : 0, transition: 'opacity 0.2s' }}>
            <canvas ref={canvasRef} className="warp-canvas" />
        </div>
    );
};

export default WarpTransition;
