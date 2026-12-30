const mongoose = require('mongoose');

const supportFeedbackSchema = new mongoose.Schema({
    ticketId: { type: String, required: true, unique: true, index: true }, // Prevents duplicate ratings per ticket
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    userName: { type: String, required: true, trim: true },
    issueCategory: { type: String, trim: true, default: 'Other Issues' },
    overallRating: { type: Number, required: true, min: 1, max: 5 },
    responseQualityRating: { type: Number, required: true, min: 1, max: 5 },
    resolutionRating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, trim: true, default: '', maxlength: 1000 },
}, { timestamps: true });

module.exports = mongoose.model('SupportFeedback', supportFeedbackSchema);
