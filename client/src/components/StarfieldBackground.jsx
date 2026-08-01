import React, { useEffect, useRef } from 'react';
import './StarfieldBackground.css';

const StarfieldBackground = () => {
    const canvasRef = useRef(null);
    const starsRef = useRef([]);

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        const starCount = 100;

        const resizeCanvas = () => {
            canvas.width = window.innerWidth;
            canvas.height = window.innerHeight;
            initStars();
            drawStars();
        };

        const initStars = () => {
            const stars = [];
            for (let i = 0; i < starCount; i++) {
                stars.push({
                    x: Math.random() * canvas.width,
                    y: Math.random() * canvas.height,
                    size: Math.random() * 1.5,
                    speed: Math.random() * 0.3 + 0.05,
                    opacity: Math.random()
                });
            }
            starsRef.current = stars;
        };

        const drawStars = () => {
            const scrollOffset = window.scrollY;
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            starsRef.current.forEach(star => {
                // Parallax calculation
                let y = star.y + (scrollOffset * star.speed);
                if (y > canvas.height) y = y % canvas.height;

                ctx.beginPath();
                ctx.arc(star.x, y, star.size, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.8, Math.max(0.1, star.opacity))})`;
                ctx.fill();
            });
        };

        // Redraw on scroll
        let scrollTicking = false;
        const handleScroll = () => {
            if (!scrollTicking) {
                window.requestAnimationFrame(() => {
                    drawStars();
                    scrollTicking = false;
                });
                scrollTicking = true;
            }
        };

        // Slow interval for twinkling (200ms instead of 60 FPS loop)
        const twinkleInterval = setInterval(() => {
            starsRef.current.forEach(star => {
                if (Math.random() > 0.85) {
                    star.opacity = Math.random();
                }
            });
            drawStars();
        }, 200);

        window.addEventListener('resize', resizeCanvas);
        window.addEventListener('scroll', handleScroll, { passive: true });
        
        resizeCanvas();

        return () => {
            window.removeEventListener('resize', resizeCanvas);
            window.removeEventListener('scroll', handleScroll);
            clearInterval(twinkleInterval);
        };
    }, []);

    return <canvas ref={canvasRef} className="starfield-canvas" />;
};

export default StarfieldBackground;
