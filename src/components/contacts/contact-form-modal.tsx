'use client';

import { useId, useState } from 'react';
import {
  CONTACT_GENDERS,
  CONTACT_GENDER_LABELS,
  CONTACT_LANGUAGES,
  CONTACT_LANGUAGE_LABELS,
  type Contact,
} from '@pulsefeedback/shared';
import {
  CONTACT_FIELD_LABELS as LABELS,
  PROFILE_FIELDS,
  PROFILE_TEXT_MAX_LENGTH,
  contactFieldErrors,
  contactFormValues,
  contactPayload,
  profileFieldRequired,
  validateContactForm,
  type ContactFieldErrors,
  type ContactInput,
  type ProfileField,
} from '@/lib/contact-form';
import { contactSaveError } from '@/lib/contacts-api';
import { Modal, errorMessage } from './modal';
import { TimezoneSelect } from './timezone-select';

export type { ContactInput };

type FieldName = keyof typeof LABELS;

/** Today as "YYYY-MM-DD" on the user's own calendar (toISOString would give the UTC day). */
function localToday(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const INPUT =
  'mt-1 w-full rounded-xl border bg-bg px-3 py-2 text-sm text-ink outline-none focus:border-accent';

function Field({
  id,
  label,
  required,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-xs font-medium text-ink-muted">
        {label}
        {required ? (
          <span className="text-red-700" aria-hidden>
            {' '}
            *
          </span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-xs text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Add (no `contact`) or edit (with `contact`) a single contact. */
export function ContactFormModal({
  contact,
  onClose,
  onSubmit,
}: {
  contact?: Contact | null;
  onClose: () => void;
  onSubmit: (input: ContactInput) => Promise<void>;
}) {
  const uid = useId();
  const [initial] = useState(() => contactFormValues(contact));
  const [name, setName] = useState(initial.name);
  const [email, setEmail] = useState(initial.email);
  const [department, setDepartment] = useState(initial.department);
  const [contactType, setContactType] = useState<Contact['contactType']>(initial.contactType);
  const [profile, setProfile] = useState<Record<ProfileField, string>>(initial.profile);
  // Optional details. The date stays "YYYY-MM-DD" text end to end, exactly as the date
  // input gives it, so it is never converted through a timezone.
  const [dateOfBirth, setDateOfBirth] = useState(initial.dateOfBirth);
  const [preferredLanguage, setPreferredLanguage] = useState<string>(initial.preferredLanguage);
  const [fieldErrors, setFieldErrors] = useState<ContactFieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mustFill = (field: ProfileField) => profileFieldRequired(field, contact);
  const hasPending = Boolean(contact) && PROFILE_FIELDS.some((f) => !contact?.[f]);

  function setProfileField(field: ProfileField, value: string) {
    setProfile((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const values = {
      name,
      email,
      department,
      contactType,
      profile,
      dateOfBirth,
      preferredLanguage,
    };
    const errors = validateContactForm(values, contact);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setError(null);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await onSubmit(contactPayload(values, contact));
    } catch (err) {
      const failure = contactSaveError(err, contact ? 'Failed to update contact' : 'Failed to add contact');
      const field = failure.field;
      // A 400 about specific fields (e.g. too long, unknown timezone) goes on those fields.
      const serverErrors = contactFieldErrors(err);
      if (field) {
        setFieldErrors((prev) => ({ ...prev, [field]: failure.message }));
      } else if (Object.keys(serverErrors).length > 0) {
        setFieldErrors((prev) => ({ ...prev, ...serverErrors }));
      } else {
        setError(errorMessage(err, failure.message));
      }
      setBusy(false);
    }
  }

  const border = (field: FieldName) => (fieldErrors[field] ? 'border-red-700' : 'border-line');
  const errorId = (field: FieldName) => (fieldErrors[field] ? `${uid}-${field}-error` : undefined);

  function textField(field: 'designation' | 'city' | 'country', placeholder: string) {
    return (
      <Field
        id={`${uid}-${field}`}
        label={LABELS[field]}
        required={mustFill(field)}
        error={fieldErrors[field]}
      >
        <input
          id={`${uid}-${field}`}
          className={`${INPUT} ${border(field)}`}
          value={profile[field]}
          onChange={(e) => setProfileField(field, e.target.value)}
          maxLength={PROFILE_TEXT_MAX_LENGTH}
          placeholder={mustFill(field) ? placeholder : 'Pending'}
          aria-invalid={Boolean(fieldErrors[field])}
          aria-describedby={errorId(field)}
        />
      </Field>
    );
  }

  return (
    <Modal
      title={contact ? 'Edit contact' : 'Add contact'}
      description={
        hasPending
          ? 'Some profile details are still pending. Fill them in when you have them.'
          : undefined
      }
      onClose={onClose}
      locked={busy}
    >
      <form onSubmit={submit} noValidate>
        <div className="mt-5 grid gap-x-3 gap-y-4 sm:grid-cols-2">
          <Field id={`${uid}-name`} label="Name" required error={fieldErrors.name}>
            <input
              id={`${uid}-name`}
              className={`${INPUT} ${border('name')}`}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }}
              maxLength={200}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={errorId('name')}
              autoFocus
            />
          </Field>

          <Field id={`${uid}-email`} label="Email" required error={fieldErrors.email}>
            <input
              id={`${uid}-email`}
              type="email"
              className={`${INPUT} ${border('email')}`}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }}
              maxLength={200}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={errorId('email')}
            />
          </Field>

          {textField('designation', 'e.g. Product Manager')}

          <Field id={`${uid}-department`} label="Department">
            <input
              id={`${uid}-department`}
              className={`${INPUT} border-line`}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              maxLength={120}
              placeholder="Optional"
            />
          </Field>

          <Field id={`${uid}-type`} label="Type">
            <select
              id={`${uid}-type`}
              className={`${INPUT} border-line`}
              value={contactType}
              onChange={(e) => setContactType(e.target.value as Contact['contactType'])}
            >
              <option value="employee">Employee</option>
              <option value="external">External</option>
            </select>
          </Field>

          <Field
            id={`${uid}-gender`}
            label="Gender"
            required={mustFill('gender')}
            error={fieldErrors.gender}
          >
            <select
              id={`${uid}-gender`}
              className={`${INPUT} ${border('gender')}`}
              value={profile.gender}
              onChange={(e) => setProfileField('gender', e.target.value)}
              aria-invalid={Boolean(fieldErrors.gender)}
              aria-describedby={errorId('gender')}
            >
              <option value="" disabled={mustFill('gender')}>
                {mustFill('gender') ? 'Select gender…' : 'Pending'}
              </option>
              {CONTACT_GENDERS.map((g) => (
                <option key={g} value={g}>
                  {CONTACT_GENDER_LABELS[g]}
                </option>
              ))}
            </select>
          </Field>

          {textField('city', 'e.g. Bengaluru')}
          {textField('country', 'e.g. India')}

          <Field
            id={`${uid}-dateOfBirth`}
            label={LABELS.dateOfBirth}
            error={fieldErrors.dateOfBirth}
          >
            <input
              id={`${uid}-dateOfBirth`}
              type="date"
              className={`${INPUT} ${border('dateOfBirth')}`}
              value={dateOfBirth}
              onChange={(e) => {
                setDateOfBirth(e.target.value);
                setFieldErrors((prev) => ({ ...prev, dateOfBirth: undefined }));
              }}
              min="1900-01-01"
              max={localToday()}
              aria-invalid={Boolean(fieldErrors.dateOfBirth)}
              aria-describedby={errorId('dateOfBirth')}
            />
          </Field>

          <Field id={`${uid}-language`} label="Preferred language">
            <select
              id={`${uid}-language`}
              className={`${INPUT} border-line`}
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
            >
              <option value="">Select language…</option>
              {CONTACT_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {CONTACT_LANGUAGE_LABELS[l]}
                </option>
              ))}
            </select>
          </Field>

          <Field
            id={`${uid}-timezone`}
            label="Timezone"
            required={mustFill('timezone')}
            error={fieldErrors.timezone}
            className="sm:col-span-2"
          >
            <TimezoneSelect
              value={profile.timezone}
              onChange={(tz) => setProfileField('timezone', tz)}
              invalid={Boolean(fieldErrors.timezone)}
              id={`${uid}-timezone`}
              describedBy={errorId('timezone')}
            />
          </Field>
        </div>

        {error ? (
          <p role="alert" className="mt-4 rounded-xl border border-line bg-warn-soft px-4 py-2 text-sm">
            {error}
          </p>
        ) : null}

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : contact ? 'Save changes' : 'Add contact'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
