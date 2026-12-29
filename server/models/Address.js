const mongoose = require('mongoose');

const addressSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    fullName: {
        type: String,
        required: [true, 'Full name is required'],
        trim: true,
        maxlength: 100
    },
    mobileNumber: {
        type: String,
        required: [true, 'Mobile number is required'],
        trim: true
    },
    houseFlatBuilding: {
        type: String,
        required: [true, 'House / Flat / Building details are required'],
        trim: true,
        maxlength: 200
    },
    areaStreetLocality: {
        type: String,
        required: [true, 'Area / Street / Locality is required'],
        trim: true,
        maxlength: 250
    },
    landmark: {
        type: String,
        default: '',
        trim: true,
        maxlength: 150
    },
    city: {
        type: String,
        required: [true, 'City is required'],
        trim: true,
        maxlength: 100
    },
    state: {
        type: String,
        required: [true, 'State is required'],
        trim: true,
        maxlength: 100
    },
    pincode: {
        type: String,
        required: [true, 'Pincode is required'],
        trim: true
    },
    addressType: {
        type: String,
        enum: ['Home', 'Work', 'Other'],
        default: 'Home'
    },
    deliveryInstructions: {
        type: String,
        default: '',
        trim: true,
        maxlength: 300
    },
    isDefault: {
        type: Boolean,
        default: false
    },
    lat: {
        type: Number,
        default: null
    },
    lng: {
        type: Number,
        default: null
    },
    formattedAddress: {
        type: String,
        default: ''
    }
}, { timestamps: true });

addressSchema.methods.formatAddress = function () {
    const parts = [
        this.houseFlatBuilding,
        this.areaStreetLocality,
        this.landmark ? (/^near\b/i.test(this.landmark.trim()) ? this.landmark.trim() : `Near ${this.landmark.trim()}`) : '',
        this.city,
        this.state ? `${this.state}${this.pincode ? ` - ${this.pincode}` : ''}` : this.pincode
    ].filter(Boolean);
    return parts.join(', ');
};

addressSchema.pre('save', function () {
    this.formattedAddress = this.formatAddress();
});

addressSchema.index({ userId: 1, isDefault: -1, updatedAt: -1 });

module.exports = mongoose.model('Address', addressSchema);
