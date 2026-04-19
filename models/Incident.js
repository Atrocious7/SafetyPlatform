const mongoose = require('mongoose');

const incidentSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true
    },
    description: {
        type: String,
        required: true
    },
    type: {
        type: String,
        required: true
    },
    location: {
        type: String,
        required: true
    },
    reportedBy: {
        type: String,
        required: true
    },
    reportedByEmail: {
        type: String,
        required: true
    },
    status: {
        type: String,
        enum: ['pending', 'solved'],
        default: 'pending'
    },
    adminFeedback: {
        type: String,
        default: ''
    },
    timestamp: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

module.exports = mongoose.model('Incident', incidentSchema);
