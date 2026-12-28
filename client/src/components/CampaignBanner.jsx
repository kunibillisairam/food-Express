import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import config from '../config';

export default function CampaignBanner() {
    const [campaigns, setCampaigns] = useState([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchActiveCampaigns();
    }, []);

    const fetchActiveCampaigns = async () => {
        try {
            const response = await axios.get(`${config}/api/campaigns/active`);
            setCampaigns(Array.isArray(response.data) ? response.data : []);
            setLoading(false);
        } catch (error) {
            console.error('Error fetching campaigns:', error);
            setCampaigns([]);
            setLoading(false);
        }
    };

    useEffect(() => {
        if (campaigns.length > 1) {
            const interval = setInterval(() => {
                setCurrentIndex((prev) => (prev + 1) % campaigns.length);
            }, 5000);
            return () => clearInterval(interval);
        }
    }, [campaigns.length]);

    const currentCampaign = (!loading && campaigns.length > 0)
        ? campaigns[currentIndex]
        : {
            _id: 'default-healthy',
            title: 'Healthy food',
            description: 'Salads and healthy meals',
            discountPercentage: 20,
        };

    return (
        <div className="fe-green-banner-wrap">
            <AnimatePresence mode="wait">
                <motion.div
                    key={currentCampaign._id}
                    className="fe-green-banner"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    transition={{ duration: 0.25 }}
                >
                    <div className="fe-green-banner-text">
                        <h3 className="fe-green-banner-title">{currentCampaign.title}</h3>
                        <p className="fe-green-banner-desc">{currentCampaign.description}</p>
                    </div>
                    {currentCampaign.discountPercentage > 0 && (
                        <span className="fe-green-banner-pill">
                            {currentCampaign.discountPercentage}% off
                        </span>
                    )}
                </motion.div>
            </AnimatePresence>
        </div>
    );
}
