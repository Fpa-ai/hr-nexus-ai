"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.KNOWLEDGE_COLLECTION_LABELS = exports.KNOWLEDGE_COLLECTIONS = exports.CONTACT_LANGUAGES = exports.CONTACT_LANGUAGE_LABELS = exports.IANA_TIMEZONE_PATTERN = exports.CONTACT_GENDER_LABELS = exports.CONTACT_GENDERS = exports.SESSION_TEMPLATE_STATUSES = exports.SESSION_TEMPLATE_VISIBILITIES = exports.MAX_BLOCKED_TOPIC_LENGTH = exports.MAX_BLOCKED_TOPICS = exports.SURVEY_RESPONSE_TYPES = exports.WIZARD_STEPS = void 0;
exports.sessionFilterToQuery = sessionFilterToQuery;
exports.nextWizardStep = nextWizardStep;
exports.wizardStepPath = wizardStepPath;
exports.isValidDateOfBirth = isValidDateOfBirth;
exports.sessionJoinPath = sessionJoinPath;
exports.WIZARD_STEPS = [
    {
        id: 'choose_type',
        number: 1,
        title: 'Choose Session Type',
        blurb: 'Select the type of session that best fits your needs.',
    },
    {
        id: 'describe',
        number: 2,
        title: 'Describe Session',
        blurb: 'Goals, tone, and AI prompt builder.',
    },
    {
        id: 'verify',
        number: 3,
        title: 'Verify & Customize',
        blurb: 'Review topics, settings, and draft.',
    },
    {
        id: 'participants',
        number: 4,
        title: 'Select Participants',
        blurb: 'Add from contacts, groups, or CSV.',
    },
    {
        id: 'reports',
        number: 5,
        title: 'Build Reports',
        blurb: 'Choose or create a report template.',
    },
    {
        id: 'schedule',
        number: 6,
        title: 'Schedule & Launch',
        blurb: 'Set timing and go live.',
    },
];
/** Answer format for a survey question (topic). 1:1 topics leave this unset. */
exports.SURVEY_RESPONSE_TYPES = [
    'scale',
    'multiple_choice',
    'text',
    'yes_no',
];
/** Limits for FeedbackSession.blockedTopics (mirrored by the API's validation). */
exports.MAX_BLOCKED_TOPICS = 20;
exports.MAX_BLOCKED_TOPIC_LENGTH = 80;
/** system = built-in (read-only), organization = shared in org, private = creator only. */
exports.SESSION_TEMPLATE_VISIBILITIES = [
    'system',
    'organization',
    'private',
];
exports.SESSION_TEMPLATE_STATUSES = [
    'draft',
    'published',
    'archived',
];
function sessionFilterToQuery(filter) {
    switch (filter) {
        case 'ongoing':
            return { status: 'ongoing' };
        case 'scheduled':
            return { status: 'scheduled' };
        case 'drafts':
            return { status: 'draft' };
        case 'completed':
            return { status: 'completed' };
        case 'archived':
            return { status: 'archived' };
        case 'favorites':
            return { favorite: true };
        default:
            return {};
    }
}
function nextWizardStep(current) {
    const idx = exports.WIZARD_STEPS.findIndex((s) => s.id === current);
    if (idx < 0 || idx >= exports.WIZARD_STEPS.length - 1)
        return null;
    return exports.WIZARD_STEPS[idx + 1].id;
}
function wizardStepPath(sessionId, step) {
    return `/sessions/create/${sessionId}/${step}`;
}
/** Stored gender values — the dashboard form and the API both validate against this list. */
exports.CONTACT_GENDERS = ['female', 'male', 'non_binary', 'prefer_not_to_say'];
exports.CONTACT_GENDER_LABELS = {
    female: 'Female',
    male: 'Male',
    non_binary: 'Non-binary',
    prefer_not_to_say: 'Prefer not to say',
};
/** IANA identifiers look like "Area/Location" (e.g. Asia/Kolkata); "UTC" is the one bare name allowed. */
exports.IANA_TIMEZONE_PATTERN = /^(UTC|[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+)$/;
/** Preferred-language options, stored by their ISO 639-1 code. English first, then A–Z. */
exports.CONTACT_LANGUAGE_LABELS = {
    en: 'English',
    ar: 'Arabic',
    bn: 'Bengali',
    zh: 'Chinese (Mandarin)',
    nl: 'Dutch',
    fr: 'French',
    de: 'German',
    gu: 'Gujarati',
    hi: 'Hindi',
    id: 'Indonesian',
    it: 'Italian',
    ja: 'Japanese',
    kn: 'Kannada',
    ko: 'Korean',
    ml: 'Malayalam',
    mr: 'Marathi',
    pt: 'Portuguese',
    pa: 'Punjabi',
    ru: 'Russian',
    es: 'Spanish',
    ta: 'Tamil',
    te: 'Telugu',
    tr: 'Turkish',
    ur: 'Urdu',
};
exports.CONTACT_LANGUAGES = Object.keys(exports.CONTACT_LANGUAGE_LABELS);
/**
 * A date of birth is a calendar date kept as "YYYY-MM-DD" text, never a timestamp,
 * so it reads the same in every timezone. Valid means: a real date, 1900 or later,
 * and not after today anywhere in the world (UTC+14 is the furthest-ahead zone).
 */
function isValidDateOfBirth(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
    if (!real || year < 1900)
        return false;
    const latestToday = new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return value <= latestToday;
}
function sessionJoinPath(session) {
    if (session.type === 'survey')
        return `/survey/join/${session.id}`;
    return `/one-on-one/join/${session.id}`;
}
exports.KNOWLEDGE_COLLECTIONS = [
    'hr_people',
    'company_policies',
    'product_process',
    'it_security',
    'customer_support',
    'approved_templates',
];
exports.KNOWLEDGE_COLLECTION_LABELS = {
    hr_people: 'HR & People',
    company_policies: 'Company Policies',
    product_process: 'Product & Process',
    it_security: 'IT & Security',
    customer_support: 'Customer Support',
    approved_templates: 'Approved Templates',
};
__exportStar(require("./permission-registry"), exports);
