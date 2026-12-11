import {
  IANA_TIMEZONE_PATTERN,
  isValidDateOfBirth,
  type Contact,
  type ContactGender,
  type ContactLanguage,
} from '@pulsefeedback/shared';
import { ApiError } from './api';

/** Only the fields being set: every field on create, just the changed ones on edit. */
export type ContactInput = Partial<
  Pick<
    Contact,
    | 'name'
    | 'email'
    | 'department'
    | 'contactType'
    | 'designation'
    | 'timezone'
    | 'city'
    | 'country'
    | 'gender'
    | 'dateOfBirth'
    | 'preferredLanguage'
  >
>;

/** Required by POST /api/contacts; PATCH may set any of them but never clear one. */
export const PROFILE_FIELDS = ['designation', 'timezone', 'city', 'country', 'gender'] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];
export type ContactFieldName = 'name' | 'email' | 'dateOfBirth' | ProfileField;
export type ContactFieldErrors = Partial<Record<ContactFieldName, string>>;

/** The backend's MaxLength on designation, city, country and department. */
export const PROFILE_TEXT_MAX_LENGTH = 120;

export const CONTACT_FIELD_LABELS: Record<ContactFieldName, string> = {
  name: 'Name',
  email: 'Email',
  designation: 'Designation',
  timezone: 'Timezone',
  city: 'City',
  country: 'Country',
  gender: 'Gender',
  dateOfBirth: 'Date of birth',
};

/** What the form's inputs hold; empty strings stand for "no value". */
export interface ContactFormValues {
  name: string;
  email: string;
  department: string;
  contactType: Contact['contactType'];
  profile: Record<ProfileField, string>;
  dateOfBirth: string;
  preferredLanguage: string;
}

/** Initial values: blank for Add, the saved contact's values for Edit. */
export function contactFormValues(contact?: Contact | null): ContactFormValues {
  return {
    name: contact?.name ?? '',
    email: contact?.email ?? '',
    department: contact?.department ?? '',
    contactType: contact?.contactType ?? 'employee',
    profile: {
      designation: contact?.designation ?? '',
      timezone: contact?.timezone ?? '',
      city: contact?.city ?? '',
      country: contact?.country ?? '',
      gender: contact?.gender ?? '',
    },
    dateOfBirth: contact?.dateOfBirth ?? '',
    preferredLanguage: contact?.preferredLanguage ?? '',
  };
}

/**
 * An older or imported contact may not have a profile field yet. Such a field can be
 * left blank while editing (it stays "Pending"), but a saved value can never be cleared.
 */
export function profileFieldRequired(field: ProfileField, contact?: Contact | null): boolean {
  return !contact || Boolean(contact[field]);
}

export function validateContactForm(
  values: ContactFormValues,
  contact?: Contact | null,
): ContactFieldErrors {
  const errors: ContactFieldErrors = {};
  if (!values.name.trim()) errors.name = 'Name is required.';
  if (!values.email.trim()) errors.email = 'Email is required.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
    errors.email = 'Enter a valid email address.';
  }
  for (const field of PROFILE_FIELDS) {
    const value = values.profile[field].trim();
    if (!value && profileFieldRequired(field, contact)) {
      errors[field] = `${CONTACT_FIELD_LABELS[field]} is required.`;
    }
  }
  const timezone = values.profile.timezone;
  const timezoneChanged = timezone !== (contact?.timezone ?? '');
  if (timezoneChanged && timezone && !IANA_TIMEZONE_PATTERN.test(timezone)) {
    errors.timezone = 'Choose a timezone from the list.';
  }
  if (values.dateOfBirth && !isValidDateOfBirth(values.dateOfBirth)) {
    errors.dateOfBirth = 'Enter a real date from 1900 onwards that is not in the future.';
  }
  return errors;
}

/**
 * The POST (no `contact`) or PATCH body. Editing sends only what changed, so one field
 * can be updated on its own and a still-pending profile field is never sent as empty.
 */
export function contactPayload(values: ContactFormValues, contact?: Contact | null): ContactInput {
  const next = {
    name: values.name.trim(),
    email: values.email.trim(),
    department: values.department.trim() || null,
    contactType: values.contactType,
    designation: values.profile.designation.trim() || null,
    timezone: values.profile.timezone || null,
    city: values.profile.city.trim() || null,
    country: values.profile.country.trim() || null,
    gender: (values.profile.gender || null) as ContactGender | null,
    dateOfBirth: values.dateOfBirth || null,
    preferredLanguage: (values.preferredLanguage || null) as ContactLanguage | null,
  };

  const input: ContactInput = {};
  for (const key of Object.keys(next) as (keyof typeof next)[]) {
    const isProfile = (PROFILE_FIELDS as readonly string[]).includes(key);
    if (isProfile && next[key] === null) continue;
    // `?? null`: contacts loaded before these fields existed have no value at all.
    if (!contact || next[key] !== (contact[key] ?? null)) {
      Object.assign(input, { [key]: next[key] });
    }
  }
  return input;
}

const FIELD_NAMES = Object.keys(CONTACT_FIELD_LABELS) as ContactFieldName[];

/** A clearer message for one class-validator message about `field`. */
function fieldMessage(field: ContactFieldName, message: string): string {
  const label = CONTACT_FIELD_LABELS[field];
  if (/should not be empty/.test(message)) return `${label} is required.`;
  const max = /shorter than or equal to (\d+) characters/.exec(message);
  if (max) return `${label} must be ${max[1]} characters or fewer.`;
  if (field === 'timezone') return 'Choose a timezone from the list.';
  if (field === 'gender') return 'Choose a gender from the list.';
  if (field === 'email') return 'Enter a valid email address.';
  return `${label}: ${message.slice(field.length).trim()}`;
}

/**
 * Per-field errors from a 400 on POST/PATCH /api/contacts. The API's validation messages
 * start with the property name (e.g. "city must be shorter than or equal to 120
 * characters"); anything not about a form field is left for the form's banner.
 */
export function contactFieldErrors(err: unknown): ContactFieldErrors {
  const errors: ContactFieldErrors = {};
  if (!(err instanceof ApiError) || err.status !== 400) return errors;
  for (const message of err.message.split('; ')) {
    const field = FIELD_NAMES.find((f) => message.startsWith(`${f} `));
    if (!field) continue;
    // One message per field; "should not be empty" wins, as it is the reason to fix first.
    if (!errors[field] || /should not be empty/.test(message)) {
      errors[field] = fieldMessage(field, message);
    }
  }
  return errors;
}
