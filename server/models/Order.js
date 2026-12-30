const mongoose = require('mongoose');

const OrderSchema = new mongoose.Schema({
    userName: { type: String, required: true },
    items: [
        {
            name: { type: String, required: true },
            price: { type: String, required: true }, // Keeping consistent with user prompt which implies simple data
            quantity: { type: Number, required: true },
            image: { type: String }
        }
    ],
    orderId: { type: String },
    totalAmount: { type: Number, required: true },
    address: { type: String, required: true },
    addressSnapshot: {
        addressId: { type: String, default: null },
        fullName: { type: String, default: '' },
        mobileNumber: { type: String, default: '' },
        houseFlatBuilding: { type: String, default: '' },
        areaStreetLocality: { type: String, default: '' },
        landmark: { type: String, default: '' },
        city: { type: String, default: '' },
        state: { type: String, default: '' },
        pincode: { type: String, default: '' },
        addressType: { type: String, enum: ['Home', 'Work', 'Other'], default: 'Home' },
        deliveryInstructions: { type: String, default: '' },
        lat: { type: Number, default: null },
        lng: { type: Number, default: null },
        formattedAddress: { type: String, default: '' }
    },
    paymentMethod: { type: String, required: true },
    walletUsedAmount: { type: Number, default: 0 },
    cashPayableAmount: { type: Number, default: 0 },
    status: { type: String, default: 'Pending' },
    earnedXp: { type: Number, default: 0 },
    earnedCredits: { type: Number, default: 0 },
    xpUsed: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now }
});

OrderSchema.index({ userName: 1, createdAt: -1 });
OrderSchema.index({ status: 1, createdAt: -1 });
OrderSchema.index({ orderId: 1 });

module.exports = mongoose.model('Order', OrderSchema);
