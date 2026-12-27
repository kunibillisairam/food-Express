// Shared default offers used by both Offers page and Cart "View all" when no DB coupons are returned
export const DEFAULT_OFFERS = [
    {
        code: 'WELCOME50',
        title: '50% OFF First Order',
        description: 'Flat 50% off on your first burger or meal order (up to ₹100)',
        discountType: 'percentage',
        discountValue: 50,
        maxDiscountAmount: 100,
        minOrderAmount: 0,
        tone: 'orange',
    },
    {
        code: 'FREEDEL',
        title: 'Free Delivery',
        description: 'Free delivery on orders above ₹199',
        discountType: 'fixed',
        discountValue: 29,
        maxDiscountAmount: 29,
        minOrderAmount: 199,
        tone: 'green',
    },
    {
        code: 'SAVE30',
        title: 'Flat 30% OFF',
        description: 'Up to ₹100 off on orders above ₹299',
        discountType: 'percentage',
        discountValue: 30,
        maxDiscountAmount: 100,
        minOrderAmount: 299,
        tone: 'red',
    },
];

export const calculateFallbackOfferDiscount = (offer, orderAmount) => {
    if (!offer) return { valid: false, message: 'Invalid offer' };
    if (orderAmount < (offer.minOrderAmount || 0)) {
        return {
            valid: false,
            message: `Minimum order of ₹${offer.minOrderAmount} required for ${offer.code}`,
        };
    }
    let discount = 0;
    if (offer.discountType === 'percentage') {
        discount = Math.round((orderAmount * offer.discountValue) / 100);
        if (offer.maxDiscountAmount) {
            discount = Math.min(discount, offer.maxDiscountAmount);
        }
    } else {
        discount = Math.min(offer.discountValue || 0, orderAmount);
    }
    return { valid: true, discount };
};
